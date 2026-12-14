import type { Request, Response } from 'express';
import { getReportsData } from '../../database/index.ts';

export function getReports(req: Request, res: Response): void {
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dateFrom = typeof req.query.dateFrom === 'string' && req.query.dateFrom ? req.query.dateFrom : thirtyDaysAgo;
  const dateTo = typeof req.query.dateTo === 'string' && req.query.dateTo ? req.query.dateTo : today;
  res.json({ report: getReportsData(dateFrom, dateTo) });
}
