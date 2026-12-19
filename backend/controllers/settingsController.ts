import type { Request, Response } from 'express';
import { getSettings, updateSettings } from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { getCachedOrCompute, invalidateAnalyticsCaches, invalidateCacheKeys } from '../services/cacheService.ts';

export function fetchSettings(_req: Request, res: Response): void {
  const settings = getCachedOrCompute('settings:current', CACHE_TTL_MS.settings, getSettings);
  res.json({ settings });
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
    invalidateCacheKeys(['settings:current']);
    invalidateAnalyticsCaches();
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
}
