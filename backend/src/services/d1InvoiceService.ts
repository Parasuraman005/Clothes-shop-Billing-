import { getLocalTodayISO } from '../../../shared/dateUtils.ts';
import { getGstPercent, normalizeGstRate } from '../../../shared/settingsDefaults.ts';
import type { GstRateOption, InvoiceItem, InvoicePaymentStatus, SupplierInvoice } from '../../../shared/types.ts';
import type { D1Database, D1PreparedStatement } from '../types/env.ts';
import { buildAuditInsertStmt } from './d1AuditService.ts';
import { verifySalesRepresentativeD1 } from './d1AuthService.ts';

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

async function getInvoiceItemsByInvoiceIdsD1(
  db: D1Database,
  invoiceIds: number[]
): Promise<Map<number, InvoiceItem[]>> {
  const map = new Map<number, InvoiceItem[]>();
  if (invoiceIds.length === 0) return map;
  const placeholders = invoiceIds.map(() => '?').join(', ');
  const res = await db
    .prepare(`SELECT * FROM invoice_items WHERE invoice_id IN (${placeholders}) ORDER BY invoice_id ASC, id ASC`)
    .bind(...invoiceIds)
    .all<Record<string, unknown>>();
  for (const row of res.results || []) {
    const invId = Number(row.invoice_id);
    const list = map.get(invId);
    const mapped = mapInvoiceItemRow(row);
    if (list) list.push(mapped);
    else map.set(invId, [mapped]);
  }
  return map;
}

export async function listInvoicesD1(
  db: D1Database,
  options?: { date?: string; status?: InvoicePaymentStatus; limit?: number; offset?: number }
): Promise<SupplierInvoice[]> {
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
  const limitSql =
    options?.limit && options.limit > 0
      ? `LIMIT ${Math.max(1, Math.min(500, Math.round(options.limit)))} OFFSET ${Math.max(0, Math.round(options.offset || 0))}`
      : '';
  const res = await db
    .prepare(`SELECT * FROM invoices ${whereSql} ORDER BY invoice_date DESC, id DESC ${limitSql}`)
    .bind(...params)
    .all<Record<string, unknown>>();
  const rows = res.results || [];
  const itemsMap = await getInvoiceItemsByInvoiceIdsD1(db, rows.map((r) => Number(r.id)));
  return rows.map((row) => mapInvoiceRow(row, itemsMap.get(Number(row.id)) || []));
}

export async function countInvoicesD1(
  db: D1Database,
  options?: { date?: string; status?: InvoicePaymentStatus }
): Promise<number> {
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
  const row = await db.prepare(`SELECT COUNT(*) AS cnt FROM invoices ${whereSql}`).bind(...params).first<{ cnt: number }>();
  return Number(row?.cnt || 0);
}

export async function getInvoiceByIdD1(db: D1Database, id: number): Promise<SupplierInvoice | null> {
  const row = await db.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return null;
  const itemsMap = await getInvoiceItemsByInvoiceIdsD1(db, [id]);
  return mapInvoiceRow(row, itemsMap.get(id) || []);
}

async function generateUniqueGrnNumberD1(db: D1Database, invoiceDate: string): Promise<string> {
  const compact = invoiceDate.replace(/-/g, '').slice(0, 8) || getLocalTodayISO().replace(/-/g, '');
  const cntRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM invoices WHERE grn_number LIKE ?`)
    .bind(`GRN-${compact}-%`)
    .first<{ cnt: number }>();
  let seq = Number(cntRow?.cnt || 0) + 1;
  let grn = `GRN-${compact}-${String(seq).padStart(4, '0')}`;
  while (await db.prepare('SELECT id FROM invoices WHERE grn_number = ?').bind(grn).first()) {
    seq += 1;
    grn = `GRN-${compact}-${String(seq).padStart(4, '0')}`;
  }
  return grn;
}

export async function createInvoiceTransactionD1(
  db: D1Database,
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
  actorName: string
): Promise<SupplierInvoice> {
  const cleanIdempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 128)
      : null;

  if (cleanIdempotencyKey) {
    const existing = await db
      .prepare('SELECT id FROM invoices WHERE idempotency_key = ?')
      .bind(cleanIdempotencyKey)
      .first<{ id: number }>();
    if (existing) return (await getInvoiceByIdD1(db, Number(existing.id)))!;
  }

  if (!input.items || input.items.length === 0) {
    throw new Error('Invoice must include at least one item.');
  }

  const rep = await verifySalesRepresentativeD1(
    db,
    input.salesRepKey ?? null,
    input.salesRepId ?? null,
    input.salesRepPassword
  );

  const now = new Date().toISOString();
  let calculatedTotal = 0;
  const processedItems: InvoiceItem[] = [];

  for (const item of input.items) {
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
      const exists = await db.prepare('SELECT id FROM products WHERE id = ?').bind(validProductId).first();
      if (!exists) validProductId = null;
    }

    processedItems.push({
      productId: validProductId,
      barcode: String(item.barcode || '').trim(),
      productName: String(item.productName || '').trim(),
      quantity: qty,
      unitCost,
      sellingRate,
      gstRate,
      lineTotal,
    });
  }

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

  const paidAmount =
    input.paymentStatus === 'paid'
      ? calculatedTotal
      : input.paymentStatus === 'partial'
        ? Math.max(0, Math.min(calculatedTotal, Number(input.paidAmount) || 0))
        : 0;
  const cleanInvoiceNumber = input.invoiceNumber.trim();
  const grnNumber = await generateUniqueGrnNumberD1(db, input.invoiceDate.trim());

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(`
        INSERT INTO invoices (
          invoice_number, grn_number, invoice_date, supplier_name, supplier_phone,
          total_value, entered_total_value, paid_amount, payment_status, notes,
          authorized_rep_name, idempotency_key, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        cleanInvoiceNumber, grnNumber, input.invoiceDate.trim(),
        input.supplierName.trim(), input.supplierPhone.trim(),
        calculatedTotal, enteredTotalValue, paidAmount, input.paymentStatus,
        input.notes.trim(), rep.fullName, cleanIdempotencyKey, actorName, now
      ),
  ];

  for (const item of processedItems) {
    stmts.push(
      db
        .prepare(`
          INSERT INTO invoice_items (invoice_id, product_id, barcode, product_name, quantity, unit_cost, selling_rate, gst_rate, line_total)
          SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM invoices WHERE invoice_number = ?
        `)
        .bind(
          item.productId, item.barcode, item.productName,
          item.quantity, item.unitCost, item.sellingRate, item.gstRate, item.lineTotal,
          cleanInvoiceNumber
        )
    );
    if (input.updateStock && item.productId) {
      if (item.sellingRate > 0) {
        stmts.push(
          db
            .prepare(`UPDATE products SET available_qty = available_qty + ?, purchase_price = ?, selling_price = ?, gst_rate = ?, updated_at = ? WHERE id = ?`)
            .bind(item.quantity, item.unitCost, item.sellingRate, item.gstRate, now, item.productId)
        );
      } else {
        stmts.push(
          db
            .prepare(`UPDATE products SET available_qty = available_qty + ?, purchase_price = ?, gst_rate = ?, updated_at = ? WHERE id = ?`)
            .bind(item.quantity, item.unitCost, item.gstRate, now, item.productId)
        );
      }
    }
  }

  stmts.push(
    buildAuditInsertStmt(db, 'INVOICE_CREATED', 'invoice', cleanInvoiceNumber, rep.id, rep.fullName, {
      grnNumber,
      totalValue: calculatedTotal,
      paymentStatus: input.paymentStatus,
    })
  );

  await db.batch(stmts);
  const created = await db
    .prepare('SELECT id FROM invoices WHERE invoice_number = ?')
    .bind(cleanInvoiceNumber)
    .first<{ id: number }>();
  return (await getInvoiceByIdD1(db, Number(created!.id)))!;
}

export async function updateInvoiceDetailsD1(
  db: D1Database,
  invoiceId: number,
  input: { supplierName: string; supplierPhone: string; invoiceDate?: string; notes: string },
  actorId: number,
  actorName: string
): Promise<SupplierInvoice> {
  const existing = await getInvoiceByIdD1(db, invoiceId);
  if (!existing) throw new Error('Invoice not found.');
  const cleanSupplier = input.supplierName.trim();
  if (!cleanSupplier) throw new Error('Supplier name is required.');

  await db.batch([
    db
      .prepare(`UPDATE invoices SET supplier_name = ?, supplier_phone = ?, invoice_date = ?, notes = ? WHERE id = ?`)
      .bind(cleanSupplier, input.supplierPhone.trim(), input.invoiceDate?.trim() || existing.invoiceDate, input.notes.trim(), invoiceId),
    buildAuditInsertStmt(db, 'INVOICE_UPDATED', 'invoice', existing.invoiceNumber, actorId, actorName, { supplierName: cleanSupplier }),
  ]);
  return (await getInvoiceByIdD1(db, invoiceId))!;
}

export async function payInvoiceTransactionD1(
  db: D1Database,
  invoiceId: number,
  amountPaidNow: number,
  actorId: number,
  actorName: string
): Promise<SupplierInvoice> {
  const invoice = await getInvoiceByIdD1(db, invoiceId);
  if (!invoice) throw new Error('Invoice not found.');
  if (invoice.paymentStatus === 'paid') throw new Error('Invoice is already marked as Paid.');
  const increment = Math.max(0, Number(amountPaidNow));
  if (!Number.isFinite(increment) || increment <= 0) throw new Error('Payment amount must be greater than zero.');
  const newPaid = Math.min(invoice.totalValue, Number((invoice.paidAmount + increment).toFixed(2)));
  const newStatus: InvoicePaymentStatus = newPaid >= invoice.totalValue ? 'paid' : 'partial';

  await db.batch([
    db.prepare(`UPDATE invoices SET paid_amount = ?, payment_status = ? WHERE id = ?`).bind(newPaid, newStatus, invoiceId),
    buildAuditInsertStmt(db, 'INVOICE_PAYMENT_RECORDED', 'invoice', invoice.invoiceNumber, actorId, actorName, {
      amountPaidNow: increment,
      newPaid,
      newStatus,
    }),
  ]);
  return (await getInvoiceByIdD1(db, invoiceId))!;
}

export async function deleteInvoiceD1(
  db: D1Database,
  invoiceId: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const existing = await getInvoiceByIdD1(db, invoiceId);
  if (!existing) throw new Error('Invoice not found.');
  await db.batch([
    db.prepare('DELETE FROM invoices WHERE id = ?').bind(invoiceId),
    buildAuditInsertStmt(db, 'INVOICE_DELETED', 'invoice', existing.invoiceNumber, actorId, actorName, {
      grnNumber: existing.grnNumber,
      supplierName: existing.supplierName,
      totalValue: existing.totalValue,
    }),
  ]);
}
