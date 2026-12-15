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

function getCategoryById(id: number): ProductCategory | null {
  const row = db
    .prepare('SELECT * FROM categories WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapCategoryRow(row) : null;
}

export function createCategory(
  input: { name: string; description: string },
  actorId: number,
  actorName: string
): ProductCategory {
  return db.transaction(() => {
    const cleanName = input.name.trim();
    const cleanDesc = (input.description || '').trim();
    if (!cleanName) {
      throw new Error('Category name is required.');
    }
    const now = new Date().toISOString();

    const res = db
      .prepare(`INSERT INTO categories (name, description, created_at) VALUES (?, ?, ?)`)
      .run(cleanName, cleanDesc, now);

    const id = Number(res.lastInsertRowid);
    logAudit('CATEGORY_CREATED', 'category', String(id), actorId, actorName, { name: cleanName });

    return getCategoryById(id)!;
  })();
}

export function updateCategory(
  id: number,
  input: { name: string; description: string },
  actorId: number,
  actorName: string
): ProductCategory {
  return db.transaction(() => {
    const existing = getCategoryById(id);
    if (!existing) throw new Error('Category not found.');

    const cleanName = input.name.trim();
    const cleanDesc = (input.description || '').trim();
    if (!cleanName) {
      throw new Error('Category name is required.');
    }

    db.prepare(`UPDATE categories SET name = ?, description = ? WHERE id = ?`).run(
      cleanName,
      cleanDesc,
      id
    );

    if (existing.name !== cleanName) {
      db.prepare(`UPDATE products SET category = ? WHERE category = ? COLLATE NOCASE`).run(
        cleanName,
        existing.name
      );
    }

    logAudit('CATEGORY_UPDATED', 'category', String(id), actorId, actorName, {
      previousName: existing.name,
      name: cleanName,
    });

    return getCategoryById(id)!;
  })();
}

export function deleteCategory(id: number, actorId: number, actorName: string): void {
  db.transaction(() => {
    const existing = getCategoryById(id);
    if (!existing) throw new Error('Category not found.');

    const linkedProducts = db
      .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE category = ? COLLATE NOCASE`)
      .get(existing.name) as { cnt: number };

    if (linkedProducts.cnt > 0) {
      throw new Error(
        `Cannot delete category "${existing.name}" because ${linkedProducts.cnt} product(s) still belong to it.`
      );
    }

    db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
    logAudit('CATEGORY_DELETED', 'category', String(id), actorId, actorName, {
      name: existing.name,
    });
  })();
}
