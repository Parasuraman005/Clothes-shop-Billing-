import type { AuthUser, UserPermissions, UserRole } from '../../shared/types.ts';
import { defaultPermissionsForRole, normalizePermissions } from '../../shared/permissions.ts';
import { db } from '../config/connection.ts';
import { seedSampleInventory } from '../seeds/seed.ts';
import { logAudit } from './auditQueries.ts';

export function mapUserRow(row: Record<string, unknown>): AuthUser {
  const role = row.role as UserRole;
  let rawPerms: Partial<UserPermissions> | null = null;
  try {
    rawPerms = JSON.parse(String(row.permissions_json)) as Partial<UserPermissions>;
  } catch {
    rawPerms = null;
  }
  const permissions = normalizePermissions(rawPerms, role);
  const salesPasswordHash = String(row.sales_password_hash || '');
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    username: String(row.username),
    role,
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    salesRepName: String(row.sales_rep_name || ''),
    hasSalesPassword: salesPasswordHash.length > 0,
    isActive: Boolean(row.is_active),
    permissions,
    createdAt: String(row.created_at),
  };
}

export function getAdminCount(): number {
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`).get() as { cnt: number };
  return row.cnt;
}

export function getUserById(id: number): AuthUser | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function getActiveUserAuthRecordByUsername(
  username: string
): { user: AuthUser; passwordHash: string } | null {
  const row = db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get(username.trim()) as Record<string, unknown> | undefined;
  if (!row || !row.is_active) return null;
  return {
    user: mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export function listUsers(): AuthUser[] {
  const rows = db.prepare('SELECT * FROM users ORDER BY id ASC').all() as Record<string, unknown>[];
  return rows.map(mapUserRow);
}

export function setupInitialAdmin(params: {
  fullName: string;
  username: string;
  passwordHash: string;
  seedSampleCatalog: boolean;
}): AuthUser {
  return db.transaction(() => {
    const adminCount = getAdminCount();
    if (adminCount > 0) {
      throw new Error('Administrator account has already been initialized.');
    }

    const now = new Date().toISOString();
    const permissions = defaultPermissionsForRole('admin');
    const result = db.prepare(`
      INSERT INTO users (full_name, username, password_hash, role, phone, email, is_active, permissions_json, created_at, updated_at)
      VALUES (?, ?, ?, 'admin', '', '', 1, ?, ?, ?)
    `).run(
      params.fullName.trim(),
      params.username.trim(),
      params.passwordHash,
      JSON.stringify(permissions),
      now,
      now
    );

    const userId = Number(result.lastInsertRowid);
    if (params.seedSampleCatalog) {
      seedSampleInventory(db, now);
    }
    logAudit('INITIAL_ADMIN_CLAIMED', 'user', String(userId), userId, params.username.trim(), {
      seedSampleCatalog: params.seedSampleCatalog,
    });

    return getUserById(userId)!;
  })();
}

export function createUser(
  input: {
    fullName: string;
    username: string;
    passwordHash: string;
    role: UserRole;
    phone: string;
    email: string;
    salesRepName?: string;
    salesPasswordHash?: string;
    isActive: boolean;
    permissions?: Partial<UserPermissions>;
  },
  actorId: number,
  actorName: string
): AuthUser {
  const now = new Date().toISOString();
  const perms = normalizePermissions(input.permissions, input.role);
  const salesRepName = (input.salesRepName || '').trim();
  const salesPasswordHash = input.salesPasswordHash || '';

  const result = db.prepare(`
    INSERT INTO users (
      full_name, username, password_hash, role, phone, email, sales_rep_name, sales_password_hash,
      is_active, permissions_json, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.fullName.trim(),
    input.username.trim(),
    input.passwordHash,
    input.role,
    input.phone.trim(),
    input.email.trim(),
    salesRepName,
    salesPasswordHash,
    input.isActive ? 1 : 0,
    JSON.stringify(perms),
    now,
    now
  );

  const newId = Number(result.lastInsertRowid);
  logAudit('USER_CREATED', 'user', String(newId), actorId, actorName, {
    username: input.username.trim(),
    role: input.role,
    hasSalesRepIdentity: Boolean(salesRepName),
  });
  return getUserById(newId)!;
}

export function updateUser(
  userId: number,
  input: {
    fullName: string;
    username: string;
    passwordHash?: string;
    role: UserRole;
    phone: string;
    email: string;
    salesRepName?: string;
    salesPasswordHash?: string;
    isActive: boolean;
    permissions: Partial<UserPermissions>;
  },
  actorId: number,
  actorName: string
): AuthUser {
  const existing = getUserById(userId);
  if (!existing) throw new Error('User not found.');

  // Guard against deactivating or demoting the last active admin
  if (existing.role === 'admin' && (input.role !== 'admin' || !input.isActive)) {
    const activeAdmins = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?`)
      .get(userId) as { cnt: number };
    if (activeAdmins.cnt === 0) {
      throw new Error('At least one active administrator account must remain.');
    }
  }

  const existingRow = db.prepare('SELECT password_hash, sales_password_hash FROM users WHERE id = ?').get(userId) as {
    password_hash: string;
    sales_password_hash: string;
  };
  const nextPasswordHash = input.passwordHash || existingRow.password_hash;
  const nextSalesPasswordHash = input.salesPasswordHash || existingRow.sales_password_hash;

  const perms = normalizePermissions(input.permissions, input.role);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE users SET
      full_name = ?, username = ?, password_hash = ?, role = ?, phone = ?, email = ?,
      sales_rep_name = ?, sales_password_hash = ?, is_active = ?, permissions_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    input.fullName.trim(),
    input.username.trim(),
    nextPasswordHash,
    input.role,
    input.phone.trim(),
    input.email.trim(),
    (input.salesRepName ?? existing.salesRepName).trim(),
    nextSalesPasswordHash,
    input.isActive ? 1 : 0,
    JSON.stringify(perms),
    now,
    userId
  );

  logAudit('USER_UPDATED', 'user', String(userId), actorId, actorName, {
    username: input.username.trim(),
    role: input.role,
    isActive: input.isActive,
  });

  return getUserById(userId)!;
}

export function deleteUser(userId: number, actorId: number, actorName: string): void {
  const existing = getUserById(userId);
  if (!existing) throw new Error('User not found.');
  if (userId === actorId) {
    throw new Error('You cannot delete your own active account.');
  }
  if (existing.role === 'admin') {
    const otherAdmins = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?`)
      .get(userId) as { cnt: number };
    if (otherAdmins.cnt === 0) {
      throw new Error('Cannot delete the last active administrator account.');
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  logAudit('USER_DELETED', 'user', String(userId), actorId, actorName, { username: existing.username });
}
