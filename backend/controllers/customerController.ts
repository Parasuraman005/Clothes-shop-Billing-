import type { Request, Response } from 'express';
import {
  createCustomer,
  deleteCustomer,
  getCustomerById,
  listCustomersPaginated,
  searchCustomers,
  updateCustomer,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { parsePaginationQuery, parsePositiveIntId } from '../utils/httpError.ts';

export function getCustomers(req: Request, res: Response): void {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const { paginated, page, limit, offset } = parsePaginationQuery(req);

  if (paginated && limit !== undefined && offset !== undefined) {
    const result = listCustomersPaginated({ search, limit, offset });
    res.json({
      customers: result.customers,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / limit)),
      },
    });
    return;
  }

  res.json({ customers: searchCustomers(search, 10) });
}

export function getCustomer(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'customer');
  const customer = getCustomerById(id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  res.json({ customer });
}

export function addCustomer(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (typeof b.name !== 'string' || !b.name.trim()) {
    res.status(400).json({ error: 'Customer name is required.' });
    return;
  }
  try {
    const customer = createCustomer(
      {
        name: b.name,
        phone: typeof b.phone === 'string' ? b.phone : '',
        address: typeof b.address === 'string' ? b.address : '',
      },
      req.authUser!.id,
      req.authUser!.username
    );
    res.status(201).json({ customer });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create customer.' });
  }
}

export function editCustomer(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'customer');
  const b = req.body ?? {};
  if (typeof b.name !== 'string' || !b.name.trim()) {
    res.status(400).json({ error: 'Customer name is required.' });
    return;
  }
  try {
    const customer = updateCustomer(
      id,
      {
        name: b.name,
        phone: typeof b.phone === 'string' ? b.phone : '',
        address: typeof b.address === 'string' ? b.address : '',
      },
      req.authUser!.id,
      req.authUser!.username
    );
    res.json({ customer });
  } catch (err) {
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Failed to update customer.' });
  }
}

export function removeCustomer(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'customer');
  try {
    deleteCustomer(id, req.authUser!.id, req.authUser!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Customer not found.' });
  }
}
