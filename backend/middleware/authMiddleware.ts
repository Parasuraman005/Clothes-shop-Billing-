import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserPermissions } from '../../shared/types.ts';
import { getUserById } from '../../database/index.ts';
import { isAdminPasscodeSet } from '../config/env.ts';
import { verifyTemporaryApiKey } from '../services/apiKeyService.ts';
import { defaultPermissionsForRole, verifyAuthToken } from '../services/authService.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

function extractTempApiKey(req: Request): string | null {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('ApiKey ')) {
    const key = authHeader.slice(7).trim();
    return key || null;
  }
  return null;
}

function resolveVirtualAdmin(username: string): AuthUser {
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

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const rawApiKey = extractTempApiKey(req);

  if (!bearerToken && !rawApiKey) {
    res.status(401).json({ error: 'Authentication or temporary API key is required.' });
    return;
  }

  let resolvedUid: number | null = null;
  let resolvedUsername = 'admin';

  if (bearerToken) {
    const payload = verifyAuthToken(bearerToken);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
      return;
    }
    resolvedUid = payload.uid;
    resolvedUsername = payload.username;
  }

  if (rawApiKey) {
    const keyRecord = verifyTemporaryApiKey(rawApiKey);
    if (!keyRecord) {
      res.status(401).json({ error: 'Temporary API key is expired, revoked, or invalid.' });
      return;
    }
    if (resolvedUid !== null && keyRecord.userId !== resolvedUid) {
      res.status(401).json({ error: 'Temporary API key does not match the active session.' });
      return;
    }
    resolvedUid = keyRecord.userId;
    resolvedUsername = keyRecord.username;
  }

  // Virtual env-passcode admin session (uid === 0)
  if (resolvedUid === 0 && isAdminPasscodeSet()) {
    req.authUser = resolveVirtualAdmin(resolvedUsername);
    next();
    return;
  }

  const user = resolvedUid !== null ? getUserById(resolvedUid) : null;
  if (!user || !user.isActive) {
    res.status(401).json({ error: 'Account is inactive or unavailable.' });
    return;
  }

  req.authUser = user;
  next();
}

export function requirePermission(...permissions: Array<keyof UserPermissions>) {
  return function permissionMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.role === 'admin' || permissions.every((perm) => Boolean(user.permissions[perm]))) {
      next();
      return;
    }
    res.status(403).json({ error: 'You do not have permission to perform this action.' });
  };
}

export function requireAnyPermission(permissions: Array<keyof UserPermissions>) {
  return function anyPermissionMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.role === 'admin' || permissions.some((perm) => Boolean(user.permissions[perm]))) {
      next();
      return;
    }
    res.status(403).json({ error: 'You do not have permission to access this resource.' });
  };
}
