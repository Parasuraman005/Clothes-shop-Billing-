import type { Request, Response } from 'express';
import { getDashboardSummary, getSettings } from '../../database/index.ts';

export function getDashboard(_req: Request, res: Response): void {
  res.json({
    summary: getDashboardSummary(),
    settings: getSettings(),
  });
}
