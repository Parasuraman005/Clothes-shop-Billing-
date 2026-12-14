import type { Product } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: Number(row.id),
    barcode: String(row.barcode),
    name: String(row.name),
    category: String(row.category),
    size: String(row.size),
    colour: String(row.colour),
    brand: String(row.brand || ''),
    purchasePrice: Number(row.purchase_price),
    sellingPrice: Number(row.selling_price),
    availableQty: Number(row.available_qty),
    minStockLevel: Number(row.min_stock_level),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listProducts(search?: string): Product[] {
  if (search && search.trim().length > 0) {
    const q = `%${search.trim()}%`;
    const rows = db
      .prepare(`
        SELECT * FROM products
        WHERE barcode LIKE ? OR name LIKE ? OR category LIKE ? OR size LIKE ? OR colour LIKE ? OR brand LIKE ?
          OR CAST(selling_price AS TEXT) LIKE ?
        ORDER BY id DESC
      `)
      .all(q, q, q, q, q, q, q) as Record<string, unknown>[];
    return rows.map(mapProductRow);
  }
  const rows = db.prepare('SELECT * FROM products ORDER BY id DESC').all() as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function getProductById(id: number): Product | null {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapProductRow(row) : null;
}

export function createProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  actorId: number,
  actorName: string
): Product {
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO products (
      barcode, name, category, size, colour, brand, purchase_price, selling_price, available_qty, min_stock_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.barcode.trim(),
    input.name.trim(),
    input.category.trim(),
    input.size.trim(),
    input.colour.trim(),
    input.brand.trim(),
    Number(input.purchasePrice),
    Number(input.sellingPrice),
    Math.max(0, Math.round(Number(input.availableQty))),
    Math.max(0, Math.round(Number(input.minStockLevel) || 5)),
    now,
    now
  );

  const id = Number(result.lastInsertRowid);
  logAudit('PRODUCT_CREATED', 'product', String(id), actorId, actorName, {
    barcode: input.barcode.trim(),
    name: input.name.trim(),
  });
  return getProductById(id)!;
}

export function updateProduct(
  id: number,
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  actorId: number,
  actorName: string
): Product {
  const existing = getProductById(id);
  if (!existing) throw new Error('Product not found.');

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE products SET
      barcode = ?, name = ?, category = ?, size = ?, colour = ?, brand = ?,
      purchase_price = ?, selling_price = ?, available_qty = ?, min_stock_level = ?, updated_at = ?
    WHERE id = ?
  `).run(
    input.barcode.trim(),
    input.name.trim(),
    input.category.trim(),
    input.size.trim(),
    input.colour.trim(),
    input.brand.trim(),
    Number(input.purchasePrice),
    Number(input.sellingPrice),
    Math.max(0, Math.round(Number(input.availableQty))),
    Math.max(0, Math.round(Number(input.minStockLevel) || 5)),
    now,
    id
  );

  logAudit('PRODUCT_UPDATED', 'product', String(id), actorId, actorName, {
    barcode: input.barcode.trim(),
    name: input.name.trim(),
    availableQty: input.availableQty,
  });

  return getProductById(id)!;
}

export function deleteProduct(id: number, actorId: number, actorName: string): void {
  const existing = getProductById(id);
  if (!existing) throw new Error('Product not found.');
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  logAudit('PRODUCT_DELETED', 'product', String(id), actorId, actorName, {
    barcode: existing.barcode,
    name: existing.name,
  });
}
