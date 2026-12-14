import crypto from 'crypto';
import path from 'path';

const RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

export const SERVER_PORT = Number(process.env.PORT) || 3000;
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';
export const ROOT_DIR = process.cwd();
export const FRONTEND_DIR = path.resolve(ROOT_DIR, 'frontend');
export const FRONTEND_DIST_DIR = path.resolve(ROOT_DIR, 'dist');
export const VITE_CONFIG_PATH = path.resolve(ROOT_DIR, 'vite.config.ts');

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
