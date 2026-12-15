import type { Request, Response } from 'express';
import { createCategory, listCategories } from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';

export function getCategories(_req: Request, res: Response): void {
  res.json({ categories: listCategories() });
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
