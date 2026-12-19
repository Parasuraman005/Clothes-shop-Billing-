import { defaultPermissionsForRole, normalizePermissions } from '../../../shared/permissions.ts';
import type {
  AuthUser,
  SalesRepOption,
  SalesRepresentative,
  UserPermissions,
  UserRole,
} from '../../../shared/types.ts';
import type { D1Database } from '../types/env.ts';
import {
  generateTempApiKey,
  sha256Hex,
  TEMP_KEY_PREFIX,
  verifyPassword,
} from '../utils/crypto.ts';
import { buildAuditInsertStmt, logAuditD1 } from './d1AuditService.ts';

function mapUserRow(row: Record<string, unknown>): AuthUser {
  const role = row.role as UserRole;
  let rawPerms: Partial<UserPermissions> | null = null;
  try {
    rawPerms = JSON.parse(String(row.permissions_json)) as Partial<UserPermissions>;
  } catch {
    rawPerms = null;
  }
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
    permissions: normalizePermissions(rawPerms, role),
    createdAt: String(row.created_at),
  };
}

function mapSalesRepRow(row: Record<string, unknown>): SalesRepresentative {
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    repName: String(row.rep_name),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getAdminCountD1(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
    .first<{ cnt: number }>();
  return Number(row?.cnt || 0);
}

export async function getUserByIdD1(db: D1Database, id: number): Promise<AuthUser | null> {
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? mapUserRow(row) : null;
}

export async function getActiveUserAuthRecordByUsernameD1(
  db: D1Database,
  username: string
): Promise<{ user: AuthUser; passwordHash: string } | null> {
  const row = await db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .bind(username.trim())
    .first<Record<string, unknown>>();
  if (!row || !row.is_active) return null;
  return {
    user: mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export async function listUsersD1(db: D1Database): Promise<AuthUser[]> {
  const res = await db.prepare('SELECT * FROM users ORDER BY id ASC').all<Record<string, unknown>>();
  return (res.results || []).map(mapUserRow);
}

export async function setupInitialAdminD1(
  db: D1Database,
  params: {
    fullName: string;
    username: string;
    passwordHash: string;
    seedSampleCatalog: boolean;
  }
): Promise<AuthUser> {
  const adminCount = await getAdminCountD1(db);
  if (adminCount > 0) {
    throw new Error('Administrator account has already been initialized.');
  }

  const now = new Date().toISOString();
  const permissions = defaultPermissionsForRole('admin');
  const insertRes = await db
    .prepare(`
      INSERT INTO users (full_name, username, password_hash, role, phone, email, is_active, permissions_json, created_at, updated_at)
      VALUES (?, ?, ?, 'admin', '', '', 1, ?, ?, ?)
    `)
    .bind(params.fullName.trim(), params.username.trim(), params.passwordHash, JSON.stringify(permissions), now, now)
    .run();

  const userId = Number(insertRes.meta.last_row_id);

  if (params.seedSampleCatalog) {
    const cnt = await db.prepare('SELECT COUNT(*) AS cnt FROM products').first<{ cnt: number }>();
    if (Number(cnt?.cnt || 0) === 0) {
      const starterProducts = [
        ['PRD-001', '890100100101', 'Classic Oxford Button-Down Shirt', 'Shirts', 'L', 'Ivory White', 'ThreadLine Studio', 780, 1499, null, '5', 1, 28, 6],
        ['PRD-002', '890100100102', 'Linen Mandarin Collar Shirt', 'Shirts', 'M', 'Sandstone Beige', 'ThreadLine Studio', 920, 1799, null, '12', 1, 18, 5],
        ['PRD-003', '890100100103', 'Selvedge Slim Tapered Denim', 'Trousers & Denim', '32', 'Raw Indigo', 'DenimCraft', 1350, 2699, 2499, '12', 1, 22, 5],
        ['PRD-004', '890100100104', 'Tailored Wool Blend Blazer', 'Outerwear', '40', 'Charcoal Slate', 'Savile Loom', 2900, 5499, null, '12', 1, 9, 3],
        ['PRD-005', '890100100105', 'Pleated Chino Trouser', 'Trousers & Denim', '34', 'Olive Khaki', 'ThreadLine Studio', 950, 1899, null, '12', 1, 24, 6],
        ['PRD-006', '890100100106', 'Combed Cotton Crewneck Tee', 'T-Shirts', 'M', 'Midnight Navy', 'Basics Co.', 320, 699, null, '5', 1, 45, 10],
        ['PRD-007', '890100100107', 'Fine Merino Knit Cardigan', 'Knitwear', 'L', 'Oatmeal', 'Savile Loom', 1650, 3299, null, '12', 1, 4, 5],
        ['PRD-008', '890100100108', 'Silk Blend Festive Kurta', 'Ethnic Wear', 'L', 'Deep Maroon', 'Vastra Heritage', 1450, 2899, 2599, '5', 1, 15, 4],
        ['PRD-009', '890100100109', 'A-Line Poplin Midi Dress', 'Dresses', 'S', 'Sage Green', 'Atelier Femme', 1200, 2499, null, '12', 1, 14, 4],
        ['PRD-010', '890100100110', 'Structured Trench Overcoat', 'Outerwear', 'M', 'Camel Tan', 'Savile Loom', 3400, 6499, null, '12', 1, 6, 3],
        ['PRD-011', '890100100111', 'Heavyweight Fleece Hoodie', 'Knitwear', 'XL', 'Obsidian Black', 'Basics Co.', 890, 1799, null, '12', 1, 3, 5],
        ['PRD-012', '890100100112', 'Handloom Cotton Stole', 'Accessories', 'Free Size', 'Muted Terracotta', 'Vastra Heritage', 410, 899, null, '5', 1, 30, 6],
      ] as const;

      const stmt = db.prepare(`
        INSERT OR IGNORE INTO products (
          product_code, barcode, name, category, size, colour, brand, purchase_price, selling_price,
          offer_rate, gst_rate, gst_inclusive, available_qty, min_stock_level, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      await db.batch(starterProducts.map((p) => stmt.bind(...p, now, now)));
    }
  }

  await logAuditD1(db, 'INITIAL_ADMIN_CLAIMED', 'user', String(userId), userId, params.username.trim(), {
    seedSampleCatalog: params.seedSampleCatalog,
  });

  return (await getUserByIdD1(db, userId))!;
}

export async function createUserD1(
  db: D1Database,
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
): Promise<AuthUser> {
  const now = new Date().toISOString();
  const perms = normalizePermissions(input.permissions, input.role);
  const salesRepName = (input.salesRepName || '').trim();
  const res = await db
    .prepare(`
      INSERT INTO users (
        full_name, username, password_hash, role, phone, email, sales_rep_name, sales_password_hash,
        is_active, permissions_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      input.fullName.trim(),
      input.username.trim(),
      input.passwordHash,
      input.role,
      input.phone.trim(),
      input.email.trim(),
      salesRepName,
      input.salesPasswordHash || '',
      input.isActive ? 1 : 0,
      JSON.stringify(perms),
      now,
      now
    )
    .run();

  const newId = Number(res.meta.last_row_id);
  await logAuditD1(db, 'USER_CREATED', 'user', String(newId), actorId, actorName, {
    username: input.username.trim(),
    role: input.role,
    hasSalesRepIdentity: Boolean(salesRepName),
  });
  return (await getUserByIdD1(db, newId))!;
}

export async function updateUserD1(
  db: D1Database,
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
): Promise<AuthUser> {
  const existingRow = await db
    .prepare('SELECT * FROM users WHERE id = ?')
    .bind(userId)
    .first<Record<string, unknown>>();
  if (!existingRow) throw new Error('User not found.');
  const existing = mapUserRow(existingRow);

  if (existing.role === 'admin' && (input.role !== 'admin' || !input.isActive)) {
    const activeAdmins = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?`)
      .bind(userId)
      .first<{ cnt: number }>();
    if (Number(activeAdmins?.cnt || 0) === 0) {
      throw new Error('At least one active administrator account must remain.');
    }
  }

  const nextPasswordHash = input.passwordHash || String(existingRow.password_hash);
  const nextSalesPasswordHash = input.salesPasswordHash || String(existingRow.sales_password_hash || '');
  const perms = normalizePermissions(input.permissions, input.role);
  const now = new Date().toISOString();

  await db.batch([
    db
      .prepare(`
        UPDATE users SET
          full_name = ?, username = ?, password_hash = ?, role = ?, phone = ?, email = ?,
          sales_rep_name = ?, sales_password_hash = ?, is_active = ?, permissions_json = ?, updated_at = ?
        WHERE id = ?
      `)
      .bind(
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
      ),
    buildAuditInsertStmt(db, 'USER_UPDATED', 'user', String(userId), actorId, actorName, {
      username: input.username.trim(),
      role: input.role,
      isActive: input.isActive,
    }),
  ]);

  if (!input.isActive) {
    await revokeUserTempApiKeysD1(db, userId);
  }
  return (await getUserByIdD1(db, userId))!;
}

export async function deleteUserD1(
  db: D1Database,
  userId: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getUserByIdD1(db, userId);
  if (!existing) throw new Error('User not found.');
  if (userId === actorId) throw new Error('You cannot delete your own active account.');
  if (existing.role === 'admin') {
    const otherAdmins = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?`)
      .bind(userId)
      .first<{ cnt: number }>();
    if (Number(otherAdmins?.cnt || 0) === 0) {
      throw new Error('Cannot delete the last active administrator account.');
    }
  }
  await db.batch([
    db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
    db.prepare('UPDATE temp_api_keys SET revoked = 1 WHERE user_id = ? AND revoked = 0').bind(userId),
    buildAuditInsertStmt(db, 'USER_DELETED', 'user', String(userId), actorId, actorName, {
      username: existing.username,
    }),
  ]);
}

// ---------- Sales Representatives ----------

export async function listSalesRepresentativesD1(db: D1Database): Promise<SalesRepresentative[]> {
  const res = await db
    .prepare('SELECT * FROM sales_representatives ORDER BY id ASC')
    .all<Record<string, unknown>>();
  return (res.results || []).map(mapSalesRepRow);
}

export async function getSalesRepresentativeByIdD1(
  db: D1Database,
  id: number
): Promise<SalesRepresentative | null> {
  const row = await db
    .prepare('SELECT * FROM sales_representatives WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  return row ? mapSalesRepRow(row) : null;
}

export async function createSalesRepresentativeD1(
  db: D1Database,
  input: { fullName: string; repName: string; passwordHash: string; isActive?: boolean },
  actorId: number,
  actorName: string
): Promise<SalesRepresentative> {
  const now = new Date().toISOString();
  const res = await db
    .prepare(`
      INSERT INTO sales_representatives (full_name, rep_name, password_hash, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .bind(input.fullName.trim(), input.repName.trim(), input.passwordHash, input.isActive === false ? 0 : 1, now, now)
    .run();
  const newId = Number(res.meta.last_row_id);
  await logAuditD1(db, 'SALES_REP_CREATED', 'sales_rep', String(newId), actorId, actorName, {
    repName: input.repName.trim(),
  });
  return (await getSalesRepresentativeByIdD1(db, newId))!;
}

export async function updateSalesRepresentativeD1(
  db: D1Database,
  repId: number,
  input: { fullName: string; repName: string; passwordHash?: string; isActive?: boolean },
  actorId: number,
  actorName: string
): Promise<SalesRepresentative> {
  const existing = await getSalesRepresentativeByIdD1(db, repId);
  if (!existing) throw new Error('Sales representative not found.');
  const now = new Date().toISOString();
  const nextActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0;

  const updateStmt = input.passwordHash
    ? db
        .prepare(`UPDATE sales_representatives SET full_name = ?, rep_name = ?, password_hash = ?, is_active = ?, updated_at = ? WHERE id = ?`)
        .bind(input.fullName.trim(), input.repName.trim(), input.passwordHash, nextActive, now, repId)
    : db
        .prepare(`UPDATE sales_representatives SET full_name = ?, rep_name = ?, is_active = ?, updated_at = ? WHERE id = ?`)
        .bind(input.fullName.trim(), input.repName.trim(), nextActive, now, repId);

  await db.batch([
    updateStmt,
    buildAuditInsertStmt(db, 'SALES_REP_UPDATED', 'sales_rep', String(repId), actorId, actorName, {
      repName: input.repName.trim(),
      isActive: Boolean(nextActive),
    }),
  ]);
  return (await getSalesRepresentativeByIdD1(db, repId))!;
}

export async function deleteSalesRepresentativeD1(
  db: D1Database,
  repId: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getSalesRepresentativeByIdD1(db, repId);
  if (!existing) throw new Error('Sales representative not found.');
  await db.batch([
    db.prepare('DELETE FROM sales_representatives WHERE id = ?').bind(repId),
    buildAuditInsertStmt(db, 'SALES_REP_DELETED', 'sales_rep', String(repId), actorId, actorName, {
      repName: existing.repName,
    }),
  ]);
}

export async function listAuthorizedSalesRepsD1(db: D1Database): Promise<SalesRepOption[]> {
  const [standaloneRes, userRes] = await Promise.all([
    db.prepare(`SELECT id, full_name, rep_name FROM sales_representatives WHERE is_active = 1 ORDER BY full_name ASC`).all<Record<string, unknown>>(),
    db.prepare(`SELECT id, full_name, username, role, sales_rep_name, sales_password_hash FROM users WHERE is_active = 1 ORDER BY full_name ASC`).all<Record<string, unknown>>(),
  ]);

  const options: SalesRepOption[] = [];
  for (const row of standaloneRes.results || []) {
    const id = Number(row.id);
    options.push({
      key: `rep:${id}`,
      id,
      code: `REP-${String(id).padStart(3, '0')}`,
      source: 'rep',
      fullName: String(row.full_name),
      repName: String(row.rep_name),
    });
  }
  for (const row of userRes.results || []) {
    const id = Number(row.id);
    const repName = String(row.sales_rep_name || '').trim();
    const hasSalesPwd = String(row.sales_password_hash || '').length > 0;
    if (!repName && !hasSalesPwd && row.role !== 'admin' && row.role !== 'sales_rep') continue;
    options.push({
      key: `user:${id}`,
      id,
      code: `USR-${String(id).padStart(3, '0')}`,
      source: 'user',
      fullName: String(row.full_name),
      repName: repName || String(row.full_name),
    });
  }
  return options;
}

export async function verifySalesRepresentativeD1(
  db: D1Database,
  salesRepKey: string | null,
  salesRepId: number | null,
  password: string
): Promise<{ id: number; fullName: string }> {
  const rawKey = (salesRepKey || '').trim();
  const upperKey = rawKey.toUpperCase();
  let resolvedKey = rawKey;
  if (upperKey.startsWith('REP-') && /^\d+$/.test(upperKey.slice(4))) {
    resolvedKey = `rep:${Number(upperKey.slice(4))}`;
  } else if (upperKey.startsWith('USR-') && /^\d+$/.test(upperKey.slice(4))) {
    resolvedKey = `user:${Number(upperKey.slice(4))}`;
  }

  if (resolvedKey.startsWith('rep:')) {
    const repId = Number(resolvedKey.slice(4));
    const row = await db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE id = ?`)
      .bind(repId)
      .first<Record<string, unknown>>();
    if (!row || !row.is_active) throw new Error('Selected sales representative is inactive or not found.');
    if (!(await verifyPassword(password, String(row.password_hash)))) {
      throw new Error('Invalid sales representative password.');
    }
    return { id: Number(row.id), fullName: String(row.rep_name || row.full_name) };
  }

  if (resolvedKey.startsWith('user:')) {
    const userId = Number(resolvedKey.slice(5));
    const row = await db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE id = ?`)
      .bind(userId)
      .first<Record<string, unknown>>();
    if (!row || !row.is_active) throw new Error('Selected sales representative is inactive or not found.');
    const salesHash = String(row.sales_password_hash || '');
    const targetHash = salesHash.length > 0 ? salesHash : String(row.password_hash);
    if (!(await verifyPassword(password, targetHash))) {
      throw new Error('Invalid sales representative password.');
    }
    return { id: Number(row.id), fullName: String(row.sales_rep_name || '').trim() || String(row.full_name) };
  }

  if (rawKey.length > 0 && !/^\d+$/.test(rawKey)) {
    const repRow = await db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE rep_name = ? COLLATE NOCASE`)
      .bind(rawKey)
      .first<Record<string, unknown>>();
    if (repRow && repRow.is_active && (await verifyPassword(password, String(repRow.password_hash)))) {
      return { id: Number(repRow.id), fullName: String(repRow.rep_name || repRow.full_name) };
    }
    const userRow = await db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE username = ? COLLATE NOCASE OR sales_rep_name = ? COLLATE NOCASE`)
      .bind(rawKey, rawKey)
      .first<Record<string, unknown>>();
    if (userRow && userRow.is_active) {
      const targetHash = String(userRow.sales_password_hash || '') || String(userRow.password_hash);
      if (await verifyPassword(password, targetHash)) {
        return { id: Number(userRow.id), fullName: String(userRow.sales_rep_name || '').trim() || String(userRow.full_name) };
      }
    }
    throw new Error('Invalid sales representative ID or password.');
  }

  if (salesRepId !== null && salesRepId > 0) {
    const repRow = await db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE id = ?`)
      .bind(salesRepId)
      .first<Record<string, unknown>>();
    if (repRow && repRow.is_active && (await verifyPassword(password, String(repRow.password_hash)))) {
      return { id: Number(repRow.id), fullName: String(repRow.rep_name || repRow.full_name) };
    }
    const row = await db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE id = ?`)
      .bind(salesRepId)
      .first<Record<string, unknown>>();
    if (row && row.is_active) {
      const targetHash = String(row.sales_password_hash || '') || String(row.password_hash);
      if (await verifyPassword(password, targetHash)) {
        return { id: Number(row.id), fullName: String(row.sales_rep_name || '').trim() || String(row.full_name) };
      }
    }
    throw new Error('Invalid sales representative password.');
  }

  // Fallback: verify by password across active reps then users
  const [repsRes, usersRes] = await Promise.all([
    db.prepare(`SELECT id, full_name, rep_name, password_hash FROM sales_representatives WHERE is_active = 1`).all<Record<string, unknown>>(),
    db.prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash FROM users WHERE is_active = 1`).all<Record<string, unknown>>(),
  ]);
  for (const row of repsRes.results || []) {
    if (await verifyPassword(password, String(row.password_hash))) {
      return { id: Number(row.id), fullName: String(row.rep_name || row.full_name) };
    }
  }
  for (const row of usersRes.results || []) {
    const targetHash = String(row.sales_password_hash || '') || String(row.password_hash);
    if (await verifyPassword(password, targetHash)) {
      return { id: Number(row.id), fullName: String(row.sales_rep_name || '').trim() || String(row.full_name) };
    }
  }
  throw new Error('Invalid sales representative password.');
}

// ---------- Temporary API Keys ----------

export interface TempApiKeyRecord {
  id: number;
  userId: number;
  username: string;
  role: UserRole;
  expiresAt: string;
}

export async function issueTemporaryApiKeyD1(
  db: D1Database,
  user: { id: number; username: string; role: UserRole },
  ttlMs: number
): Promise<{ tempApiKey: string; expiresAt: string; ttlSeconds: number }> {
  const tempApiKey = generateTempApiKey();
  const keyHash = await sha256Hex(tempApiKey);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  await db.batch([
    db.prepare(`DELETE FROM temp_api_keys WHERE expires_at <= ? OR revoked = 1`).bind(now),
    db
      .prepare(`
        INSERT INTO temp_api_keys (key_hash, user_id, username, role, expires_at, revoked, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
      `)
      .bind(keyHash, user.id, user.username, user.role, expiresAt, now),
  ]);

  return {
    tempApiKey,
    expiresAt,
    ttlSeconds: Math.floor(ttlMs / 1000),
  };
}

export async function verifyTemporaryApiKeyD1(
  db: D1Database,
  rawKey: string
): Promise<TempApiKeyRecord | null> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith(TEMP_KEY_PREFIX) || trimmed.length < 24) return null;
  const keyHash = await sha256Hex(trimmed);
  const now = new Date().toISOString();
  const row = await db
    .prepare(`
      SELECT id, user_id, username, role, expires_at
      FROM temp_api_keys
      WHERE key_hash = ? AND revoked = 0 AND expires_at > ?
      LIMIT 1
    `)
    .bind(keyHash, now)
    .first<Record<string, unknown>>();
  if (!row) return null;

  await db.prepare(`UPDATE temp_api_keys SET last_used_at = ? WHERE id = ?`).bind(now, Number(row.id)).run();
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    username: String(row.username),
    role: row.role as UserRole,
    expiresAt: String(row.expires_at),
  };
}

export async function revokeTemporaryApiKeyD1(db: D1Database, rawKey: string | null | undefined): Promise<boolean> {
  if (!rawKey || !rawKey.trim().startsWith(TEMP_KEY_PREFIX)) return false;
  const keyHash = await sha256Hex(rawKey.trim());
  const res = await db
    .prepare(`UPDATE temp_api_keys SET revoked = 1 WHERE key_hash = ? AND revoked = 0`)
    .bind(keyHash)
    .run();
  return (res.meta.changes || 0) > 0;
}

export async function revokeUserTempApiKeysD1(db: D1Database, userId: number): Promise<number> {
  const res = await db
    .prepare(`UPDATE temp_api_keys SET revoked = 1 WHERE user_id = ? AND revoked = 0`)
    .bind(userId)
    .run();
  return res.meta.changes || 0;
}

export async function purgeExpiredSecurityRecordsD1(db: D1Database): Promise<void> {
  const nowIso = new Date().toISOString();
  const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.batch([
    db.prepare(`DELETE FROM temp_api_keys WHERE expires_at <= ? OR revoked = 1`).bind(nowIso),
    db.prepare(`DELETE FROM rate_limit_violations WHERE created_at <= ?`).bind(thirtyDaysAgoIso),
  ]);
}
