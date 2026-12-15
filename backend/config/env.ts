import crypto from 'crypto';
import path from 'path';

const RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

export const SERVER_PORT = Number(process.env.PORT) || 3000;
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
export const FRONTEND_DIST_DIR = path.resolve(ROOT_DIR, 'dist');
export const VITE_CONFIG_PATH = path.resolve(ROOT_DIR, 'vite.config.ts');
export const JSON_BODY_LIMIT = '2mb';

export const RATE_LIMIT_CONFIG = {
  apiWindowMs: 60_000,
  apiMaxRequests: Number(process.env.RATE_LIMIT_API_MAX) || 300,
  writeWindowMs: 60_000,
  writeMaxRequests: Number(process.env.RATE_LIMIT_WRITE_MAX) || 120,
  authWindowMs: 15 * 60_000,
  authMaxRequests: Number(process.env.RATE_LIMIT_AUTH_MAX) || 25,
};

export const CACHE_TTL_MS = {
  settings: 60_000,
  categories: 60_000,
  dashboard: 15_000,
  reports: 30_000,
};

const rawTempKeyMinutes = Number(process.env.TEMP_API_KEY_TTL_MINUTES) || 15;
export const TEMP_API_KEY_TTL_MS = Math.max(1, Math.min(120, rawTempKeyMinutes)) * 60_000;

export function getAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || '';
}

export function isAdminPasscodeSet(): boolean {
  return getAdminPasscode().length > 0;
}

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : RUNTIME_SECRET;
}

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>([
    `http://localhost:${SERVER_PORT}`,
    `http://127.0.0.1:${SERVER_PORT}`,
  ]);

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      origins.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed APP_URL placeholder
    }
  }

  const extra = process.env.ALLOWED_ORIGINS?.trim();
  if (extra) {
    for (const raw of extra.split(',')) {
      const cleaned = raw.trim();
      if (cleaned && /^https?:\/\//i.test(cleaned)) {
        try {
          origins.add(new URL(cleaned).origin);
        } catch {
          // Ignore invalid origin entry
        }
      }
    }
  }

  return Array.from(origins);
}
