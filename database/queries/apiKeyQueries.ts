import type { UserRole } from '../../shared/types.ts';
import { db } from '../config/connection.ts';

export interface TempApiKeyRecord {
  id: number;
  userId: number;
  username: string;
  role: UserRole;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

function purgeExpiredTempApiKeys(nowIso: string = new Date().toISOString()): number {
  const res = db
    .prepare(`DELETE FROM temp_api_keys WHERE expires_at <= ? OR revoked = 1`)
    .run(nowIso);
  return res.changes;
}

export function insertTempApiKeyHash(input: {
  keyHash: string;
  userId: number;
  username: string;
  role: UserRole;
  expiresAt: string;
}): void {
  const now = new Date().toISOString();
  db.transaction(() => {
    // Clean stale keys opportunistically so the table remains compact
    purgeExpiredTempApiKeys(now);
    db.prepare(`
      INSERT INTO temp_api_keys (key_hash, user_id, username, role, expires_at, revoked, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(input.keyHash, input.userId, input.username, input.role, input.expiresAt, now);
  })();
}

export function findValidTempApiKeyByHash(keyHash: string): TempApiKeyRecord | null {
  const now = new Date().toISOString();
  const row = db
    .prepare(`
      SELECT id, user_id, username, role, expires_at, revoked, created_at, last_used_at
      FROM temp_api_keys
      WHERE key_hash = ? AND revoked = 0 AND expires_at > ?
      LIMIT 1
    `)
    .get(keyHash, now) as Record<string, unknown> | undefined;

  if (!row) return null;

  db.prepare(`UPDATE temp_api_keys SET last_used_at = ? WHERE id = ?`).run(now, Number(row.id));

  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    username: String(row.username),
    role: row.role as UserRole,
    expiresAt: String(row.expires_at),
    revoked: Boolean(row.revoked),
    createdAt: String(row.created_at),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
  };
}

export function revokeTempApiKeyByHash(keyHash: string): boolean {
  const res = db
    .prepare(`UPDATE temp_api_keys SET revoked = 1 WHERE key_hash = ? AND revoked = 0`)
    .run(keyHash);
  return res.changes > 0;
}

export function revokeUserTempApiKeys(userId: number): number {
  const res = db
    .prepare(`UPDATE temp_api_keys SET revoked = 1 WHERE user_id = ? AND revoked = 0`)
    .run(userId);
  return res.changes;
}
