import type { Request, Response } from 'express';
import { getDashboardSummary, getSettings } from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import { getCachedOrCompute } from '../services/cacheService.ts';

export function getDashboard(_req: Request, res: Response): void {
  const summary = getCachedOrCompute('dashboard:summary', CACHE_TTL_MS.dashboard, getDashboardSummary);
  const settings = getCachedOrCompute('settings:current', CACHE_TTL_MS.settings, getSettings);
  res.json({ summary, settings });
}
