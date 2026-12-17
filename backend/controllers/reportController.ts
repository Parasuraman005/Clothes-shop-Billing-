import type { Request, Response } from 'express';
import { getLocalTodayISO, shiftLocalDaysISO } from '../../shared/dateUtils.ts';
import { getReportsData, listDailyAccounts, upsertDailyAccount } from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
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

export function getDailyAccounts(req: Request, res: Response): void {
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
  const accounts = listDailyAccounts(dateFrom, dateTo);
  res.json({ accounts });
}

export function saveDailyAccount(req: AuthenticatedRequest, res: Response): void {
  const date = typeof req.params.date === 'string' ? req.params.date.trim() : '';
  if (!isValidISODate(date)) {
    res.status(400).json({ error: 'Date must use YYYY-MM-DD format.' });
    return;
  }

  const b = req.body ?? {};
  const openingBalance = Number(b.openingBalance ?? 0);
  const expenses = Number(b.expenses ?? 0);
  if (!Number.isFinite(openingBalance) || openingBalance < 0) {
    res.status(400).json({ error: 'Opening balance must be a non-negative number.' });
    return;
  }
  if (!Number.isFinite(expenses) || expenses < 0) {
    res.status(400).json({ error: 'Expenses must be a non-negative number.' });
    return;
  }

  const rawDenoms = b.denoms && typeof b.denoms === 'object' ? (b.denoms as Record<number, string>) : {};
  const account = upsertDailyAccount({
    date,
    openingBalance,
    expenses,
    denoms: rawDenoms,
    updatedBy: req.authUser?.username || 'system',
  });
  res.json({ account });
}
