import type { Request, Response } from 'express';
import type { InvoicePaymentStatus } from '../../shared/types.ts';
import {
  countInvoices,
  createInvoiceTransaction,
  deleteInvoice,
  getInvoiceById,
  listInvoices,
  payInvoiceTransaction,
  updateInvoiceDetails,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { verifyPassword } from '../services/authService.ts';
import { invalidateAnalyticsCaches } from '../services/cacheService.ts';
import { isValidISODate, parsePaginationQuery, parsePositiveIntId } from '../utils/httpError.ts';

const VALID_STATUSES: InvoicePaymentStatus[] = ['paid', 'pending', 'partial'];

export function getInvoices(req: Request, res: Response): void {
  const date = typeof req.query.date === 'string' && req.query.date.trim() ? req.query.date.trim() : undefined;
  if (date && !isValidISODate(date)) {
    res.status(400).json({ error: 'Date filter must use YYYY-MM-DD format.' });
    return;
  }
  const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const status = VALID_STATUSES.includes(statusRaw as InvoicePaymentStatus)
    ? (statusRaw as InvoicePaymentStatus)
    : undefined;

  const { paginated, page, limit, offset } = parsePaginationQuery(req);
  const invoices = listInvoices({ date, status, limit, offset });
  if (paginated && limit !== undefined) {
    const total = countInvoices({ date, status });
    res.json({
      invoices,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
    return;
  }

  res.json({ invoices });
}

export function getInvoice(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'invoice');
  const invoice = getInvoiceById(id);
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  res.json({ invoice });
}

export function createInvoice(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (!b.invoiceNumber || !b.invoiceDate || !b.supplierName) {
    res.status(400).json({ error: 'Invoice number, invoice date, and supplier name are required.' });
    return;
  }
  if (!isValidISODate(String(b.invoiceDate).trim())) {
    res.status(400).json({ error: 'Invoice date must use YYYY-MM-DD format.' });
    return;
  }
  if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
    res.status(400).json({ error: 'Sales representative password is required to authorize this invoice.' });
    return;
  }

  const headerIdempotency = req.headers['x-idempotency-key'];
  const idempotencyKey =
    typeof headerIdempotency === 'string' && headerIdempotency.trim()
      ? headerIdempotency.trim()
      : typeof b.idempotencyKey === 'string' && b.idempotencyKey.trim()
        ? b.idempotencyKey.trim()
        : null;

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
        idempotencyKey,
        items: Array.isArray(b.items) ? b.items : [],
      },
      req.authUser!.username,
      verifyPassword
    );
    invalidateAnalyticsCaches();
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

export function editInvoice(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'invoice');
  const b = req.body ?? {};
  if (typeof b.supplierName !== 'string' || !b.supplierName.trim()) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  if (b.invoiceDate && !isValidISODate(String(b.invoiceDate).trim())) {
    res.status(400).json({ error: 'Invoice date must use YYYY-MM-DD format.' });
    return;
  }
  try {
    const invoice = updateInvoiceDetails(
      id,
      {
        supplierName: b.supplierName,
        supplierPhone: typeof b.supplierPhone === 'string' ? b.supplierPhone : '',
        invoiceDate: typeof b.invoiceDate === 'string' ? b.invoiceDate : undefined,
        notes: typeof b.notes === 'string' ? b.notes : '',
      },
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateAnalyticsCaches();
    res.json({ invoice });
  } catch (err) {
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Failed to update invoice.' });
  }
}

export function payInvoice(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'invoice');
  const amount = Number(req.body?.amount);
  try {
    const invoice = payInvoiceTransaction(id, amount, req.authUser!.id, req.authUser!.username);
    invalidateAnalyticsCaches();
    res.json({ invoice });
  } catch (err) {
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Failed to record payment.' });
  }
}

export function removeInvoice(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'invoice');
  try {
    deleteInvoice(id, req.authUser!.id, req.authUser!.username);
    invalidateAnalyticsCaches();
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Invoice not found.' });
  }
}
