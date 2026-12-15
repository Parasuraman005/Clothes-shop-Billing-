import type { Request, Response } from 'express';
import {
  createSalesRepresentative,
  deleteSalesRepresentative,
  getSalesRepresentativeById,
  listAuthorizedSalesReps,
  listSalesRepresentatives,
  updateSalesRepresentative,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { hashPassword } from '../services/authService.ts';
import { parsePositiveIntId } from '../utils/httpError.ts';

export function getAuthorizedSalesReps(_req: Request, res: Response): void {
  res.json({ salesReps: listAuthorizedSalesReps() });
}

export function getManagedSalesReps(_req: Request, res: Response): void {
  res.json({ salesReps: listSalesRepresentatives() });
}

export function getSalesRep(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'sales representative');
  const salesRep = getSalesRepresentativeById(id);
  if (!salesRep) {
    res.status(404).json({ error: 'Sales representative not found.' });
    return;
  }
  res.json({ salesRep });
}

export function addSalesRep(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (
    typeof b.fullName !== 'string' ||
    !b.fullName.trim() ||
    typeof b.repName !== 'string' ||
    !b.repName.trim() ||
    typeof b.password !== 'string' ||
    b.password.length < 4
  ) {
    res.status(400).json({
      error: 'Full name, sales representative name, and password (min 4 characters) are required.',
    });
    return;
  }
  try {
    const rep = createSalesRepresentative(
      {
        fullName: b.fullName,
        repName: b.repName,
        passwordHash: hashPassword(b.password),
        isActive: b.isActive !== false,
      },
      req.authUser!.id,
      req.authUser!.username
    );
    res.status(201).json({ salesRep: rep });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Sales representative name is already in use.'
        : err instanceof Error
          ? err.message
          : 'Failed to create sales representative.';
    res.status(400).json({ error: msg });
  }
}

export function editSalesRep(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'sales representative');
  const b = req.body ?? {};
  if (typeof b.fullName !== 'string' || !b.fullName.trim() || typeof b.repName !== 'string' || !b.repName.trim()) {
    res.status(400).json({ error: 'Full name and sales representative name are required.' });
    return;
  }
  if (typeof b.password === 'string' && b.password.length > 0 && b.password.length < 4) {
    res.status(400).json({ error: 'New sales representative password must be at least 4 characters.' });
    return;
  }
  try {
    const rep = updateSalesRepresentative(
      id,
      {
        fullName: b.fullName,
        repName: b.repName,
        passwordHash: typeof b.password === 'string' && b.password.trim().length > 0 ? hashPassword(b.password) : undefined,
        isActive: b.isActive !== undefined ? Boolean(b.isActive) : undefined,
      },
      req.authUser!.id,
      req.authUser!.username
    );
    res.json({ salesRep: rep });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Sales representative name is already in use.'
        : err instanceof Error
          ? err.message
          : 'Failed to update sales representative.';
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
}

export function removeSalesRep(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'sales representative');
  try {
    deleteSalesRepresentative(id, req.authUser!.id, req.authUser!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Sales representative not found.' });
  }
}
