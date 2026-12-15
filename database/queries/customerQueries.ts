import type { Customer } from '../../shared/types.ts';
import { db } from '../config/connection.ts';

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

export function searchCustomers(query: string, limit = 10): Customer[] {
  const q = query.trim();
  if (!q) return [];
  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const rows = db
    .prepare(`
      SELECT * FROM customers
      WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ? OR id = ?
      ORDER BY updated_at DESC, id DESC
      LIMIT ?
    `)
    .all(like, like, like, numericId, limit) as Record<string, unknown>[];
  return rows.map(mapCustomerRow);
}

function getCustomerById(id: number): Customer | null {
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapCustomerRow(row) : null;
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

  const maxRow = db.prepare(`SELECT COALESCE(MAX(id), 0) AS max_id FROM customers`).get() as { max_id: number };
  let seq = maxRow.max_id + 1;
  let code = `CUST-${String(seq).padStart(3, '0')}`;
  while (db.prepare(`SELECT id FROM customers WHERE customer_code = ?`).get(code)) {
    seq += 1;
    code = `CUST-${String(seq).padStart(3, '0')}`;
  }

  const res = db
    .prepare(`
      INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(code, cleanName || 'Customer', cleanPhone, cleanAddress, now, now);

  return Number(res.lastInsertRowid);
}
