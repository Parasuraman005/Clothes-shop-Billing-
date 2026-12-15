import type { Request, Response } from 'express';
import { getSettings, updateSettings } from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';

export function fetchSettings(_req: Request, res: Response): void {
  res.json({ settings: getSettings() });
}

export function saveSettings(req: AuthenticatedRequest, res: Response): void {
  const body = req.body ?? {};
  if (typeof body.shopName !== 'string' || !body.shopName.trim()) {
    res.status(400).json({ error: 'Shop name is required.' });
    return;
  }
  if (typeof body.shopAddress !== 'string' || !body.shopAddress.trim()) {
    res.status(400).json({ error: 'Shop address is required.' });
    return;
  }
  try {
    const updated = updateSettings(body, req.authUser!.id, req.authUser!.username);
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
}
