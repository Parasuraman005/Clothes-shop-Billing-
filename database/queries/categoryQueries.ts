import type { ProductCategory } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

function mapCategoryRow(row: Record<string, unknown>): ProductCategory {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    createdAt: String(row.created_at),
  };
}

export function listCategories(): ProductCategory[] {
  const rows = db
    .prepare('SELECT * FROM categories ORDER BY name ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapCategoryRow);
}

export function createCategory(
  input: { name: string; description: string },
  actorId: number,
  actorName: string
): ProductCategory {
  const cleanName = input.name.trim();
  const cleanDesc = (input.description || '').trim();
  const now = new Date().toISOString();

  const res = db
    .prepare(`INSERT INTO categories (name, description, created_at) VALUES (?, ?, ?)`)
    .run(cleanName, cleanDesc, now);

  const id = Number(res.lastInsertRowid);
  logAudit('CATEGORY_CREATED', 'category', String(id), actorId, actorName, { name: cleanName });

  const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as Record<string, unknown>;
  return mapCategoryRow(row);
}
