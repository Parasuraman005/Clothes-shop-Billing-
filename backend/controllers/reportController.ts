import type { Request, Response } from 'express';
import { getLocalTodayISO, shiftLocalDaysISO } from '../../shared/dateUtils.ts';
import { getReportsData } from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import { getCachedOrCompute } from '../services/cacheService.ts';
import { isValidISODate } from '../utils/httpError.ts';

export function getReports(req: Request, res: Response): void {
  const today = getLocalTodayISO();
  const thirtyDaysAgo = shiftLocalDaysISO(-29, today);
  const rawFrom = typeof req.query.dateFrom === 'string' && req.query.dateFrom ? req.query.dateFrom.trim() : thirtyDaysAgo;
  const rawTo = typeof req.query.dateTo === 'string' && req.query.dateTo ? req.query.dateTo.trim() : today;

  if (!isValidISODate(rawFrom) || !isValidISODate(rawTo)) {
    res.status(400).json({ error: 'dateFrom and dateTo must be valid YYYY-MM-DD dates.' });
    return;
  }

  const dateFrom = rawFrom <= rawTo ? rawFrom : rawTo;
  const dateTo = rawFrom <= rawTo ? rawTo : rawFrom;

  const report = getCachedOrCompute(
    `reports:${dateFrom}:${dateTo}`,
    CACHE_TTL_MS.reports,
    () => getReportsData(dateFrom, dateTo)
  );
  res.json({ report });
}
