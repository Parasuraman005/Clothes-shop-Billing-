import { normalizeGstRate } from '../../../shared/settingsDefaults.ts';
import type { Customer, Product, ProductCategory } from '../../../shared/types.ts';
import type { D1Database } from '../types/env.ts';
import { buildAuditInsertStmt, logAuditD1 } from './d1AuditService.ts';

// ---------- Categories ----------

function mapCategoryRow(row: Record<string, unknown>): ProductCategory {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    createdAt: String(row.created_at),
  };
}

export async function listCategoriesD1(db: D1Database): Promise<ProductCategory[]> {
  const res = await db.prepare('SELECT * FROM categories ORDER BY name ASC').all<Record<string, unknown>>();
  return (res.results || []).map(mapCategoryRow);
}

async function getCategoryByIdD1(db: D1Database, id: number): Promise<ProductCategory | null> {
  const row = await db.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? mapCategoryRow(row) : null;
}

export async function createCategoryD1(
  db: D1Database,
  input: { name: string; description: string },
  actorId: number,
  actorName: string
): Promise<ProductCategory> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Category name is required.');
  const now = new Date().toISOString();
  const res = await db
    .prepare(`INSERT INTO categories (name, description, created_at) VALUES (?, ?, ?)`)
    .bind(cleanName, (input.description || '').trim(), now)
    .run();
  const id = Number(res.meta.last_row_id);
  await logAuditD1(db, 'CATEGORY_CREATED', 'category', String(id), actorId, actorName, { name: cleanName });
  return (await getCategoryByIdD1(db, id))!;
}

export async function updateCategoryD1(
  db: D1Database,
  id: number,
  input: { name: string; description: string },
  actorId: number,
  actorName: string
): Promise<ProductCategory> {
  const existing = await getCategoryByIdD1(db, id);
  if (!existing) throw new Error('Category not found.');
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Category name is required.');

  const stmts = [
    db.prepare(`UPDATE categories SET name = ?, description = ? WHERE id = ?`).bind(cleanName, (input.description || '').trim(), id),
    buildAuditInsertStmt(db, 'CATEGORY_UPDATED', 'category', String(id), actorId, actorName, {
      previousName: existing.name,
      name: cleanName,
    }),
  ];
  if (existing.name !== cleanName) {
    stmts.push(
      db.prepare(`UPDATE products SET category = ? WHERE category = ? COLLATE NOCASE`).bind(cleanName, existing.name)
    );
  }
  await db.batch(stmts);
  return (await getCategoryByIdD1(db, id))!;
}

export async function deleteCategoryD1(
  db: D1Database,
  id: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getCategoryByIdD1(db, id);
  if (!existing) throw new Error('Category not found.');
  const linked = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE category = ? COLLATE NOCASE`)
    .bind(existing.name)
    .first<{ cnt: number }>();
  if (Number(linked?.cnt || 0) > 0) {
    throw new Error(`Cannot delete category "${existing.name}" because ${linked?.cnt} product(s) still belong to it.`);
  }
  await db.batch([
    db.prepare(`DELETE FROM categories WHERE id = ?`).bind(id),
    buildAuditInsertStmt(db, 'CATEGORY_DELETED', 'category', String(id), actorId, actorName, { name: existing.name }),
  ]);
}

// ---------- Products ----------

function mapProductRow(row: Record<string, unknown>): Product {
  const id = Number(row.id);
  const offerRaw = row.offer_rate;
  return {
    id,
    productCode: String(row.product_code || '').trim() || `PRD-${String(id).padStart(3, '0')}`,
    barcode: String(row.barcode),
    name: String(row.name),
    category: String(row.category),
    size: String(row.size),
    colour: String(row.colour),
    brand: String(row.brand || ''),
    purchasePrice: Number(row.purchase_price),
    sellingPrice: Number(row.selling_price),
    offerRate: offerRaw !== null && offerRaw !== undefined ? Number(offerRaw) : null,
    gstRate: normalizeGstRate(row.gst_rate, '5'),
    gstInclusive: row.gst_inclusive === undefined ? true : Boolean(row.gst_inclusive),
    availableQty: Number(row.available_qty),
    minStockLevel: Number(row.min_stock_level),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getNextProductCodeD1(db: D1Database): Promise<string> {
  const maxRow = await db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM products').first<{ max_id: number }>();
  let seq = Number(maxRow?.max_id || 0) + 1;
  let code = `PRD-${String(seq).padStart(3, '0')}`;
  while (await db.prepare('SELECT id FROM products WHERE product_code = ?').bind(code).first()) {
    seq += 1;
    code = `PRD-${String(seq).padStart(3, '0')}`;
  }
  return code;
}

export async function listProductsD1(
  db: D1Database,
  search?: string,
  options?: { category?: string; limit?: number; offset?: number }
): Promise<Product[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    clauses.push(`(
      product_code LIKE ? OR barcode LIKE ? OR name LIKE ? OR category LIKE ?
      OR size LIKE ? OR colour LIKE ? OR brand LIKE ? OR CAST(selling_price AS TEXT) LIKE ?
    )`);
    params.push(q, q, q, q, q, q, q, q);
  }
  if (options?.category && options.category.trim() && options.category !== 'All') {
    clauses.push('category = ? COLLATE NOCASE');
    params.push(options.category.trim());
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  if (options?.limit && options.limit > 0) {
    const safeLimit = Math.max(1, Math.min(500, Math.round(options.limit)));
    const safeOffset = Math.max(0, Math.round(options.offset || 0));
    const res = await db
      .prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .bind(...params, safeLimit, safeOffset)
      .all<Record<string, unknown>>();
    return (res.results || []).map(mapProductRow);
  }
  const res = await db
    .prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC`)
    .bind(...params)
    .all<Record<string, unknown>>();
  return (res.results || []).map(mapProductRow);
}

export async function countProductsD1(db: D1Database, search?: string, category?: string): Promise<number> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    clauses.push(`(
      product_code LIKE ? OR barcode LIKE ? OR name LIKE ? OR category LIKE ?
      OR size LIKE ? OR colour LIKE ? OR brand LIKE ? OR CAST(selling_price AS TEXT) LIKE ?
    )`);
    params.push(q, q, q, q, q, q, q, q);
  }
  if (category && category.trim() && category !== 'All') {
    clauses.push('category = ? COLLATE NOCASE');
    params.push(category.trim());
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const row = await db.prepare(`SELECT COUNT(*) AS cnt FROM products ${whereSql}`).bind(...params).first<{ cnt: number }>();
  return Number(row?.cnt || 0);
}

export async function getProductByIdD1(db: D1Database, id: number): Promise<Product | null> {
  const row = await db.prepare('SELECT * FROM products WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? mapProductRow(row) : null;
}

export async function createProductD1(
  db: D1Database,
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'productCode'> & { productCode?: string },
  actorId: number,
  actorName: string
): Promise<Product> {
  const purchasePrice = Number(input.purchasePrice);
  const sellingPrice = Number(input.sellingPrice);
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) throw new Error('Purchase price must be a non-negative number.');
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) throw new Error('Selling price must be a non-negative number.');

  const now = new Date().toISOString();
  let productCode = (input.productCode || '').trim() || (await getNextProductCodeD1(db));
  if (await db.prepare('SELECT id FROM products WHERE product_code = ?').bind(productCode).first()) {
    productCode = await getNextProductCodeD1(db);
  }
  const offerRate =
    input.offerRate !== null && input.offerRate !== undefined && Number(input.offerRate) > 0
      ? Number(input.offerRate)
      : null;

  const insertRes = await db
    .prepare(`
      INSERT INTO products (
        product_code, barcode, name, category, size, colour, brand,
        purchase_price, selling_price, offer_rate, gst_rate, gst_inclusive,
        available_qty, min_stock_level, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      productCode,
      input.barcode.trim(),
      input.name.trim(),
      input.category.trim(),
      input.size.trim(),
      input.colour.trim(),
      input.brand.trim(),
      purchasePrice,
      sellingPrice,
      offerRate,
      normalizeGstRate(input.gstRate),
      input.gstInclusive ? 1 : 0,
      Math.max(0, Math.round(Number(input.availableQty))),
      Math.max(0, Math.round(Number(input.minStockLevel) || 5)),
      now,
      now
    )
    .run();

  const id = Number(insertRes.meta.last_row_id);
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO categories (name, description, created_at) VALUES (?, '', ?)`).bind(input.category.trim(), now),
    buildAuditInsertStmt(db, 'PRODUCT_CREATED', 'product', String(id), actorId, actorName, {
      productCode,
      barcode: input.barcode.trim(),
      name: input.name.trim(),
    }),
  ]);
  return (await getProductByIdD1(db, id))!;
}

export async function updateProductD1(
  db: D1Database,
  id: number,
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'productCode'> & { productCode?: string },
  actorId: number,
  actorName: string
): Promise<Product> {
  const existing = await getProductByIdD1(db, id);
  if (!existing) throw new Error('Product not found.');

  const purchasePrice = Number(input.purchasePrice);
  const sellingPrice = Number(input.sellingPrice);
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) throw new Error('Purchase price must be a non-negative number.');
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) throw new Error('Selling price must be a non-negative number.');

  const now = new Date().toISOString();
  const offerRate =
    input.offerRate !== null && input.offerRate !== undefined && Number(input.offerRate) > 0
      ? Number(input.offerRate)
      : null;

  await db.batch([
    db
      .prepare(`
        UPDATE products SET
          barcode = ?, name = ?, category = ?, size = ?, colour = ?, brand = ?,
          purchase_price = ?, selling_price = ?, offer_rate = ?, gst_rate = ?, gst_inclusive = ?,
          available_qty = ?, min_stock_level = ?, updated_at = ?
        WHERE id = ?
      `)
      .bind(
        input.barcode.trim(),
        input.name.trim(),
        input.category.trim(),
        input.size.trim(),
        input.colour.trim(),
        input.brand.trim(),
        purchasePrice,
        sellingPrice,
        offerRate,
        normalizeGstRate(input.gstRate),
        input.gstInclusive ? 1 : 0,
        Math.max(0, Math.round(Number(input.availableQty))),
        Math.max(0, Math.round(Number(input.minStockLevel) || 5)),
        now,
        id
      ),
    db.prepare(`INSERT OR IGNORE INTO categories (name, description, created_at) VALUES (?, '', ?)`).bind(input.category.trim(), now),
    buildAuditInsertStmt(db, 'PRODUCT_UPDATED', 'product', String(id), actorId, actorName, {
      barcode: input.barcode.trim(),
      name: input.name.trim(),
      availableQty: input.availableQty,
    }),
  ]);
  return (await getProductByIdD1(db, id))!;
}

export async function deleteProductD1(
  db: D1Database,
  id: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getProductByIdD1(db, id);
  if (!existing) throw new Error('Product not found.');
  await db.batch([
    db.prepare('DELETE FROM products WHERE id = ?').bind(id),
    buildAuditInsertStmt(db, 'PRODUCT_DELETED', 'product', String(id), actorId, actorName, {
      barcode: existing.barcode,
      name: existing.name,
    }),
  ]);
}

// ---------- Customers ----------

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

async function generateNextCustomerCodeD1(db: D1Database): Promise<string> {
  const maxRow = await db.prepare(`SELECT COALESCE(MAX(id), 0) AS max_id FROM customers`).first<{ max_id: number }>();
  let seq = Number(maxRow?.max_id || 0) + 1;
  let code = `CUST-${String(seq).padStart(3, '0')}`;
  while (await db.prepare(`SELECT id FROM customers WHERE customer_code = ?`).bind(code).first()) {
    seq += 1;
    code = `CUST-${String(seq).padStart(3, '0')}`;
  }
  return code;
}

export async function searchCustomersD1(db: D1Database, query: string, limit = 10): Promise<Customer[]> {
  const q = query.trim();
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
  if (!q) {
    const res = await db
      .prepare(`SELECT * FROM customers ORDER BY updated_at DESC, id DESC LIMIT ?`)
      .bind(safeLimit)
      .all<Record<string, unknown>>();
    return (res.results || []).map(mapCustomerRow);
  }
  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const res = await db
    .prepare(`
      SELECT * FROM customers
      WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ? OR id = ?
      ORDER BY updated_at DESC, id DESC LIMIT ?
    `)
    .bind(like, like, like, numericId, safeLimit)
    .all<Record<string, unknown>>();
  return (res.results || []).map(mapCustomerRow);
}

export async function listCustomersPaginatedD1(
  db: D1Database,
  options: { search?: string; limit?: number; offset?: number } = {}
): Promise<{ customers: Customer[]; total: number }> {
  const q = (options.search || '').trim();
  const limit = Math.max(1, Math.min(200, Math.round(Number(options.limit) || 50)));
  const offset = Math.max(0, Math.round(Number(options.offset) || 0));

  if (!q) {
    const [cntRow, rowsRes] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS cnt FROM customers').first<{ cnt: number }>(),
      db.prepare('SELECT * FROM customers ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?').bind(limit, offset).all<Record<string, unknown>>(),
    ]);
    return { customers: (rowsRes.results || []).map(mapCustomerRow), total: Number(cntRow?.cnt || 0) };
  }

  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const where = 'WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ? OR id = ?';
  const [cntRow, rowsRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS cnt FROM customers ${where}`).bind(like, like, like, numericId).first<{ cnt: number }>(),
    db.prepare(`SELECT * FROM customers ${where} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`).bind(like, like, like, numericId, limit, offset).all<Record<string, unknown>>(),
  ]);
  return { customers: (rowsRes.results || []).map(mapCustomerRow), total: Number(cntRow?.cnt || 0) };
}

export async function getCustomerByIdD1(db: D1Database, id: number): Promise<Customer | null> {
  const row = await db.prepare('SELECT * FROM customers WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? mapCustomerRow(row) : null;
}

export async function createCustomerD1(
  db: D1Database,
  input: { name: string; phone?: string; address?: string },
  actorId: number,
  actorName: string
): Promise<Customer> {
  const cleanName = input.name.trim();
  const cleanPhone = (input.phone || '').trim();
  const cleanAddress = (input.address || '').trim();
  if (!cleanName) throw new Error('Customer name is required.');
  if (cleanPhone) {
    const existingPhone = await db.prepare(`SELECT id FROM customers WHERE phone = ? LIMIT 1`).bind(cleanPhone).first();
    if (existingPhone) throw new Error('A customer with this phone number already exists.');
  }
  const now = new Date().toISOString();
  const code = await generateNextCustomerCodeD1(db);
  const res = await db
    .prepare(`INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(code, cleanName, cleanPhone, cleanAddress, now, now)
    .run();
  const id = Number(res.meta.last_row_id);
  await logAuditD1(db, 'CUSTOMER_CREATED', 'customer', String(id), actorId, actorName, { customerCode: code, name: cleanName });
  return (await getCustomerByIdD1(db, id))!;
}

export async function updateCustomerD1(
  db: D1Database,
  id: number,
  input: { name: string; phone?: string; address?: string },
  actorId: number,
  actorName: string
): Promise<Customer> {
  const existing = await getCustomerByIdD1(db, id);
  if (!existing) throw new Error('Customer not found.');
  const cleanName = input.name.trim();
  const cleanPhone = (input.phone || '').trim();
  const cleanAddress = (input.address || '').trim();
  if (!cleanName) throw new Error('Customer name is required.');
  if (cleanPhone) {
    const dup = await db.prepare(`SELECT id FROM customers WHERE phone = ? AND id != ? LIMIT 1`).bind(cleanPhone, id).first();
    if (dup) throw new Error('Another customer already uses this phone number.');
  }
  await db.batch([
    db.prepare(`UPDATE customers SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?`).bind(cleanName, cleanPhone, cleanAddress, new Date().toISOString(), id),
    buildAuditInsertStmt(db, 'CUSTOMER_UPDATED', 'customer', String(id), actorId, actorName, {
      customerCode: existing.customerCode,
      name: cleanName,
    }),
  ]);
  return (await getCustomerByIdD1(db, id))!;
}

export async function deleteCustomerD1(
  db: D1Database,
  id: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getCustomerByIdD1(db, id);
  if (!existing) throw new Error('Customer not found.');
  await db.batch([
    db.prepare('DELETE FROM customers WHERE id = ?').bind(id),
    buildAuditInsertStmt(db, 'CUSTOMER_DELETED', 'customer', String(id), actorId, actorName, {
      customerCode: existing.customerCode,
      name: existing.name,
    }),
  ]);
}

export async function upsertCustomerForBillD1(
  db: D1Database,
  input: { customerId?: number | null; name: string; phone: string; address: string }
): Promise<number | null> {
  const cleanName = input.name.trim();
  const cleanPhone = input.phone.trim();
  const cleanAddress = input.address.trim();
  if ((!cleanName || cleanName.toLowerCase() === 'walk-in customer') && !cleanPhone) {
    return null;
  }

  const now = new Date().toISOString();
  if (input.customerId && input.customerId > 0) {
    const existing = await getCustomerByIdD1(db, input.customerId);
    if (existing) {
      await db
        .prepare(`UPDATE customers SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?`)
        .bind(cleanName || existing.name, cleanPhone || existing.phone, cleanAddress || existing.address, now, existing.id)
        .run();
      return existing.id;
    }
  }
  if (cleanPhone) {
    const byPhone = await db
      .prepare(`SELECT id, name, address FROM customers WHERE phone = ? LIMIT 1`)
      .bind(cleanPhone)
      .first<{ id: number; name: string; address: string }>();
    if (byPhone) {
      await db
        .prepare(`UPDATE customers SET name = ?, address = ?, updated_at = ? WHERE id = ?`)
        .bind(cleanName || byPhone.name, cleanAddress || byPhone.address, now, byPhone.id)
        .run();
      return Number(byPhone.id);
    }
  }
  const code = await generateNextCustomerCodeD1(db);
  const res = await db
    .prepare(`INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(code, cleanName || 'Customer', cleanPhone, cleanAddress, now, now)
    .run();
  return Number(res.meta.last_row_id);
}
