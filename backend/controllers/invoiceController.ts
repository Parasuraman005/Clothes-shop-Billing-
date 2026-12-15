import type { Request, Response } from 'express';
import {
  createInvoiceTransaction,
  deleteInvoice,
  listInvoices,
  payInvoiceTransaction,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { verifyPassword } from '../services/authService.ts';

export function getInvoices(_req: Request, res: Response): void {
  res.json({ invoices: listInvoices() });
}

export function createInvoice(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (!b.invoiceNumber || !b.invoiceDate || !b.supplierName) {
    res.status(400).json({ error: 'Invoice number, invoice date, and supplier name are required.' });
    return;
  }
  if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
    res.status(400).json({ error: 'Sales representative password is required to authorize this invoice.' });
    return;
  }
  try {
    const invoice = createInvoiceTransaction(
      {
        invoiceDate: String(b.invoiceDate),
        invoiceNumber: String(b.invoiceNumber),
        supplierName: String(b.supplierName),
        supplierPhone: String(b.supplierPhone || ''),
        enteredTotalValue:
          b.enteredTotalValue !== undefined && b.enteredTotalValue !== null
            ? Number(b.enteredTotalValue)
            : undefined,
        paymentStatus: ['paid', 'pending', 'partial'].includes(b.paymentStatus) ? b.paymentStatus : 'pending',
        paidAmount: Number(b.paidAmount) || 0,
        notes: String(b.notes || ''),
        updateStock: b.updateStock !== false,
        salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
        salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
        salesRepPassword: b.salesRepPassword,
        items: Array.isArray(b.items) ? b.items : [],
      },
      req.authUser!.username,
      verifyPassword
    );
    res.status(201).json({ invoice });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'An invoice with this invoice number already exists.'
        : err instanceof Error
          ? err.message
          : 'Failed to create invoice.';
    res.status(400).json({ error: msg });
  }
}

export function payInvoice(req: AuthenticatedRequest, res: Response): void {
  const id = Number(req.params.id);
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }
  try {
    const invoice = payInvoiceTransaction(id, amount, req.authUser!.id, req.authUser!.username);
    res.json({ invoice });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record payment.' });
  }
}

export function removeInvoice(req: AuthenticatedRequest, res: Response): void {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }
  try {
    deleteInvoice(id, req.authUser!.id, req.authUser!.username);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Invoice not found.' });
  }
}
