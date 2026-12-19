import { defaultPermissionsForRole } from '../../../shared/permissions.ts';
import type { AuthUser, UserPermissions } from '../../../shared/types.ts';
import type { CloudflareEnv, MiddlewareFn } from '../types/env.ts';
import { verifyAuthToken } from '../utils/crypto.ts';
import { errorResponse } from '../utils/http.ts';
import { getUserByIdD1, verifyTemporaryApiKeyD1 } from '../services/d1AuthService.ts';

// Per-isolate fallback secret used ONLY if SESSION_SECRET secret is unset in local dev/tests.
// Production deployments MUST configure SESSION_SECRET via `wrangler secret put SESSION_SECRET`.
let runtimeFallbackSecret: string | null = null;

export function resolveSessionSecret(env: CloudflareEnv): string {
  const configured = (env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (!runtimeFallbackSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    runtimeFallbackSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return runtimeFallbackSecret;
}

export function getAdminPasscode(env: CloudflareEnv): string {
  return (env.ADMIN_PASSCODE || '').trim();
}

export function isAdminPasscodeSet(env: CloudflareEnv): boolean {
  return getAdminPasscode(env).length > 0;
}

export function getTempApiKeyTtlMs(env: CloudflareEnv): number {
  const minutes = Number(env.TEMP_API_KEY_TTL_MINUTES) || 15;
  return Math.max(1, Math.min(120, minutes)) * 60_000;
}

export function extractTempApiKey(request: Request): string | null {
  const headerKey = request.headers.get('x-api-key');
  if (headerKey && headerKey.trim()) return headerKey.trim();
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('ApiKey ')) {
    const key = authHeader.slice(7).trim();
    return key || null;
  }
  return null;
}

function buildVirtualAdmin(username: string): AuthUser {
  return {
    id: 0,
    fullName: 'Store Administrator',
    username,
    role: 'admin',
    phone: '',
    email: '',
    salesRepName: 'Store Administrator',
    hasSalesPassword: false,
    isActive: true,
    permissions: defaultPermissionsForRole('admin'),
    createdAt: new Date().toISOString(),
  };
}

export const requireAuth: MiddlewareFn = async (c, next) => {
  const authHeader = c.request.headers.get('authorization');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const rawApiKey = extractTempApiKey(c.request);

  if (!bearerToken && !rawApiKey) {
    return errorResponse(401, 'Authentication or temporary API key is required.', c.responseHeaders);
  }

  let resolvedUid: number | null = null;
  let resolvedUsername = 'admin';

  if (bearerToken) {
    const payload = await verifyAuthToken(bearerToken, resolveSessionSecret(c.env));
    if (!payload) {
      return errorResponse(401, 'Session expired or invalid. Please log in again.', c.responseHeaders);
    }
    resolvedUid = payload.uid;
    resolvedUsername = payload.username;
  }

  if (rawApiKey) {
    const keyRecord = await verifyTemporaryApiKeyD1(c.env.DB, rawApiKey);
    if (!keyRecord) {
      return errorResponse(401, 'Temporary API key is expired, revoked, or invalid.', c.responseHeaders);
    }
    if (resolvedUid !== null && keyRecord.userId !== resolvedUid) {
      return errorResponse(401, 'Temporary API key does not match the active session.', c.responseHeaders);
    }
    resolvedUid = keyRecord.userId;
    resolvedUsername = keyRecord.username;
  }

  if (resolvedUid === 0 && isAdminPasscodeSet(c.env)) {
    c.authUser = buildVirtualAdmin(resolvedUsername);
    return next();
  }

  const user = resolvedUid !== null ? await getUserByIdD1(c.env.DB, resolvedUid) : null;
  if (!user || !user.isActive) {
    return errorResponse(401, 'Account is inactive or unavailable.', c.responseHeaders);
  }

  c.authUser = user;
  return next();
};

export function requirePermission(...permissions: Array<keyof UserPermissions>): MiddlewareFn {
  return async (c, next) => {
    const user = c.authUser;
    if (!user) {
      return errorResponse(401, 'Authentication required.', c.responseHeaders);
    }
    if (user.role === 'admin' || permissions.every((p) => Boolean(user.permissions[p]))) {
      return next();
    }
    return errorResponse(403, 'You do not have permission to perform this action.', c.responseHeaders);
  };
}

export function requireAnyPermission(permissions: Array<keyof UserPermissions>): MiddlewareFn {
  return async (c, next) => {
    const user = c.authUser;
    if (!user) {
      return errorResponse(401, 'Authentication required.', c.responseHeaders);
    }
    if (user.role === 'admin' || permissions.some((p) => Boolean(user.permissions[p]))) {
      return next();
    }
    return errorResponse(403, 'You do not have permission to access this resource.', c.responseHeaders);
  };
}
