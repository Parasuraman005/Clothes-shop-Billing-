import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins } from '../config/env.ts';

function resolveRequestOrigin(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '';
  return host ? `${proto}://${host}` : '';
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

  if (req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}

export function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }

  const sameOrigin = resolveRequestOrigin(req);
  const allowed = new Set<string>(getAllowedOrigins());
  if (sameOrigin) {
    allowed.add(sameOrigin);
  }

  // Allow HTTPS Cloud Run / Google AI Studio preview origins when matching host
  const reqHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '';
  let originMatchesHost = false;
  try {
    const parsedOrigin = new URL(origin);
    originMatchesHost = Boolean(reqHost && parsedOrigin.host === reqHost);
  } catch {
    originMatchesHost = false;
  }

  if (allowed.has(origin) || originMatchesHost) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Idempotency-Key');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  if (req.path.startsWith('/api')) {
    res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
    return;
  }

  next();
}
