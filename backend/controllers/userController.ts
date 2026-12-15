import type { Request, Response } from 'express';
import type { UserRole } from '../../shared/types.ts';
import {
  createUser,
  deleteUser,
  getUserById,
  listUsers,
  revokeUserTempApiKeys,
  updateUser,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { defaultPermissionsForRole, hashPassword } from '../services/authService.ts';
import { invalidateCacheKeys } from '../services/cacheService.ts';
import { parsePositiveIntId } from '../utils/httpError.ts';

const VALID_ROLES: UserRole[] = ['admin', 'manager', 'sales_rep'];

export function getUsers(_req: Request, res: Response): void {
  res.json({ users: listUsers() });
}

export function getUser(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'user');
  const user = getUserById(id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user });
}

export function addUser(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  const role: UserRole = VALID_ROLES.includes(b.role) ? b.role : 'sales_rep';
  if (!b.fullName || !b.username || !b.password) {
    res.status(400).json({ error: 'Full name, username, and login password are required.' });
    return;
  }
  if (String(b.password).length < 4) {
    res.status(400).json({ error: 'Login password must be at least 4 characters.' });
    return;
  }
  if (typeof b.salesPassword === 'string' && b.salesPassword.length > 0 && b.salesPassword.length < 4) {
    res.status(400).json({ error: 'Sales password must be at least 4 characters when provided.' });
    return;
  }
  try {
    const user = createUser(
      {
        fullName: String(b.fullName),
        username: String(b.username),
        passwordHash: hashPassword(String(b.password)),
        role,
        phone: String(b.phone || ''),
        email: String(b.email || ''),
        salesRepName: String(b.salesRepName || ''),
        salesPasswordHash:
          typeof b.salesPassword === 'string' && b.salesPassword.trim().length > 0
            ? hashPassword(b.salesPassword)
            : '',
        isActive: b.isActive !== false,
        permissions: b.permissions,
      },
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['dashboard:summary']);
    res.status(201).json({ user });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Username is already taken.'
        : err instanceof Error
          ? err.message
          : 'Failed to create user.';
    res.status(400).json({ error: msg });
  }
}

export function editUser(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'user');
  const b = req.body ?? {};
  const role: UserRole = VALID_ROLES.includes(b.role) ? b.role : 'sales_rep';
  if (!b.fullName || !b.username) {
    res.status(400).json({ error: 'Full name and username are required.' });
    return;
  }
  if (typeof b.password === 'string' && b.password.length > 0 && b.password.length < 4) {
    res.status(400).json({ error: 'New login password must be at least 4 characters.' });
    return;
  }
  if (typeof b.salesPassword === 'string' && b.salesPassword.length > 0 && b.salesPassword.length < 4) {
    res.status(400).json({ error: 'New sales password must be at least 4 characters.' });
    return;
  }
  try {
    const user = updateUser(
      id,
      {
        fullName: String(b.fullName),
        username: String(b.username),
        passwordHash: typeof b.password === 'string' && b.password.trim().length > 0 ? hashPassword(b.password) : undefined,
        role,
        phone: String(b.phone || ''),
        email: String(b.email || ''),
        salesRepName: typeof b.salesRepName === 'string' ? b.salesRepName : undefined,
        salesPasswordHash:
          typeof b.salesPassword === 'string' && b.salesPassword.trim().length > 0
            ? hashPassword(b.salesPassword)
            : undefined,
        isActive: Boolean(b.isActive),
        permissions: b.permissions ?? defaultPermissionsForRole(role),
      },
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['dashboard:summary']);
    if (!user.isActive) {
      revokeUserTempApiKeys(user.id);
    }
    res.json({ user });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Username is already taken.'
        : err instanceof Error
          ? err.message
          : 'Failed to update user.';
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
}

export function removeUser(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'user');
  try {
    deleteUser(id, req.authUser!.id, req.authUser!.username);
    revokeUserTempApiKeys(id);
    invalidateCacheKeys(['dashboard:summary']);
    res.json({ ok: true });
  } catch (err) {
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to delete user.' });
  }
}
