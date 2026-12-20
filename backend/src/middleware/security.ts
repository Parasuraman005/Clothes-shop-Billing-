import type { ApiContext, CloudflareEnv } from '../types/env.ts';
import { errorResponse } from '../utils/http.ts';

export function getAllowedOrigins(env: CloudflareEnv): Set<string> {
  const origins = new Set<string>();
  const isProd = (env.ENVIRONMENT || '').toLowerCase() === 'production';

  if (!isProd) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:4173');
    origins.add('http://127.0.0.1:4173');
  }

  if (env.APP_URL) {
    try {
      origins.add(new URL(env.APP_URL.trim()).origin);
    } catch {
      // ignore invalid URL
    }
  }

  if (env.ALLOWED_ORIGINS) {
    for (const raw of env.ALLOWED_ORIGINS.split(',')) {
      const cleaned = raw.trim();
      if (!cleaned || !/^https?:\/\//i.test(cleaned)) continue;
      try {
        origins.add(new URL(cleaned).origin);
      } catch {
        // ignore invalid origin
      }
    }
  }

  return origins;
}

export function applySecurityHeaders(headers: Headers, requestId: string, isApi: boolean): void {
  headers.set('X-Request-Id', requestId);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (isApi) {
    headers.set('Cache-Control', 'no-store');
  }
}

export function handleCors(c: ApiContext): Response | null {
  const origin = c.request.headers.get('origin');
  if (!origin) return null;

  const allowed = getAllowedOrigins(c.env);
  let originAllowed = allowed.has(origin);

  // Also allow same-origin host match (e.g., behind Cloudflare custom domain)
  if (!originAllowed) {
    try {
      const parsed = new URL(origin);
      originAllowed = parsed.origin === c.url.origin;
    } catch {
      originAllowed = false;
    }
  }

  if (originAllowed) {
    c.responseHeaders.set('Access-Control-Allow-Origin', origin);
    c.responseHeaders.set('Vary', 'Origin');
    c.responseHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    c.responseHeaders.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-API-Key, X-Idempotency-Key'
    );
    c.responseHeaders.set(
      'Access-Control-Expose-Headers',
      'X-Request-Id, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After'
    );
    c.responseHeaders.set('Access-Control-Max-Age', '86400');

    if (c.request.method.toUpperCase() === 'OPTIONS') {
      return new Response(null, { status: 204, headers: c.responseHeaders });
    }
    return null;
  }

  if (c.url.pathname.startsWith('/api')) {
    return errorResponse(403, 'Cross-origin request blocked by CORS policy.', c.responseHeaders);
  }
  return null;
}

/**
 * Extracts verified client IP on Cloudflare Workers.
 * Prioritizes Cloudflare's immutable `CF-Connecting-IP` edge header so attackers
 * cannot spoof `X-Forwarded-For` to bypass rate limiting.
 */
export function resolveTrustedClientIp(request: Request, env: CloudflareEnv): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) {
    return cfIp.trim();
  }
  const isProd = (env.ENVIRONMENT || '').toLowerCase() === 'production';
  if (!isProd) {
    const xff = request.headers.get('x-forwarded-for');
    if (xff && xff.trim()) {
      return xff.split(',')[0].trim();
    }
  }
  return 'unknown-client';
}
