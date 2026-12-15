import type { Request, Response } from 'express';
import { searchCustomers } from '../../database/index.ts';

export function getCustomers(req: Request, res: Response): void {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  res.json({ customers: searchCustomers(search, 10) });
}
