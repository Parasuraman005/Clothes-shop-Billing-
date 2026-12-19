import type { ApiContext, MiddlewareFn, RateLimitBinding, RateLimitPolicy, RateLimitTier } from '../types/env.ts';
import { errorResponse } from '../utils/http.ts';

/**
 * Multi-tier distributed Cloudflare rate-limit policies.
 * Tuned for real retail POS workflows (fast barcode billing) while protecting
 * authentication, billing mutations, reports, and read endpoints from abuse.
 */
export const RATE_LIMIT_POLICIES: Record<RateLimitTier, RateLimitPolicy> = {
  auth: {
    tier: 'auth',
    windowSeconds: 15 * 60, // 15 minutes
    maxRequests: 10,
    violationThreshold: 2,
    blockSeconds: 30 * 60, // 30-minute temporary block after repeated violations
    keyByUser: false,
    message: 'Too many authentication attempts. Please wait before trying again.',
  },
  billing: {
    tier: 'billing',
    windowSeconds: 60, // 1 minute
    maxRequests: 60,
    violationThreshold: 3,
    blockSeconds: 5 * 60, // 5-minute temporary block
    keyByUser: true,
    message: 'Billing request limit reached. Please wait briefly before submitting another transaction.',
  },
  inventory: {
    tier: 'inventory',
    windowSeconds: 60, // 1 minute
    maxRequests: 90,
    violationThreshold: 3,
    blockSeconds: 5 * 60,
    keyByUser: true,
    message: 'Too many catalog or staff updates. Please slow down and try again shortly.',
  },
  reports: {
    tier: 'reports',
    windowSeconds: 60, // 1 minute
    maxRequests: 30,
    violationThreshold: 2,
    blockSeconds: 3 * 60,
    keyByUser: true,
    message: 'Report query limit reached. Please wait briefly before running another report.',
  },
  read: {
    tier: 'read',
    windowSeconds: 60, // 1 minute
    maxRequests: 180,
    violationThreshold: 4,
    blockSeconds: 2 * 60,
    keyByUser: true,
    message: 'API rate limit exceeded. Please wait briefly before making more requests.',
  },
};

interface KvRateState {
  count: number;
  resetAt: number;
  violations: number;
  blockedUntil: number;
}

function getRateLimitBinding(c: ApiContext, tier: RateLimitTier): RateLimitBinding | undefined {
  switch (tier) {
    case 'auth':
      return c.env.RL_AUTH;
    case 'billing':
      return c.env.RL_BILLING;
    case 'inventory':
      return c.env.RL_INVENTORY;
    case 'reports':
      return c.env.RL_REPORTS;
    case 'read':
      return c.env.RL_READ;
  }
}

async function logViolationToD1(
  c: ApiContext,
  tier: RateLimitTier,
  clientKey: string,
  blockedUntilMs: number,
  hitCount: number
): Promise<void> {
  try {
    await c.env.DB.prepare(`
      INSERT INTO rate_limit_violations (
        tier, client_key, ip_address, user_id, path, method, blocked_until, hit_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
      .bind(
        tier,
        clientKey,
        c.clientIp,
        c.authUser ? c.authUser.id : null,
        c.url.pathname.slice(0, 200),
        c.request.method.toUpperCase(),
        new Date(blockedUntilMs).toISOString(),
        hitCount,
        new Date().toISOString()
      )
      .run();
  } catch {
    // Non-fatal: rate-limit enforcement must succeed even if logging table isn't ready
  }
}

function setRateLimitHeaders(
  headers: Headers,
  limit: number,
  remaining: number,
  resetAtMs: number
): void {
  headers.set('X-RateLimit-Limit', String(limit));
  headers.set('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  headers.set('X-RateLimit-Reset', String(Math.ceil(resetAtMs / 1000)));
}

/**
 * Distributed multi-tier rate limiter using:
 * 1. Cloudflare native Rate Limiting binding (when configured in wrangler.toml)
 * 2. Cloudflare KV distributed counters with temporary violation blocking
 * Zero reliance on process-local in-memory counters.
 */
export function enforceRateLimit(tier: RateLimitTier): MiddlewareFn {
  const policy = RATE_LIMIT_POLICIES[tier];

  return async (c, next) => {
    const now = Date.now();
    const userPart = policy.keyByUser && c.authUser ? `:u${c.authUser.id}` : '';
    const clientKey = `rl:${tier}:${c.clientIp}${userPart}`;

    // Layer 1: Native Cloudflare Rate Limiting binding (fastest global edge check)
    const cfBinding = getRateLimitBinding(c, tier);
    if (cfBinding) {
      const outcome = await cfBinding.limit({ key: clientKey });
      if (!outcome.success) {
        const resetAt = now + policy.windowSeconds * 1000;
        setRateLimitHeaders(c.responseHeaders, policy.maxRequests, 0, resetAt);
        c.responseHeaders.set('Retry-After', String(policy.windowSeconds));
        c.ctx.waitUntil(logViolationToD1(c, tier, clientKey, resetAt, policy.maxRequests + 1));
        return errorResponse(429, policy.message, c.responseHeaders, {
          tier,
          limit: policy.maxRequests,
          retryAfter: policy.windowSeconds,
        });
      }
    }

    // Layer 2: Distributed KV state with sliding reset + temporary block on repeated abuse
    const kv = c.env.RATE_LIMIT_KV;
    if (kv) {
      const raw = await kv.get(clientKey, { type: 'json' });
      const existing = raw && typeof raw === 'object' ? (raw as Partial<KvRateState>) : null;

      let state: KvRateState;
      if (!existing || typeof existing.resetAt !== 'number') {
        state = {
          count: 0,
          resetAt: now + policy.windowSeconds * 1000,
          violations: 0,
          blockedUntil: 0,
        };
      } else {
        state = {
          count: Number(existing.count || 0),
          resetAt: Number(existing.resetAt),
          violations: Number(existing.violations || 0),
          blockedUntil: Number(existing.blockedUntil || 0),
        };
      }

      // Check active temporary block first
      if (state.blockedUntil > now) {
        const retryAfter = Math.max(1, Math.ceil((state.blockedUntil - now) / 1000));
        setRateLimitHeaders(c.responseHeaders, policy.maxRequests, 0, state.blockedUntil);
        c.responseHeaders.set('Retry-After', String(retryAfter));
        return errorResponse(
          429,
          `${policy.message} Temporarily blocked due to repeated limit violations.`,
          c.responseHeaders,
          {
            tier,
            limit: policy.maxRequests,
            retryAfter,
            blockedUntil: new Date(state.blockedUntil).toISOString(),
          }
        );
      }

      // Reset window once elapsed (preserving violation counter for one block cycle)
      if (state.resetAt <= now) {
        state.count = 0;
        state.resetAt = now + policy.windowSeconds * 1000;
      }

      state.count += 1;
      const remaining = Math.max(0, policy.maxRequests - state.count);
      setRateLimitHeaders(c.responseHeaders, policy.maxRequests, remaining, state.resetAt);

      if (state.count > policy.maxRequests) {
        state.violations += 1;
        const shouldBlock = state.violations >= policy.violationThreshold;
        if (shouldBlock) {
          state.blockedUntil = now + policy.blockSeconds * 1000;
        }

        const retryAfter = shouldBlock
          ? policy.blockSeconds
          : Math.max(1, Math.ceil((state.resetAt - now) / 1000));
        const kvTtl = Math.max(
          60,
          shouldBlock ? policy.blockSeconds + 60 : policy.windowSeconds * 2
        );
        await kv.put(clientKey, JSON.stringify(state), { expirationTtl: kvTtl });

        c.responseHeaders.set('Retry-After', String(retryAfter));
        c.ctx.waitUntil(
          logViolationToD1(
            c,
            tier,
            clientKey,
            shouldBlock ? state.blockedUntil : state.resetAt,
            state.count
          )
        );
        return errorResponse(429, policy.message, c.responseHeaders, {
          tier,
          limit: policy.maxRequests,
          retryAfter,
          blockedUntil: shouldBlock ? new Date(state.blockedUntil).toISOString() : undefined,
        });
      }

      const kvTtl = Math.max(60, Math.ceil((state.resetAt - now) / 1000) + policy.windowSeconds);
      await kv.put(clientKey, JSON.stringify(state), { expirationTtl: kvTtl });
      return next();
    }

    return next();
  };
}
