import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserPermissions } from '../../shared/types.ts';
import { getUserById } from '../../database/index.ts';
import { isAdminPasscodeSet } from '../config/env.ts';
import { defaultPermissionsForRole, verifyAuthToken } from '../services/authService.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return;
  }

  // Virtual env-passcode admin session (uid === 0)
  if (payload.uid === 0 && isAdminPasscodeSet()) {
    req.authUser = {
      id: 0,
      fullName: 'Store Administrator',
      username: payload.username,
      role: 'admin',
      phone: '',
      email: '',
      salesRepName: 'Store Administrator',
      hasSalesPassword: false,
      isActive: true,
      permissions: defaultPermissionsForRole('admin'),
      createdAt: new Date().toISOString(),
    };
    next();
    return;
  }

  const user = getUserById(payload.uid);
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
