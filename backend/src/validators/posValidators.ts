import type { InvoicePaymentStatus, PaymentMode, ReturnType, UserRole } from '../../../shared/types.ts';
import { HttpError, isValidISODate } from '../utils/http.ts';

export const VALID_PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card'];
export const VALID_RETURN_TYPES: ReturnType[] = ['product_return', 'cash_refund'];
export const VALID_INVOICE_STATUSES: InvoicePaymentStatus[] = ['paid', 'pending', 'partial'];
export const VALID_USER_ROLES: UserRole[] = ['admin', 'manager', 'sales_rep'];

export function assertNonEmptyString(val: unknown, label: string, minLen = 1): string {
  if (typeof val !== 'string' || val.trim().length < minLen) {
    throw new HttpError(400, minLen > 1 ? `${label} must be at least ${minLen} characters.` : `${label} is required.`);
  }
  return val.trim();
}

export function assertValidDate(val: unknown, label = 'Date'): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!isValidISODate(s)) {
    throw new HttpError(400, `${label} must use YYYY-MM-DD format.`);
  }
  return s;
}

export function assertPaymentMode(val: unknown): PaymentMode {
  if (!VALID_PAYMENT_MODES.includes(val as PaymentMode)) {
    throw new HttpError(400, 'Select a valid payment mode (Cash, UPI, or Card).');
  }
  return val as PaymentMode;
}

export function assertNonNegativeNumber(val: unknown, label: string): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new HttpError(400, `${label} must be a non-negative number.`);
  }
  return num;
}

export function parseOptionalOfferRate(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new HttpError(400, 'Offer rate must be a valid non-negative number.');
  }
  return num;
}
