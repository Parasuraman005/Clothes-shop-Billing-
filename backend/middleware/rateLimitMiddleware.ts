import type { NextFunction, Request, Response } from 'express';
import { RATE_LIMIT_CONFIG } from '../config/env.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  message: string;
  skip?: (req: Request) => boolean;
}) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to keep memory bounded
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, options.windowMs));
  cleanupTimer.unref();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (options.skip && options.skip(req)) {
      next();
      return;
    }

    const now = Date.now();
    const ip = getClientIp(req);
    const key = `${options.name}:${ip}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const resetSeconds = Math.ceil((bucket.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(Math.max(1, resetSeconds)));
      res.status(429).json({ error: options.message });
      return;
    }

    next();
  };
}

export const authRateLimiter = createRateLimiter({
  name: 'auth',
  windowMs: RATE_LIMIT_CONFIG.authWindowMs,
  maxRequests: RATE_LIMIT_CONFIG.authMaxRequests,
  message: 'Too many authentication attempts. Please wait a few minutes before trying again.',
});

export const writeRateLimiter = createRateLimiter({
  name: 'write',
  windowMs: RATE_LIMIT_CONFIG.writeWindowMs,
  maxRequests: RATE_LIMIT_CONFIG.writeMaxRequests,
  message: 'Too many write requests from this client. Please slow down and try again shortly.',
  skip: (req) => !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method),
});

export const apiRateLimiter = createRateLimiter({
  name: 'api',
  windowMs: RATE_LIMIT_CONFIG.apiWindowMs,
  maxRequests: RATE_LIMIT_CONFIG.apiMaxRequests,
  message: 'API rate limit exceeded. Please wait briefly before making more requests.',
  skip: (req) => req.path === '/health',
});
