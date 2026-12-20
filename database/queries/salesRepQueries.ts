import type { SalesRepOption, SalesRepresentative } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

export type PasswordVerifier = (plainPassword: string, storedHash: string) => boolean;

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

export function listSalesRepresentatives(): SalesRepresentative[] {
  const rows = db
    .prepare('SELECT * FROM sales_representatives ORDER BY id ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapSalesRepRow);
}

export function getSalesRepresentativeById(id: number): SalesRepresentative | null {
  const row = db
    .prepare('SELECT * FROM sales_representatives WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapSalesRepRow(row) : null;
}

export function createSalesRepresentative(
  input: {
    fullName: string;
    repName: string;
    passwordHash: string;
    isActive?: boolean;
  },
  actorId: number,
  actorName: string
): SalesRepresentative {
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO sales_representatives (full_name, rep_name, password_hash, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    input.fullName.trim(),
    input.repName.trim(),
    input.passwordHash,
    input.isActive === false ? 0 : 1,
    now,
    now
  );

  const newId = Number(result.lastInsertRowid);
  logAudit('SALES_REP_CREATED', 'sales_rep', String(newId), actorId, actorName, {
    repName: input.repName.trim(),
  });
  return getSalesRepresentativeById(newId)!;
}

export function updateSalesRepresentative(
  repId: number,
  input: {
    fullName: string;
    repName: string;
    passwordHash?: string;
    isActive?: boolean;
  },
  actorId: number,
  actorName: string
): SalesRepresentative {
  const existing = getSalesRepresentativeById(repId);
  if (!existing) throw new Error('Sales representative not found.');

  const now = new Date().toISOString();
  const nextActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0;

  if (input.passwordHash) {
    db.prepare(`
      UPDATE sales_representatives SET
        full_name = ?, rep_name = ?, password_hash = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.fullName.trim(),
      input.repName.trim(),
      input.passwordHash,
      nextActive,
      now,
      repId
    );
  } else {
    db.prepare(`
      UPDATE sales_representatives SET
        full_name = ?, rep_name = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.fullName.trim(),
      input.repName.trim(),
      nextActive,
      now,
      repId
    );
  }

  logAudit('SALES_REP_UPDATED', 'sales_rep', String(repId), actorId, actorName, {
    repName: input.repName.trim(),
    isActive: Boolean(nextActive),
  });
  return getSalesRepresentativeById(repId)!;
}

export function deleteSalesRepresentative(repId: number, actorId: number, actorName: string): void {
  const existing = getSalesRepresentativeById(repId);
  if (!existing) throw new Error('Sales representative not found.');
  db.prepare('DELETE FROM sales_representatives WHERE id = ?').run(repId);
  logAudit('SALES_REP_DELETED', 'sales_rep', String(repId), actorId, actorName, {
    repName: existing.repName,
  });
}

export function listAuthorizedSalesReps(): SalesRepOption[] {
  const standaloneRows = db
    .prepare(`SELECT id, full_name, rep_name FROM sales_representatives WHERE is_active = 1 ORDER BY full_name ASC`)
    .all() as Record<string, unknown>[];

  const userRows = db
    .prepare(`SELECT id, full_name, username, role, sales_rep_name, sales_password_hash FROM users WHERE is_active = 1 ORDER BY full_name ASC`)
    .all() as Record<string, unknown>[];

  const options: SalesRepOption[] = [];

  for (const row of standaloneRows) {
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

  for (const row of userRows) {
    const id = Number(row.id);
    const repName = String(row.sales_rep_name || '').trim();
    const hasSalesPwd = String(row.sales_password_hash || '').length > 0;
    const isAdminOrExplicit = repName.length > 0 || hasSalesPwd || row.role === 'admin' || row.role === 'sales_rep';
    if (!isAdminOrExplicit) continue;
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

export function verifySalesRepresentativeInDb(
  salesRepKey: string | null,
  salesRepId: number | null,
  password: string,
  verifyPassword: PasswordVerifier
): { id: number; fullName: string } {
  const rawKey = (salesRepKey || '').trim();
  const upperKey = rawKey.toUpperCase();

  // Support formatted codes like REP-001 or USR-001 in addition to rep:1 / user:1
  let resolvedKey = rawKey;
  if (upperKey.startsWith('REP-') && /^\d+$/.test(upperKey.slice(4))) {
    resolvedKey = `rep:${Number(upperKey.slice(4))}`;
  } else if (upperKey.startsWith('USR-') && /^\d+$/.test(upperKey.slice(4))) {
    resolvedKey = `user:${Number(upperKey.slice(4))}`;
  }

  if (resolvedKey.startsWith('rep:')) {
    const repId = Number(resolvedKey.slice(4));
    const row = db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE id = ?`)
      .get(repId) as Record<string, unknown> | undefined;
    if (!row || !row.is_active) {
      throw new Error('Selected sales representative is inactive or not found.');
    }
    if (!verifyPassword(password, String(row.password_hash))) {
      throw new Error('Invalid sales representative password.');
    }
    return { id: Number(row.id), fullName: String(row.rep_name || row.full_name) };
  }

  if (resolvedKey.startsWith('user:')) {
    const userId = Number(resolvedKey.slice(5));
    const row = db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE id = ?`)
      .get(userId) as Record<string, unknown> | undefined;
    if (!row || !row.is_active) {
      throw new Error('Selected sales representative is inactive or not found.');
    }
    const salesHash = String(row.sales_password_hash || '');
    const targetHash = salesHash.length > 0 ? salesHash : String(row.password_hash);
    if (!verifyPassword(password, targetHash)) {
      throw new Error('Invalid sales representative password.');
    }
    const displayName = String(row.sales_rep_name || '').trim() || String(row.full_name);
    return { id: Number(row.id), fullName: displayName };
  }

  if (rawKey.length > 0 && !/^\d+$/.test(rawKey)) {
    // Allow matching by repName or username
    const repRow = db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE rep_name = ? COLLATE NOCASE`)
      .get(rawKey) as Record<string, unknown> | undefined;
    if (repRow && repRow.is_active && verifyPassword(password, String(repRow.password_hash))) {
      return { id: Number(repRow.id), fullName: String(repRow.rep_name || repRow.full_name) };
    }
    const userRow = db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE username = ? COLLATE NOCASE OR sales_rep_name = ? COLLATE NOCASE`)
      .get(rawKey, rawKey) as Record<string, unknown> | undefined;
    if (userRow && userRow.is_active) {
      const salesHash = String(userRow.sales_password_hash || '');
      const targetHash = salesHash.length > 0 ? salesHash : String(userRow.password_hash);
      if (verifyPassword(password, targetHash)) {
        const displayName = String(userRow.sales_rep_name || '').trim() || String(userRow.full_name);
        return { id: Number(userRow.id), fullName: displayName };
      }
    }
    throw new Error('Invalid sales representative ID or password.');
  }

  if (salesRepId !== null && salesRepId > 0) {
    const repRow = db
      .prepare(`SELECT id, full_name, rep_name, password_hash, is_active FROM sales_representatives WHERE id = ?`)
      .get(salesRepId) as Record<string, unknown> | undefined;
    if (repRow && repRow.is_active && verifyPassword(password, String(repRow.password_hash))) {
      return { id: Number(repRow.id), fullName: String(repRow.rep_name || repRow.full_name) };
    }

    const row = db
      .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash, is_active FROM users WHERE id = ?`)
      .get(salesRepId) as Record<string, unknown> | undefined;
    if (row && row.is_active) {
      const salesHash = String(row.sales_password_hash || '');
      const targetHash = salesHash.length > 0 ? salesHash : String(row.password_hash);
      if (verifyPassword(password, targetHash)) {
        const displayName = String(row.sales_rep_name || '').trim() || String(row.full_name);
        return { id: Number(row.id), fullName: displayName };
      }
    }
    throw new Error('Invalid sales representative password.');
  }

  // Fallback ("Verify by password only"): check standalone sales_representatives first, then users
  const standaloneRows = db
    .prepare(`SELECT id, full_name, rep_name, password_hash FROM sales_representatives WHERE is_active = 1`)
    .all() as Record<string, unknown>[];
  for (const row of standaloneRows) {
    if (verifyPassword(password, String(row.password_hash))) {
      return { id: Number(row.id), fullName: String(row.rep_name || row.full_name) };
    }
  }

  const userRows = db
    .prepare(`SELECT id, full_name, sales_rep_name, password_hash, sales_password_hash FROM users WHERE is_active = 1`)
    .all() as Record<string, unknown>[];
  for (const row of userRows) {
    const salesHash = String(row.sales_password_hash || '');
    const targetHash = salesHash.length > 0 ? salesHash : String(row.password_hash);
    if (verifyPassword(password, targetHash)) {
      const displayName = String(row.sales_rep_name || '').trim() || String(row.full_name);
      return { id: Number(row.id), fullName: displayName };
    }
  }
  throw new Error('Invalid sales representative password.');
}
