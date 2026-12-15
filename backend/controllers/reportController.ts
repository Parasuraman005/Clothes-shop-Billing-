import type { Request, Response } from 'express';
import { getLocalTodayISO, shiftLocalDaysISO } from '../../shared/dateUtils.ts';
import { getReportsData } from '../../database/index.ts';

export function getReports(req: Request, res: Response): void {
  const today = getLocalTodayISO();
  const thirtyDaysAgo = shiftLocalDaysISO(-29, today);
  const dateFrom = typeof req.query.dateFrom === 'string' && req.query.dateFrom ? req.query.dateFrom : thirtyDaysAgo;
  const dateTo = typeof req.query.dateTo === 'string' && req.query.dateTo ? req.query.dateTo : today;
  res.json({ report: getReportsData(dateFrom, dateTo) });
}
