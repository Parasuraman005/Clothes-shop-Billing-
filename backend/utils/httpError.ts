import type { Request } from 'express';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function parsePositiveIntId(raw: unknown, entityLabel = 'record'): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, `Invalid ${entityLabel} ID.`);
  }
  return id;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parsePaginationQuery(req: Request): {
  paginated: boolean;
  page: number;
  limit?: number;
  offset?: number;
} {
  const hasPage = req.query.page !== undefined;
  const hasLimit = req.query.limit !== undefined;
  if (!hasPage && !hasLimit) {
    return { paginated: false, page: 1 };
  }
  const page = Math.max(1, Math.round(Number(req.query.page) || 1));
  const limit = Math.max(1, Math.min(200, Math.round(Number(req.query.limit) || 50)));
  const offset = (page - 1) * limit;
  return { paginated: true, page, limit, offset };
}
