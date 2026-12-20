import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_DIR = path.resolve(__dirname, '..');
export const PROJECT_ROOT = path.resolve(BACKEND_DIR, '..');

const RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

const rawArgs = process.argv.slice(2);
const cliArgs = new Set(rawArgs);
if (cliArgs.has('--standalone')) {
  process.env.STANDALONE_BACKEND = 'true';
}
if (cliArgs.has('--production')) {
  process.env.NODE_ENV = 'production';
}

function getCliFlagValue(flag: string): string | undefined {
  for (let i = 0; i < rawArgs.length; i += 1) {
    const arg = rawArgs[i];
    if (arg === flag && i + 1 < rawArgs.length) {
      return rawArgs[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const cliPort = Number(getCliFlagValue('--port'));
export const SERVER_PORT =
  Number.isInteger(cliPort) && cliPort > 0 && cliPort <= 65535
    ? cliPort
    : Number(process.env.PORT) || 3000;
export const SERVER_HOST = (getCliFlagValue('--host') || process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';
export const IS_STANDALONE_BACKEND = process.env.STANDALONE_BACKEND === 'true';

function resolveFrontendDistDir(): string {
  const configured = process.env.FRONTEND_DIST_DIR?.trim();
  if (configured) {
    return path.resolve(BACKEND_DIR, configured);
  }
  const rootDist = path.resolve(PROJECT_ROOT, 'dist');
  const frontendDist = path.resolve(PROJECT_ROOT, 'frontend', 'dist');
  if (fs.existsSync(path.join(rootDist, 'index.html'))) {
    return rootDist;
  }
  if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
    return frontendDist;
  }
  return rootDist;
}

export const FRONTEND_DIST_DIR = resolveFrontendDistDir();
export const VITE_CONFIG_PATH = path.resolve(PROJECT_ROOT, 'vite.config.ts');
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

  // Allow independent standalone Vite frontend origin during local development
  if (!IS_PRODUCTION) {
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:4173');
    origins.add('http://127.0.0.1:4173');
  }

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
