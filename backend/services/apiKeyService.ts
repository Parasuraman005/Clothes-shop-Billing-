import crypto from 'crypto';
import type { UserRole } from '../../shared/types.ts';
import {
  findValidTempApiKeyByHash,
  insertTempApiKeyHash,
  revokeTempApiKeyByHash,
  type TempApiKeyRecord,
} from '../../database/index.ts';
import { TEMP_API_KEY_TTL_MS } from '../config/env.ts';

const TEMP_KEY_PREFIX = 'tl_tmp_';

function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

interface IssuedTempApiKey {
  tempApiKey: string;
  expiresAt: string;
  ttlSeconds: number;
}

export function issueTemporaryApiKey(user: {
  id: number;
  username: string;
  role: UserRole;
}): IssuedTempApiKey {
  const tokenBytes = crypto.randomBytes(24).toString('base64url');
  const tempApiKey = `${TEMP_KEY_PREFIX}${tokenBytes}`;
  const expiresAt = new Date(Date.now() + TEMP_API_KEY_TTL_MS).toISOString();

  insertTempApiKeyHash({
    keyHash: hashApiKey(tempApiKey),
    userId: user.id,
    username: user.username,
    role: user.role,
    expiresAt,
  });

  return {
    tempApiKey,
    expiresAt,
    ttlSeconds: Math.floor(TEMP_API_KEY_TTL_MS / 1000),
  };
}

export function rotateTemporaryApiKey(
  previousRawKey: string | null | undefined,
  user: { id: number; username: string; role: UserRole }
): IssuedTempApiKey {
  if (previousRawKey && previousRawKey.startsWith(TEMP_KEY_PREFIX)) {
    revokeTempApiKeyByHash(hashApiKey(previousRawKey));
  }
  return issueTemporaryApiKey(user);
}

export function verifyTemporaryApiKey(rawKey: string): TempApiKeyRecord | null {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith(TEMP_KEY_PREFIX) || trimmed.length < 24) {
    return null;
  }
  return findValidTempApiKeyByHash(hashApiKey(trimmed));
}

export function revokeTemporaryApiKey(rawKey: string | null | undefined): boolean {
  if (!rawKey) return false;
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith(TEMP_KEY_PREFIX)) return false;
  return revokeTempApiKeyByHash(hashApiKey(trimmed));
}
