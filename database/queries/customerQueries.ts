import type { Customer } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

function mapCustomerRow(row: Record<string, unknown>): Customer {
  return {
    id: Number(row.id),
    customerCode: String(row.customer_code),
    name: String(row.name),
    phone: String(row.phone || ''),
    address: String(row.address || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function generateNextCustomerCode(): string {
  const maxRow = db
    .prepare(`SELECT COALESCE(MAX(id), 0) AS max_id FROM customers`)
    .get() as { max_id: number };
  let seq = maxRow.max_id + 1;
  let code = `CUST-${String(seq).padStart(3, '0')}`;
  while (db.prepare(`SELECT id FROM customers WHERE customer_code = ?`).get(code)) {
    seq += 1;
    code = `CUST-${String(seq).padStart(3, '0')}`;
  }
  return code;
}

export function searchCustomers(query: string, limit = 10): Customer[] {
  const q = query.trim();
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
  if (!q) {
    const rows = db
      .prepare(`SELECT * FROM customers ORDER BY updated_at DESC, id DESC LIMIT ?`)
      .all(safeLimit) as Record<string, unknown>[];
    return rows.map(mapCustomerRow);
  }
  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const rows = db
    .prepare(`
      SELECT * FROM customers
      WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ? OR id = ?
      ORDER BY updated_at DESC, id DESC
      LIMIT ?
    `)
    .all(like, like, like, numericId, safeLimit) as Record<string, unknown>[];
  return rows.map(mapCustomerRow);
}

export function listCustomersPaginated(options: {
  search?: string;
  limit?: number;
  offset?: number;
} = {}): { customers: Customer[]; total: number } {
  const q = (options.search || '').trim();
  const limit = Math.max(1, Math.min(200, Math.round(Number(options.limit) || 50)));
  const offset = Math.max(0, Math.round(Number(options.offset) || 0));

  if (!q) {
    const total = (db.prepare('SELECT COUNT(*) AS cnt FROM customers').get() as { cnt: number }).cnt;
    const rows = db
      .prepare('SELECT * FROM customers ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as Record<string, unknown>[];
    return { customers: rows.map(mapCustomerRow), total };
  }

  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const where = 'WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ? OR id = ?';
  const total = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM customers ${where}`).get(like, like, like, numericId) as {
      cnt: number;
    }
  ).cnt;
  const rows = db
    .prepare(`SELECT * FROM customers ${where} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(like, like, like, numericId, limit, offset) as Record<string, unknown>[];

  return { customers: rows.map(mapCustomerRow), total };
}

export function getCustomerById(id: number): Customer | null {
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapCustomerRow(row) : null;
}

export function createCustomer(
  input: { name: string; phone?: string; address?: string },
  actorId: number,
  actorName: string
): Customer {
  return db.transaction(() => {
    const cleanName = input.name.trim();
    const cleanPhone = (input.phone || '').trim();
    const cleanAddress = (input.address || '').trim();
    if (!cleanName) {
      throw new Error('Customer name is required.');
    }
    if (cleanPhone) {
      const existingPhone = db
        .prepare(`SELECT id FROM customers WHERE phone = ? LIMIT 1`)
        .get(cleanPhone) as { id: number } | undefined;
      if (existingPhone) {
        throw new Error('A customer with this phone number already exists.');
      }
    }

    const now = new Date().toISOString();
    const code = generateNextCustomerCode();
    const res = db
      .prepare(`
        INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(code, cleanName, cleanPhone, cleanAddress, now, now);

    const id = Number(res.lastInsertRowid);
    logAudit('CUSTOMER_CREATED', 'customer', String(id), actorId, actorName, {
      customerCode: code,
      name: cleanName,
    });
    return getCustomerById(id)!;
  })();
}

export function updateCustomer(
  id: number,
  input: { name: string; phone?: string; address?: string },
  actorId: number,
  actorName: string
): Customer {
  return db.transaction(() => {
    const existing = getCustomerById(id);
    if (!existing) throw new Error('Customer not found.');

    const cleanName = input.name.trim();
    const cleanPhone = (input.phone || '').trim();
    const cleanAddress = (input.address || '').trim();
    if (!cleanName) {
      throw new Error('Customer name is required.');
    }
    if (cleanPhone) {
      const dup = db
        .prepare(`SELECT id FROM customers WHERE phone = ? AND id != ? LIMIT 1`)
        .get(cleanPhone, id) as { id: number } | undefined;
      if (dup) {
        throw new Error('Another customer already uses this phone number.');
      }
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE customers SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?
    `).run(cleanName, cleanPhone, cleanAddress, now, id);

    logAudit('CUSTOMER_UPDATED', 'customer', String(id), actorId, actorName, {
      customerCode: existing.customerCode,
      name: cleanName,
    });
    return getCustomerById(id)!;
  })();
}

export function deleteCustomer(id: number, actorId: number, actorName: string): void {
  db.transaction(() => {
    const existing = getCustomerById(id);
    if (!existing) throw new Error('Customer not found.');
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    logAudit('CUSTOMER_DELETED', 'customer', String(id), actorId, actorName, {
      customerCode: existing.customerCode,
      name: existing.name,
    });
  })();
}

export function upsertCustomerForBill(input: {
  customerId?: number | null;
  name: string;
  phone: string;
  address: string;
}): number | null {
  const cleanName = input.name.trim();
  const cleanPhone = input.phone.trim();
  const cleanAddress = input.address.trim();

  if ((!cleanName || cleanName.toLowerCase() === 'walk-in customer') && !cleanPhone) {
    return null;
  }

  const now = new Date().toISOString();

  if (input.customerId && input.customerId > 0) {
    const existing = getCustomerById(input.customerId);
    if (existing) {
      db.prepare(`
        UPDATE customers SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?
      `).run(
        cleanName || existing.name,
        cleanPhone || existing.phone,
        cleanAddress || existing.address,
        now,
        existing.id
      );
      return existing.id;
    }
  }

  if (cleanPhone) {
    const byPhone = db
      .prepare(`SELECT id, name, address FROM customers WHERE phone = ? LIMIT 1`)
      .get(cleanPhone) as { id: number; name: string; address: string } | undefined;
    if (byPhone) {
      db.prepare(`UPDATE customers SET name = ?, address = ?, updated_at = ? WHERE id = ?`).run(
        cleanName || byPhone.name,
        cleanAddress || byPhone.address,
        now,
        byPhone.id
      );
      return byPhone.id;
    }
  }

  const code = generateNextCustomerCode();
  const res = db
    .prepare(`
      INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(code, cleanName || 'Customer', cleanPhone, cleanAddress, now, now);

  return Number(res.lastInsertRowid);
}
