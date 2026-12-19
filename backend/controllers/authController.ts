import type { Request, Response } from 'express';
import {
  getActiveUserAuthRecordByUsername,
  getAdminCount,
  getSettings,
  logAudit,
  setupInitialAdmin,
} from '../../database/index.ts';
import { CACHE_TTL_MS, getAdminPasscode, isAdminPasscodeSet } from '../config/env.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import {
  issueTemporaryApiKey,
  revokeTemporaryApiKey,
  rotateTemporaryApiKey,
} from '../services/apiKeyService.ts';
import {
  defaultPermissionsForRole,
  hashPassword,
  signAuthToken,
  timingSafeStringMatch,
  verifyPassword,
} from '../services/authService.ts';
import { getCachedOrCompute, invalidateCacheKeys } from '../services/cacheService.ts';

export function getAuthStatus(_req: Request, res: Response): void {
  const adminCount = getAdminCount();
  const settings = getCachedOrCompute('settings:current', CACHE_TTL_MS.settings, getSettings);
  res.json({
    needsAdminSetup: !isAdminPasscodeSet() && adminCount === 0,
    shopName: settings.shopName,
    logoDataUrl: settings.logoDataUrl,
    themeId: settings.themeId,
    fontId: settings.fontId,
  });
}

export function setupAdmin(req: Request, res: Response): void {
  if (isAdminPasscodeSet() || getAdminCount() > 0) {
    res.status(403).json({ error: 'Administrator setup is already locked.' });
    return;
  }

  const { fullName, username, password, seedSampleCatalog } = req.body ?? {};
  if (
    typeof fullName !== 'string' ||
    fullName.trim().length < 2 ||
    typeof username !== 'string' ||
    username.trim().length < 3 ||
    typeof password !== 'string' ||
    password.length < 6
  ) {
    res.status(400).json({
      error: 'Provide full name (min 2 chars), username (min 3 chars), and password (min 6 chars).',
    });
    return;
  }

  try {
    const user = setupInitialAdmin({
      fullName,
      username,
      passwordHash: hashPassword(password),
      seedSampleCatalog: Boolean(seedSampleCatalog),
    });
    invalidateCacheKeys(['dashboard:summary', 'categories:all']);
    const token = signAuthToken({ id: user.id, username: user.username, role: user.role });
    const tempKey = issueTemporaryApiKey({ id: user.id, username: user.username, role: user.role });
    res.status(201).json({
      token,
      user,
      tempApiKey: tempKey.tempApiKey,
      tempApiKeyExpiresAt: tempKey.expiresAt,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create administrator.' });
  }
}

export function login(req: Request, res: Response): void {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const envPasscode = getAdminPasscode();
  if (envPasscode.length > 0 && username.trim().toLowerCase() === 'admin') {
    if (timingSafeStringMatch(password, envPasscode)) {
      const token = signAuthToken({ id: 0, username: 'admin', role: 'admin' });
      const tempKey = issueTemporaryApiKey({ id: 0, username: 'admin', role: 'admin' });
      res.json({
        token,
        tempApiKey: tempKey.tempApiKey,
        tempApiKeyExpiresAt: tempKey.expiresAt,
        user: {
          id: 0,
          fullName: 'Store Administrator',
          username: 'admin',
          role: 'admin',
          phone: '',
          email: '',
          salesRepName: 'Store Administrator',
          hasSalesPassword: false,
          isActive: true,
          permissions: defaultPermissionsForRole('admin'),
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }
  }

  const authRecord = getActiveUserAuthRecordByUsername(username);
  if (!authRecord || !verifyPassword(password, authRecord.passwordHash)) {
    res.status(401).json({ error: 'Invalid username or password, or account is deactivated.' });
    return;
  }

  const token = signAuthToken({
    id: authRecord.user.id,
    username: authRecord.user.username,
    role: authRecord.user.role,
  });
  const tempKey = issueTemporaryApiKey({
    id: authRecord.user.id,
    username: authRecord.user.username,
    role: authRecord.user.role,
  });
  res.json({
    token,
    tempApiKey: tempKey.tempApiKey,
    tempApiKeyExpiresAt: tempKey.expiresAt,
    user: authRecord.user,
  });
}

export function rotateTempKey(req: AuthenticatedRequest, res: Response): void {
  const user = req.authUser!;
  const currentKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : null;
  const issued = rotateTemporaryApiKey(currentKey, {
    id: user.id,
    username: user.username,
    role: user.role,
  });
  res.json(issued);
}

export function logout(req: AuthenticatedRequest, res: Response): void {
  const currentKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : null;
  const revoked = revokeTemporaryApiKey(currentKey);
  if (req.authUser) {
    logAudit('USER_LOGOUT', 'user', String(req.authUser.id), req.authUser.id, req.authUser.username, {
      tempApiKeyRevoked: revoked,
    });
  }
  res.json({ ok: true });
}

export function getCurrentUser(req: AuthenticatedRequest, res: Response): void {
  res.json({ user: req.authUser });
}
