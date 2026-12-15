import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import { getGstPercent, normalizeGstRate } from '../../shared/settingsDefaults.ts';
import type { GstRateOption, InvoiceItem, InvoicePaymentStatus, SupplierInvoice } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';
import { verifySalesRepresentativeInDb, type PasswordVerifier } from './salesRepQueries.ts';

function mapInvoiceItemRow(r: Record<string, unknown>): InvoiceItem {
  return {
    id: Number(r.id),
    productId: r.product_id !== null && r.product_id !== undefined ? Number(r.product_id) : null,
    barcode: String(r.barcode),
    productName: String(r.product_name),
    quantity: Number(r.quantity),
    unitCost: Number(r.unit_cost),
    sellingRate: Number(r.selling_rate || 0),
    gstRate: normalizeGstRate(r.gst_rate, '0'),
    lineTotal: Number(r.line_total),
  };
}

function getInvoiceItems(invoiceId: number): InvoiceItem[] {
  const rows = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
    .all(invoiceId) as Record<string, unknown>[];
  return rows.map(mapInvoiceItemRow);
}

// Batched item loader to prevent N+1 queries on invoice lists
function getInvoiceItemsByInvoiceIds(invoiceIds: number[]): Map<number, InvoiceItem[]> {
  const map = new Map<number, InvoiceItem[]>();
  if (invoiceIds.length === 0) return map;

  const placeholders = invoiceIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT * FROM invoice_items WHERE invoice_id IN (${placeholders}) ORDER BY invoice_id ASC, id ASC`)
    .all(...invoiceIds) as Record<string, unknown>[];

  for (const row of rows) {
    const invId = Number(row.invoice_id);
    const list = map.get(invId);
    const mapped = mapInvoiceItemRow(row);
    if (list) {
      list.push(mapped);
    } else {
      map.set(invId, [mapped]);
    }
  }
  return map;
}

function mapInvoiceRow(row: Record<string, unknown>, items: InvoiceItem[]): SupplierInvoice {
  const id = Number(row.id);
  return {
    id,
    invoiceNumber: String(row.invoice_number),
    grnNumber: String(row.grn_number || '').trim() || `GRN-${String(id).padStart(4, '0')}`,
    invoiceDate: String(row.invoice_date),
    supplierName: String(row.supplier_name),
    supplierPhone: String(row.supplier_phone || ''),
    totalValue: Number(row.total_value),
    enteredTotalValue: Number(row.entered_total_value || row.total_value),
    paidAmount: Number(row.paid_amount),
    paymentStatus: row.payment_status as InvoicePaymentStatus,
    notes: String(row.notes || ''),
    authorizedRepName: String(row.authorized_rep_name || ''),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    items,
  };
}

export function listInvoices(options?: {
  date?: string;
  status?: InvoicePaymentStatus;
  limit?: number;
  offset?: number;
}): SupplierInvoice[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (options?.date && options.date.trim()) {
    clauses.push('invoice_date = ?');
    params.push(options.date.trim());
  }
  if (options?.status) {
    clauses.push('payment_status = ?');
    params.push(options.status);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  let rows: Record<string, unknown>[];

  if (options?.limit && options.limit > 0) {
    const safeLimit = Math.max(1, Math.min(500, Math.round(options.limit)));
    const safeOffset = Math.max(0, Math.round(options.offset || 0));
    rows = db
      .prepare(`SELECT * FROM invoices ${whereSql} ORDER BY invoice_date DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, safeOffset) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM invoices ${whereSql} ORDER BY invoice_date DESC, id DESC`)
      .all(...params) as Record<string, unknown>[];
  }

  const itemsByInvoiceId = getInvoiceItemsByInvoiceIds(rows.map((r) => Number(r.id)));
  return rows.map((row) => mapInvoiceRow(row, itemsByInvoiceId.get(Number(row.id)) || []));
}

export function countInvoices(options?: { date?: string; status?: InvoicePaymentStatus }): number {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (options?.date && options.date.trim()) {
    clauses.push('invoice_date = ?');
    params.push(options.date.trim());
  }
  if (options?.status) {
    clauses.push('payment_status = ?');
    params.push(options.status);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM invoices ${whereSql}`).get(...params) as { cnt: number };
  return row.cnt;
}

export function getInvoiceById(id: number): SupplierInvoice | null {
  const row = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapInvoiceRow(row, getInvoiceItems(id)) : null;
}

function generateUniqueGrnNumber(invoiceDate: string): string {
  const compact = invoiceDate.replace(/-/g, '').slice(0, 8) || getLocalTodayISO().replace(/-/g, '');
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM invoices WHERE grn_number LIKE ?`)
    .get(`GRN-${compact}-%`) as { cnt: number };
  let seq = countRow.cnt + 1;
  let grn = `GRN-${compact}-${String(seq).padStart(4, '0')}`;
  while (db.prepare('SELECT id FROM invoices WHERE grn_number = ?').get(grn)) {
    seq += 1;
    grn = `GRN-${compact}-${String(seq).padStart(4, '0')}`;
  }
  return grn;
}

export function createInvoiceTransaction(
  input: {
    invoiceDate: string;
    invoiceNumber: string;
    supplierName: string;
    supplierPhone: string;
    enteredTotalValue?: number;
    paymentStatus: InvoicePaymentStatus;
    paidAmount?: number;
    notes: string;
    updateStock: boolean;
    salesRepKey?: string | null;
    salesRepId?: number | null;
    salesRepPassword: string;
    idempotencyKey?: string | null;
    items: Array<{
      productId: number | null;
      barcode: string;
      productName: string;
      quantity: number;
      unitCost: number;
      sellingRate?: number;
      gstRate?: GstRateOption;
    }>;
  },
  actorName: string,
  verifyPassword: PasswordVerifier
): SupplierInvoice {
  return db.transaction(() => {
    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 128)
        : null;

    if (cleanIdempotencyKey) {
      const existingRow = db
        .prepare('SELECT id FROM invoices WHERE idempotency_key = ?')
        .get(cleanIdempotencyKey) as { id: number } | undefined;
      if (existingRow) {
        return getInvoiceById(existingRow.id)!;
      }
    }

    if (!input.items || input.items.length === 0) {
      throw new Error('Invoice must include at least one item.');
    }

    const rep = verifySalesRepresentativeInDb(
      input.salesRepKey ?? null,
      input.salesRepId ?? null,
      input.salesRepPassword,
      verifyPassword
    );

    const now = new Date().toISOString();
    let calculatedTotal = 0;
    const processedItems: InvoiceItem[] = input.items.map((item) => {
      const qty = Math.round(Number(item.quantity));
      if (!Number.isFinite(qty) || qty < 1) {
        throw new Error(`Invalid quantity for invoice item "${item.productName || item.barcode}".`);
      }
      const unitCost = Number(item.unitCost);
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error(`Invalid unit cost for invoice item "${item.productName || item.barcode}".`);
      }
      const sellingRate = Math.max(0, Number(item.sellingRate || 0));
      const gstRate = normalizeGstRate(item.gstRate ?? '0', '0');
      const pct = getGstPercent(gstRate);
      const lineTotal = Number((qty * unitCost * (1 + pct / 100)).toFixed(2));
      calculatedTotal += lineTotal;

      let validProductId: number | null =
        item.productId !== null && item.productId !== undefined ? Number(item.productId) : null;
      if (validProductId !== null) {
        const exists = db.prepare('SELECT id FROM products WHERE id = ?').get(validProductId);
        if (!exists) {
          validProductId = null;
        }
      }

      return {
        productId: validProductId,
        barcode: item.barcode.trim(),
        productName: item.productName.trim(),
        quantity: qty,
        unitCost,
        sellingRate,
        gstRate,
        lineTotal,
      };
    });

    calculatedTotal = Number(calculatedTotal.toFixed(2));
    const enteredTotalValue =
      input.enteredTotalValue !== undefined && Number(input.enteredTotalValue) > 0
        ? Number(Number(input.enteredTotalValue).toFixed(2))
        : calculatedTotal;

    if (Math.abs(enteredTotalValue - calculatedTotal) > 0.05) {
      throw new Error(
        `Invoice total mismatch: Entered bill value (${enteredTotalValue.toFixed(2)}) differs from calculated product total (${calculatedTotal.toFixed(2)}).`
      );
    }

    const totalValue = calculatedTotal;
    let paidAmount = 0;
    if (input.paymentStatus === 'paid') {
      paidAmount = totalValue;
    } else if (input.paymentStatus === 'partial') {
      paidAmount = Math.max(0, Math.min(totalValue, Number(input.paidAmount) || 0));
    }

    const grnNumber = generateUniqueGrnNumber(input.invoiceDate.trim());

    const result = db.prepare(`
      INSERT INTO invoices (
        invoice_number, grn_number, invoice_date, supplier_name, supplier_phone,
        total_value, entered_total_value, paid_amount, payment_status, notes,
        authorized_rep_name, idempotency_key, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.invoiceNumber.trim(),
      grnNumber,
      input.invoiceDate.trim(),
      input.supplierName.trim(),
      input.supplierPhone.trim(),
      totalValue,
      enteredTotalValue,
      paidAmount,
      input.paymentStatus,
      input.notes.trim(),
      rep.fullName,
      cleanIdempotencyKey,
      actorName,
      now
    );

    const invoiceId = Number(result.lastInsertRowid);
    const itemStmt = db.prepare(`
      INSERT INTO invoice_items (invoice_id, product_id, barcode, product_name, quantity, unit_cost, selling_rate, gst_rate, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const stockStmtWithSelling = db.prepare(`
      UPDATE products SET available_qty = available_qty + ?, purchase_price = ?, selling_price = ?, gst_rate = ?, updated_at = ? WHERE id = ?
    `);
    const stockStmtNoSelling = db.prepare(`
      UPDATE products SET available_qty = available_qty + ?, purchase_price = ?, gst_rate = ?, updated_at = ? WHERE id = ?
    `);

    for (const item of processedItems) {
      itemStmt.run(
        invoiceId,
        item.productId,
        item.barcode,
        item.productName,
        item.quantity,
        item.unitCost,
        item.sellingRate,
        item.gstRate,
        item.lineTotal
      );
      if (input.updateStock && item.productId) {
        if (item.sellingRate > 0) {
          stockStmtWithSelling.run(item.quantity, item.unitCost, item.sellingRate, item.gstRate, now, item.productId);
        } else {
          stockStmtNoSelling.run(item.quantity, item.unitCost, item.gstRate, now, item.productId);
        }
      }
    }

    logAudit('INVOICE_CREATED', 'invoice', input.invoiceNumber.trim(), rep.id, rep.fullName, {
      invoiceId,
      grnNumber,
      totalValue,
      paymentStatus: input.paymentStatus,
    });

    return getInvoiceById(invoiceId)!;
  })();
}

export function updateInvoiceDetails(
  invoiceId: number,
  input: {
    supplierName: string;
    supplierPhone: string;
    invoiceDate?: string;
    notes: string;
  },
  actorId: number,
  actorName: string
): SupplierInvoice {
  return db.transaction(() => {
    const existing = getInvoiceById(invoiceId);
    if (!existing) throw new Error('Invoice not found.');

    const cleanSupplier = input.supplierName.trim();
    if (!cleanSupplier) {
      throw new Error('Supplier name is required.');
    }

    db.prepare(`
      UPDATE invoices SET supplier_name = ?, supplier_phone = ?, invoice_date = ?, notes = ? WHERE id = ?
    `).run(
      cleanSupplier,
      input.supplierPhone.trim(),
      input.invoiceDate?.trim() || existing.invoiceDate,
      input.notes.trim(),
      invoiceId
    );

    logAudit('INVOICE_UPDATED', 'invoice', existing.invoiceNumber, actorId, actorName, {
      supplierName: cleanSupplier,
    });

    return getInvoiceById(invoiceId)!;
  })();
}

export function payInvoiceTransaction(
  invoiceId: number,
  amountPaidNow: number,
  actorId: number,
  actorName: string
): SupplierInvoice {
  return db.transaction(() => {
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) throw new Error('Invoice not found.');
    if (invoice.paymentStatus === 'paid') {
      throw new Error('Invoice is already marked as Paid.');
    }

    const increment = Math.max(0, Number(amountPaidNow));
    if (!Number.isFinite(increment) || increment <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const newPaid = Math.min(invoice.totalValue, Number((invoice.paidAmount + increment).toFixed(2)));
    const newStatus: InvoicePaymentStatus = newPaid >= invoice.totalValue ? 'paid' : 'partial';

    db.prepare(`UPDATE invoices SET paid_amount = ?, payment_status = ? WHERE id = ?`).run(
      newPaid,
      newStatus,
      invoiceId
    );

    logAudit('INVOICE_PAYMENT_RECORDED', 'invoice', invoice.invoiceNumber, actorId, actorName, {
      amountPaidNow: increment,
      newPaid,
      newStatus,
    });

    return getInvoiceById(invoiceId)!;
  })();
}

export function deleteInvoice(invoiceId: number, actorId: number, actorName: string): void {
  db.transaction(() => {
    const existing = getInvoiceById(invoiceId);
    if (!existing) throw new Error('Invoice not found.');
    db.prepare('DELETE FROM invoices WHERE id = ?').run(invoiceId);
    logAudit('INVOICE_DELETED', 'invoice', existing.invoiceNumber, actorId, actorName, {
      grnNumber: existing.grnNumber,
      supplierName: existing.supplierName,
      totalValue: existing.totalValue,
    });
  })();
}
