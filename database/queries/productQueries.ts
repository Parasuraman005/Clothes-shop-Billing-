import { normalizeGstRate } from '../../shared/settingsDefaults.ts';
import type { Product } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

function mapProductRow(row: Record<string, unknown>): Product {
  const id = Number(row.id);
  const code = String(row.product_code || '').trim() || `PRD-${String(id).padStart(3, '0')}`;
  const offerRaw = row.offer_rate;
  return {
    id,
    productCode: code,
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

export function getNextProductCode(): string {
  const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM products').get() as { max_id: number };
  let seq = maxRow.max_id + 1;
  let code = `PRD-${String(seq).padStart(3, '0')}`;
  while (db.prepare('SELECT id FROM products WHERE product_code = ?').get(code)) {
    seq += 1;
    code = `PRD-${String(seq).padStart(3, '0')}`;
  }
  return code;
}

export function listProducts(search?: string, options?: { category?: string; limit?: number; offset?: number }): Product[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (search && search.trim().length > 0) {
    const q = `%${search.trim()}%`;
    clauses.push(`(
      product_code LIKE ? OR barcode LIKE ? OR name LIKE ? OR category LIKE ?
      OR size LIKE ? OR colour LIKE ? OR brand LIKE ? OR CAST(selling_price AS TEXT) LIKE ?
    )`);
    params.push(q, q, q, q, q, q, q, q);
  }

  if (options?.category && options.category.trim().length > 0 && options.category !== 'All') {
    clauses.push('category = ? COLLATE NOCASE');
    params.push(options.category.trim());
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  if (options?.limit && options.limit > 0) {
    const safeLimit = Math.max(1, Math.min(500, Math.round(options.limit)));
    const safeOffset = Math.max(0, Math.round(options.offset || 0));
    const rows = db
      .prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, safeOffset) as Record<string, unknown>[];
    return rows.map(mapProductRow);
  }

  const rows = db
    .prepare(`SELECT * FROM products ${whereSql} ORDER BY id DESC`)
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function countProducts(search?: string, category?: string): number {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (search && search.trim().length > 0) {
    const q = `%${search.trim()}%`;
    clauses.push(`(
      product_code LIKE ? OR barcode LIKE ? OR name LIKE ? OR category LIKE ?
      OR size LIKE ? OR colour LIKE ? OR brand LIKE ? OR CAST(selling_price AS TEXT) LIKE ?
    )`);
    params.push(q, q, q, q, q, q, q, q);
  }

  if (category && category.trim().length > 0 && category !== 'All') {
    clauses.push('category = ? COLLATE NOCASE');
    params.push(category.trim());
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM products ${whereSql}`).get(...params) as { cnt: number };
  return row.cnt;
}

export function getProductById(id: number): Product | null {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapProductRow(row) : null;
}

export function createProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'productCode'> & { productCode?: string },
  actorId: number,
  actorName: string
): Product {
  return db.transaction(() => {
    const purchasePrice = Number(input.purchasePrice);
    const sellingPrice = Number(input.sellingPrice);
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      throw new Error('Purchase price must be a non-negative number.');
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      throw new Error('Selling price must be a non-negative number.');
    }

    const now = new Date().toISOString();
    const requestedCode = (input.productCode || '').trim();
    let productCode = requestedCode || getNextProductCode();
    if (db.prepare('SELECT id FROM products WHERE product_code = ?').get(productCode)) {
      productCode = getNextProductCode();
    }

    const offerRate =
      input.offerRate !== null && input.offerRate !== undefined && Number(input.offerRate) > 0
        ? Number(input.offerRate)
        : null;

    const result = db.prepare(`
      INSERT INTO products (
        product_code, barcode, name, category, size, colour, brand,
        purchase_price, selling_price, offer_rate, gst_rate, gst_inclusive,
        available_qty, min_stock_level, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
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
    );

    // Ensure category exists in categories table atomically
    db.prepare(`INSERT OR IGNORE INTO categories (name, description, created_at) VALUES (?, '', ?)`).run(
      input.category.trim(),
      now
    );

    const id = Number(result.lastInsertRowid);
    logAudit('PRODUCT_CREATED', 'product', String(id), actorId, actorName, {
      productCode,
      barcode: input.barcode.trim(),
      name: input.name.trim(),
    });
    return getProductById(id)!;
  })();
}

export function updateProduct(
  id: number,
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'productCode'> & { productCode?: string },
  actorId: number,
  actorName: string
): Product {
  return db.transaction(() => {
    const existing = getProductById(id);
    if (!existing) throw new Error('Product not found.');

    const purchasePrice = Number(input.purchasePrice);
    const sellingPrice = Number(input.sellingPrice);
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      throw new Error('Purchase price must be a non-negative number.');
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      throw new Error('Selling price must be a non-negative number.');
    }

    const now = new Date().toISOString();
    const offerRate =
      input.offerRate !== null && input.offerRate !== undefined && Number(input.offerRate) > 0
        ? Number(input.offerRate)
        : null;

    db.prepare(`
      UPDATE products SET
        barcode = ?, name = ?, category = ?, size = ?, colour = ?, brand = ?,
        purchase_price = ?, selling_price = ?, offer_rate = ?, gst_rate = ?, gst_inclusive = ?,
        available_qty = ?, min_stock_level = ?, updated_at = ?
      WHERE id = ?
    `).run(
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
    );

    db.prepare(`INSERT OR IGNORE INTO categories (name, description, created_at) VALUES (?, '', ?)`).run(
      input.category.trim(),
      now
    );

    logAudit('PRODUCT_UPDATED', 'product', String(id), actorId, actorName, {
      barcode: input.barcode.trim(),
      name: input.name.trim(),
      availableQty: input.availableQty,
    });

    return getProductById(id)!;
  })();
}

export function deleteProduct(id: number, actorId: number, actorName: string): void {
  db.transaction(() => {
    const existing = getProductById(id);
    if (!existing) throw new Error('Product not found.');
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logAudit('PRODUCT_DELETED', 'product', String(id), actorId, actorName, {
      barcode: existing.barcode,
      name: existing.name,
    });
  })();
}
