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
    options.push({
      key: `rep:${Number(row.id)}`,
      id: Number(row.id),
      source: 'rep',
      fullName: String(row.full_name),
      repName: String(row.rep_name),
    });
  }

  for (const row of userRows) {
    const repName = String(row.sales_rep_name || '').trim();
    const hasSalesPwd = String(row.sales_password_hash || '').length > 0;
    const isAdminOrExplicit = repName.length > 0 || hasSalesPwd || row.role === 'admin' || row.role === 'sales_rep';
    if (!isAdminOrExplicit) continue;
    options.push({
      key: `user:${Number(row.id)}`,
      id: Number(row.id),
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
  const key = (salesRepKey || '').trim();

  if (key.startsWith('rep:')) {
    const repId = Number(key.slice(4));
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

  if (key.startsWith('user:')) {
    const userId = Number(key.slice(5));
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

  if (salesRepId !== null && salesRepId > 0) {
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
