import type { Request, Response } from 'express';
import type { PaymentMode } from '../../shared/types.ts';
import {
  deleteBillTransaction,
  getBillById,
  listBills,
  processBillTransaction,
  updateBillDetails,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { verifyPassword } from '../services/authService.ts';

const VALID_PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card'];

export function getBills(req: Request, res: Response): void {
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  res.json({ bills: listBills({ date, search }) });
}

export function getBill(req: Request, res: Response): void {
  const id = Number(req.params.id);
  const bill = getBillById(id);
  if (!bill) {
    res.status(404).json({ error: 'Bill not found.' });
    return;
  }
  res.json({ bill });
}

export function createBill(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (!VALID_PAYMENT_MODES.includes(b.paymentMode)) {
    res.status(400).json({ error: 'Select a valid payment mode (Cash, UPI, or Card).' });
    return;
  }
  if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
    res.status(400).json({ error: 'Sales representative password is required.' });
    return;
  }

  const discountAmount = Number(b.discountAmount) || 0;
  if (discountAmount > 0 && req.authUser!.role !== 'admin' && !req.authUser!.permissions.applyDiscounts) {
    res.status(403).json({ error: 'You do not have permission to apply bill discounts.' });
    return;
  }

  try {
    const bill = processBillTransaction(
      {
        customerId: b.customerId !== undefined && b.customerId !== null ? Number(b.customerId) : null,
        customerName: String(b.customerName || 'Walk-in Customer'),
        customerPhone: String(b.customerPhone || ''),
        customerAddress: String(b.customerAddress || ''),
        paymentMode: b.paymentMode as PaymentMode,
        discountAmount,
        salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
        salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
        salesRepPassword: b.salesRepPassword,
        items: Array.isArray(b.items) ? b.items : [],
        actorUsername: req.authUser!.username,
      },
      verifyPassword
    );
    res.status(201).json({ bill });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to process transaction.' });
  }
}

export function editBill(req: AuthenticatedRequest, res: Response): void {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid bill ID.' });
    return;
  }
  if (!VALID_PAYMENT_MODES.includes(b.paymentMode)) {
    res.status(400).json({ error: 'Select a valid payment mode (Cash, UPI, or Card).' });
    return;
  }
  try {
    const bill = updateBillDetails(
      id,
      {
        customerName: String(b.customerName || 'Walk-in Customer'),
        customerPhone: String(b.customerPhone || ''),
        customerAddress: String(b.customerAddress || ''),
        paymentMode: b.paymentMode as PaymentMode,
      },
      req.authUser!.id,
      req.authUser!.username
    );
    res.json({ bill });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to update bill.' });
  }
}

export function removeBill(req: AuthenticatedRequest, res: Response): void {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid bill ID.' });
    return;
  }
  try {
    deleteBillTransaction(id, req.authUser!.id, req.authUser!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to delete bill.' });
  }
}
