import type { Request, Response } from 'express';
import { listAuditLogs } from '../../database/index.ts';
import { parsePaginationQuery } from '../utils/httpError.ts';

export function getAuditLogs(req: Request, res: Response): void {
  const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
  const action = typeof req.query.action === 'string' ? req.query.action : undefined;
  const { page, limit, offset } = parsePaginationQuery(req);
  const safeLimit = limit ?? 50;
  const safeOffset = offset ?? 0;

  const result = listAuditLogs({
    entityType,
    action,
    limit: safeLimit,
    offset: safeOffset,
  });

  res.json({
    logs: result.logs,
    pagination: {
      page,
      limit: safeLimit,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / safeLimit)),
    },
  });
}
