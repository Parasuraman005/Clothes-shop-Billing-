import type { Request, Response } from 'express';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { getCachedOrCompute, invalidateAnalyticsCaches, invalidateCacheKeys } from '../services/cacheService.ts';
import { parsePositiveIntId } from '../utils/httpError.ts';

export function getCategories(_req: Request, res: Response): void {
  const categories = getCachedOrCompute('categories:all', CACHE_TTL_MS.categories, listCategories);
  res.json({ categories });
}

export function addCategory(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (typeof b.name !== 'string' || !b.name.trim()) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  try {
    const category = createCategory(
      {
        name: b.name,
        description: typeof b.description === 'string' ? b.description : '',
      },
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['categories:all']);
    res.status(201).json({ category });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'A category with this name already exists.'
        : err instanceof Error
          ? err.message
          : 'Failed to create category.';
    res.status(400).json({ error: msg });
  }
}

export function editCategory(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'category');
  const b = req.body ?? {};
  if (typeof b.name !== 'string' || !b.name.trim()) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  try {
    const category = updateCategory(
      id,
      {
        name: b.name,
        description: typeof b.description === 'string' ? b.description : '',
      },
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['categories:all']);
    invalidateAnalyticsCaches();
    res.json({ category });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Another category with this name already exists.'
        : err instanceof Error
          ? err.message
          : 'Failed to update category.';
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
}

export function removeCategory(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'category');
  try {
    deleteCategory(id, req.authUser!.id, req.authUser!.username);
    invalidateCacheKeys(['categories:all']);
    res.json({ ok: true });
  } catch (err) {
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Failed to delete category.' });
  }
}
