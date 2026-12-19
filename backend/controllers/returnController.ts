import type { Request, Response } from 'express';
import type { PaymentMode, ReturnType } from '../../shared/types.ts';
import {
  getReturnById,
  listReturns,
  processReturnTransaction,
  searchReturnEligibleItems,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { verifyPassword } from '../services/authService.ts';
import { invalidateAnalyticsCaches } from '../services/cacheService.ts';
import { isValidISODate, parsePaginationQuery, parsePositiveIntId } from '../utils/httpError.ts';

const VALID_PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card'];
const VALID_RETURN_TYPES: ReturnType[] = ['product_return', 'cash_refund'];

export function searchEligibleItems(req: Request, res: Response): void {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const items = searchReturnEligibleItems(search);
  res.json({ items });
}

export function getReturns(req: Request, res: Response): void {
  const date =
    typeof req.query.date === 'string' && req.query.date.trim() ? req.query.date.trim() : undefined;
  if (date && !isValidISODate(date)) {
    res.status(400).json({ error: 'Date filter must use YYYY-MM-DD format.' });
    return;
  }
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const { limit, offset } = parsePaginationQuery(req);
  const returns = listReturns({ date, search, limit, offset });
  res.json({ returns });
}

export function getReturn(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'return');
  const returnBill = getReturnById(id);
  if (!returnBill) {
    res.status(404).json({ error: 'Return bill not found.' });
    return;
  }
  res.json({ returnBill });
}

export function createReturn(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  const returnType: ReturnType = VALID_RETURN_TYPES.includes(b.returnType)
    ? (b.returnType as ReturnType)
    : 'product_return';

  const refundMode: PaymentMode =
    returnType === 'cash_refund'
      ? 'Cash'
      : VALID_PAYMENT_MODES.includes(b.refundMode)
        ? (b.refundMode as PaymentMode)
        : 'Cash';

  if (returnType === 'product_return' && b.refundMode && !VALID_PAYMENT_MODES.includes(b.refundMode)) {
    res.status(400).json({ error: 'Select a valid refund mode (Cash, UPI, or Card).' });
    return;
  }

  if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
    res.status(400).json({ error: 'Sales representative password is required to authorize the return.' });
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
    const returnBill = processReturnTransaction(
      {
        returnType,
        adjustOriginalBill: returnType === 'product_return' ? b.adjustOriginalBill !== false : false,
        refundMode,
        reason: typeof b.reason === 'string' ? b.reason : '',
        manualRefundAmount:
          b.manualRefundAmount !== undefined && b.manualRefundAmount !== null
            ? Number(b.manualRefundAmount)
            : undefined,
        originalBillNumber: typeof b.originalBillNumber === 'string' ? b.originalBillNumber : '',
        customerName: typeof b.customerName === 'string' ? b.customerName : '',
        customerPhone: typeof b.customerPhone === 'string' ? b.customerPhone : '',
        customerAddress: typeof b.customerAddress === 'string' ? b.customerAddress : '',
        salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
        salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
        salesRepPassword: b.salesRepPassword,
        items: Array.isArray(b.items) ? b.items : [],
        actorUsername: req.authUser!.username,
        idempotencyKey,
      },
      verifyPassword
    );
    invalidateAnalyticsCaches();
    res.status(201).json({ returnBill });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to process return transaction.' });
  }
}
