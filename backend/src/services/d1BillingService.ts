import { getLocalTodayISO } from '../../../shared/dateUtils.ts';
import type {
  Bill,
  BillItem,
  BillLinkedReturnSummary,
  PaymentMode,
  ReturnBill,
  ReturnEligibleBillItem,
  ReturnItem,
  ReturnType,
} from '../../../shared/types.ts';
import type { D1Database, D1PreparedStatement } from '../types/env.ts';
import { buildAuditInsertStmt } from './d1AuditService.ts';
import { verifySalesRepresentativeD1 } from './d1AuthService.ts';
import { getProductByIdD1, upsertCustomerForBillD1 } from './d1CatalogService.ts';
import { getSettingsD1 } from './d1SettingsService.ts';

function mapBillItemRow(r: Record<string, unknown>): BillItem {
  return {
    id: Number(r.id),
    productId: Number(r.product_id || 0),
    barcode: String(r.barcode),
    productName: String(r.product_name),
    category: String(r.category || r.joined_category || ''),
    gstRate: String(r.gst_rate || r.joined_gst_rate || '5') as BillItem['gstRate'],
    size: String(r.size || ''),
    colour: String(r.colour || ''),
    rate: Number(r.rate),
    quantity: Number(r.quantity),
    returnedQty: Number(r.returned_qty || 0),
    amount: Number(r.amount),
  };
}

function mapBillRow(
  row: Record<string, unknown>,
  items: BillItem[],
  linkedReturns: BillLinkedReturnSummary[] = []
): Bill {
  const totalAmount = Number(row.total_amount);
  const returnedAmount = Number(row.returned_amount || 0);
  const netAmount = Number(Math.max(0, totalAmount - returnedAmount).toFixed(2));
  return {
    id: Number(row.id),
    billNumber: String(row.bill_number),
    billDate: String(row.bill_date),
    billTimestamp: String(row.bill_timestamp),
    customerId: row.customer_id !== null && row.customer_id !== undefined ? Number(row.customer_id) : null,
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone || ''),
    customerAddress: String(row.customer_address || ''),
    subtotal: Number(row.subtotal),
    taxAmount: Number(row.tax_amount),
    discountAmount: Number(row.discount_amount),
    totalAmount,
    returnedAmount,
    netAmount,
    linkedReturns,
    paymentMode: row.payment_mode as PaymentMode,
    salesRepId: Number(row.sales_rep_id),
    salesRepName: String(row.sales_rep_name),
    createdBy: String(row.created_by),
    items,
  };
}

function mapReturnItemRow(r: Record<string, unknown>): ReturnItem {
  return {
    id: Number(r.id),
    originalBillId: Number(r.original_bill_id),
    originalBillNumber: String(r.original_bill_number),
    originalBillItemId: Number(r.original_bill_item_id),
    productId: r.product_id !== null && r.product_id !== undefined ? Number(r.product_id) : null,
    productCode: String(r.product_code || ''),
    barcode: String(r.barcode),
    productName: String(r.product_name),
    category: String(r.category || ''),
    size: String(r.size || ''),
    colour: String(r.colour || ''),
    rate: Number(r.rate),
    quantity: Number(r.quantity),
    amount: Number(r.amount),
  };
}

function mapReturnBillRow(row: Record<string, unknown>, items: ReturnItem[]): ReturnBill {
  return {
    id: Number(row.id),
    returnBillNumber: String(row.return_bill_number),
    returnDate: String(row.return_date),
    returnTimestamp: String(row.return_timestamp),
    returnType: String(row.return_type) as ReturnType,
    adjustOriginalBill: Number(row.adjust_original_bill) === 1,
    originalBillId: row.original_bill_id !== null && row.original_bill_id !== undefined ? Number(row.original_bill_id) : null,
    originalBillNumber: String(row.original_bill_number || ''),
    customerId: row.customer_id !== null && row.customer_id !== undefined ? Number(row.customer_id) : null,
    customerName: String(row.customer_name || 'Walk-in Customer'),
    customerPhone: String(row.customer_phone || ''),
    customerAddress: String(row.customer_address || ''),
    totalReturnAmount: Number(row.total_return_amount),
    refundMode: String(row.refund_mode) as PaymentMode,
    reason: String(row.reason || ''),
    salesRepId: Number(row.sales_rep_id || 0),
    salesRepName: String(row.sales_rep_name || ''),
    createdBy: String(row.created_by),
    items,
  };
}

async function getBillItemsByBillIdsD1(db: D1Database, billIds: number[]): Promise<Map<number, BillItem[]>> {
  const map = new Map<number, BillItem[]>();
  if (billIds.length === 0) return map;
  const placeholders = billIds.map(() => '?').join(', ');
  const res = await db
    .prepare(`
      SELECT bi.*, p.category AS joined_category, p.gst_rate AS joined_gst_rate
      FROM bill_items bi
      LEFT JOIN products p ON p.id = bi.product_id
      WHERE bi.bill_id IN (${placeholders})
      ORDER BY bi.bill_id ASC, bi.id ASC
    `)
    .bind(...billIds)
    .all<Record<string, unknown>>();
  for (const row of res.results || []) {
    const bId = Number(row.bill_id);
    const list = map.get(bId);
    const mapped = mapBillItemRow(row);
    if (list) list.push(mapped);
    else map.set(bId, [mapped]);
  }
  return map;
}

async function getLinkedReturnsByBillIdsD1(
  db: D1Database,
  billIds: number[]
): Promise<Map<number, BillLinkedReturnSummary[]>> {
  const map = new Map<number, BillLinkedReturnSummary[]>();
  if (billIds.length === 0) return map;
  const placeholders = billIds.map(() => '?').join(', ');
  const res = await db
    .prepare(`
      SELECT DISTINCT
        COALESCE(ri.original_bill_id, r.original_bill_id) AS bill_id,
        r.id, r.return_bill_number, r.return_date, r.return_type,
        r.adjust_original_bill, r.total_return_amount, r.refund_mode, r.reason
      FROM returns r
      LEFT JOIN return_items ri ON ri.return_id = r.id
      WHERE COALESCE(ri.original_bill_id, r.original_bill_id) IN (${placeholders})
      ORDER BY r.id DESC
    `)
    .bind(...billIds)
    .all<Record<string, unknown>>();
  for (const row of res.results || []) {
    const bId = Number(row.bill_id);
    if (!bId) continue;
    const summary: BillLinkedReturnSummary = {
      id: Number(row.id),
      returnBillNumber: String(row.return_bill_number),
      returnDate: String(row.return_date),
      returnType: String(row.return_type) as ReturnType,
      adjustOriginalBill: Number(row.adjust_original_bill) === 1,
      totalReturnAmount: Number(row.total_return_amount),
      refundMode: String(row.refund_mode) as PaymentMode,
      reason: String(row.reason || ''),
    };
    const list = map.get(bId);
    if (list) list.push(summary);
    else map.set(bId, [summary]);
  }
  return map;
}

export async function getBillByIdD1(db: D1Database, id: number): Promise<Bill | null> {
  const row = await db.prepare('SELECT * FROM bills WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return null;
  const [itemsMap, linkedMap] = await Promise.all([
    getBillItemsByBillIdsD1(db, [id]),
    getLinkedReturnsByBillIdsD1(db, [id]),
  ]);
  return mapBillRow(row, itemsMap.get(id) || [], linkedMap.get(id) || []);
}

export async function getBillByNumberD1(db: D1Database, billNumber: string): Promise<Bill | null> {
  const row = await db.prepare('SELECT * FROM bills WHERE bill_number = ?').bind(billNumber).first<Record<string, unknown>>();
  if (!row) return null;
  return getBillByIdD1(db, Number(row.id));
}

export async function listBillsD1(
  db: D1Database,
  filters: { date?: string; search?: string; limit?: number; offset?: number }
): Promise<Bill[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.date && filters.date.trim()) {
    clauses.push('bill_date = ?');
    params.push(filters.date.trim());
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(customer_name LIKE ? OR bill_number LIKE ? OR customer_phone LIKE ? OR sales_rep_name LIKE ?)');
    params.push(q, q, q, q);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limitSql =
    filters.limit && filters.limit > 0
      ? `LIMIT ${Math.max(1, Math.min(500, Math.round(filters.limit)))} OFFSET ${Math.max(0, Math.round(filters.offset || 0))}`
      : '';

  const res = await db
    .prepare(`SELECT * FROM bills ${whereSql} ORDER BY id DESC ${limitSql}`)
    .bind(...params)
    .all<Record<string, unknown>>();
  const rows = res.results || [];
  const billIds = rows.map((r) => Number(r.id));
  const [itemsByBillId, returnsByBillId] = await Promise.all([
    getBillItemsByBillIdsD1(db, billIds),
    getLinkedReturnsByBillIdsD1(db, billIds),
  ]);
  return rows.map((row) =>
    mapBillRow(row, itemsByBillId.get(Number(row.id)) || [], returnsByBillId.get(Number(row.id)) || [])
  );
}

export async function countBillsD1(
  db: D1Database,
  filters: { date?: string; search?: string }
): Promise<number> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.date && filters.date.trim()) {
    clauses.push('bill_date = ?');
    params.push(filters.date.trim());
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(customer_name LIKE ? OR bill_number LIKE ? OR customer_phone LIKE ? OR sales_rep_name LIKE ?)');
    params.push(q, q, q, q);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const row = await db.prepare(`SELECT COUNT(*) AS cnt FROM bills ${whereSql}`).bind(...params).first<{ cnt: number }>();
  return Number(row?.cnt || 0);
}

/**
 * Atomic D1 bill checkout using `db.batch([...])`.
 * Stock deductions use `CHECK (available_qty >= 0)` via `CASE WHEN available_qty >= ? ... ELSE -1 END`
 * so any concurrent oversell or duplicate idempotency key rolls back the ENTIRE batch cleanly.
 */
export async function processBillTransactionD1(
  db: D1Database,
  input: {
    customerId?: number | null;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    paymentMode: PaymentMode;
    discountAmount: number;
    salesRepKey?: string | null;
    salesRepId: number | null;
    salesRepPassword: string;
    items: Array<{ productId: number; quantity: number }>;
    actorUsername: string;
    idempotencyKey?: string | null;
  }
): Promise<Bill> {
  const cleanIdempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 128)
      : null;

  if (cleanIdempotencyKey) {
    const existing = await db
      .prepare('SELECT id FROM bills WHERE idempotency_key = ?')
      .bind(cleanIdempotencyKey)
      .first<{ id: number }>();
    if (existing) {
      return (await getBillByIdD1(db, Number(existing.id)))!;
    }
  }

  if (!input.items || input.items.length === 0) {
    throw new Error('Cannot process an empty bill.');
  }

  const rep = await verifySalesRepresentativeD1(db, input.salesRepKey ?? null, input.salesRepId, input.salesRepPassword);
  const settings = await getSettingsD1(db);
  const resolvedCustomerId = await upsertCustomerForBillD1(db, {
    customerId: input.customerId ?? null,
    name: input.customerName,
    phone: input.customerPhone,
    address: input.customerAddress,
  });

  // Merge duplicate productIds defensively
  const mergedMap = new Map<number, number>();
  for (const item of input.items) {
    const pid = Math.round(Number(item.productId));
    const qty = Math.round(Number(item.quantity));
    if (!Number.isInteger(pid) || pid <= 0) throw new Error('Invalid product referenced in bill.');
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Item quantity must be at least 1.');
    mergedMap.set(pid, (mergedMap.get(pid) || 0) + qty);
  }

  const verifiedItems: BillItem[] = [];
  let subtotal = 0;
  for (const [productId, qty] of mergedMap.entries()) {
    const product = await getProductByIdD1(db, productId);
    if (!product) throw new Error(`Product #${productId} no longer exists.`);
    if (product.availableQty < qty) {
      throw new Error(
        `Insufficient stock for "${product.name}" (Available: ${product.availableQty}, Requested: ${qty}).`
      );
    }
    const unitRate =
      product.offerRate !== null && product.offerRate > 0 ? product.offerRate : product.sellingPrice;
    const amount = Number((unitRate * qty).toFixed(2));
    subtotal += amount;
    verifiedItems.push({
      productId: product.id,
      barcode: product.barcode,
      productName: product.name,
      category: product.category,
      gstRate: product.gstRate,
      size: product.size,
      colour: product.colour,
      rate: unitRate,
      quantity: qty,
      amount,
    });
  }

  const rawDiscount = Number(input.discountAmount);
  if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
    throw new Error('Discount amount must be a non-negative number.');
  }
  const discountAmount = Math.max(0, Math.min(subtotal, rawDiscount));
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxAmount = Number(((taxableBase * settings.taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxableBase + taxAmount).toFixed(2));

  const now = new Date();
  const nowIso = now.toISOString();
  const billDate = getLocalTodayISO(now);
  const dateCompact = billDate.replace(/-/g, '');

  const todayCountRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM bills WHERE bill_date = ?')
    .bind(billDate)
    .first<{ cnt: number }>();

  let sequence = Number(todayCountRow?.cnt || 0) + 1;
  let billNumber = `BILL-${dateCompact}-${String(sequence).padStart(4, '0')}`;
  while (await db.prepare('SELECT id FROM bills WHERE bill_number = ?').bind(billNumber).first()) {
    sequence += 1;
    billNumber = `BILL-${dateCompact}-${String(sequence).padStart(4, '0')}`;
  }

  const batchStmts: D1PreparedStatement[] = [
    db
      .prepare(`
        INSERT INTO bills (
          bill_number, bill_date, bill_timestamp, customer_id, customer_name, customer_phone, customer_address,
          subtotal, tax_amount, discount_amount, total_amount, payment_mode, sales_rep_id, sales_rep_name,
          idempotency_key, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        billNumber,
        billDate,
        nowIso,
        resolvedCustomerId,
        input.customerName.trim() || 'Walk-in Customer',
        input.customerPhone.trim(),
        input.customerAddress.trim(),
        Number(subtotal.toFixed(2)),
        taxAmount,
        Number(discountAmount.toFixed(2)),
        totalAmount,
        input.paymentMode,
        rep.id,
        rep.fullName,
        cleanIdempotencyKey,
        input.actorUsername
      ),
  ];

  for (const item of verifiedItems) {
    batchStmts.push(
      db
        .prepare(`
          INSERT INTO bill_items (bill_id, product_id, barcode, product_name, category, gst_rate, size, colour, rate, quantity, amount)
          SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM bills WHERE bill_number = ?
        `)
        .bind(
          item.productId,
          item.barcode,
          item.productName,
          item.category || '',
          item.gstRate || '5',
          item.size,
          item.colour,
          item.rate,
          item.quantity,
          item.amount,
          billNumber
        )
    );
    // Atomic stock check-constraint guard: triggers rollback if concurrent request oversold
    batchStmts.push(
      db
        .prepare(`
          UPDATE products
          SET available_qty = CASE WHEN available_qty >= ? THEN available_qty - ? ELSE -1 END,
              updated_at = ?
          WHERE id = ?
        `)
        .bind(item.quantity, item.quantity, nowIso, item.productId)
    );
  }

  batchStmts.push(
    buildAuditInsertStmt(db, 'BILL_CREATED', 'bill', billNumber, rep.id, rep.fullName, {
      totalAmount,
      paymentMode: input.paymentMode,
      itemCount: verifiedItems.length,
    })
  );

  try {
    await db.batch(batchStmts);
  } catch (err) {
    if (cleanIdempotencyKey && err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
      const existing = await db
        .prepare('SELECT id FROM bills WHERE idempotency_key = ?')
        .bind(cleanIdempotencyKey)
        .first<{ id: number }>();
      if (existing) return (await getBillByIdD1(db, Number(existing.id)))!;
    }
    if (err instanceof Error && err.message.includes('CHECK constraint failed')) {
      throw new Error('Insufficient stock due to a concurrent sale. Please refresh inventory and retry.');
    }
    throw err;
  }

  return (await getBillByNumberD1(db, billNumber))!;
}

export async function updateBillDetailsD1(
  db: D1Database,
  billId: number,
  input: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    paymentMode: PaymentMode;
  },
  actorId: number,
  actorName: string
): Promise<Bill> {
  const existing = await getBillByIdD1(db, billId);
  if (!existing) throw new Error('Bill record not found.');

  await db.batch([
    db
      .prepare(`UPDATE bills SET customer_name = ?, customer_phone = ?, customer_address = ?, payment_mode = ? WHERE id = ?`)
      .bind(
        input.customerName.trim() || 'Walk-in Customer',
        input.customerPhone.trim(),
        input.customerAddress.trim(),
        input.paymentMode,
        billId
      ),
    buildAuditInsertStmt(db, 'BILL_UPDATED', 'bill', existing.billNumber, actorId, actorName, input),
  ]);
  return (await getBillByIdD1(db, billId))!;
}

export async function deleteBillTransactionD1(
  db: D1Database,
  billId: number,
  actorId: number,
  actorName: string
): Promise<void> {
  const bill = await getBillByIdD1(db, billId);
  if (!bill) throw new Error('Bill record not found.');
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [];
  for (const item of bill.items) {
    if (item.productId > 0) {
      stmts.push(
        db
          .prepare(`UPDATE products SET available_qty = available_qty + ?, updated_at = ? WHERE id = ?`)
          .bind(item.quantity, now, item.productId)
      );
    }
  }
  stmts.push(db.prepare('DELETE FROM bills WHERE id = ?').bind(billId));
  stmts.push(
    buildAuditInsertStmt(db, 'BILL_DELETED_STOCK_RESTORED', 'bill', bill.billNumber, actorId, actorName, {
      deletedBillSnapshot: bill,
    })
  );
  await db.batch(stmts);
}

// ---------- Returns & Cash Refunds ----------

async function getReturnItemsByReturnIdsD1(
  db: D1Database,
  returnIds: number[]
): Promise<Map<number, ReturnItem[]>> {
  const map = new Map<number, ReturnItem[]>();
  if (returnIds.length === 0) return map;
  const placeholders = returnIds.map(() => '?').join(', ');
  const res = await db
    .prepare(`SELECT * FROM return_items WHERE return_id IN (${placeholders}) ORDER BY return_id ASC, id ASC`)
    .bind(...returnIds)
    .all<Record<string, unknown>>();
  for (const row of res.results || []) {
    const rId = Number(row.return_id);
    const list = map.get(rId);
    const mapped = mapReturnItemRow(row);
    if (list) list.push(mapped);
    else map.set(rId, [mapped]);
  }
  return map;
}

export async function getReturnByIdD1(db: D1Database, id: number): Promise<ReturnBill | null> {
  const row = await db.prepare('SELECT * FROM returns WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return null;
  const itemsMap = await getReturnItemsByReturnIdsD1(db, [id]);
  return mapReturnBillRow(row, itemsMap.get(id) || []);
}

export async function getReturnByNumberD1(db: D1Database, returnBillNumber: string): Promise<ReturnBill | null> {
  const row = await db
    .prepare('SELECT * FROM returns WHERE return_bill_number = ?')
    .bind(returnBillNumber)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return getReturnByIdD1(db, Number(row.id));
}

export async function listReturnsD1(
  db: D1Database,
  filters: { date?: string; search?: string; limit?: number; offset?: number }
): Promise<ReturnBill[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.date && filters.date.trim()) {
    clauses.push('r.return_date = ?');
    params.push(filters.date.trim());
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(`(
      r.return_bill_number LIKE ? OR r.original_bill_number LIKE ? OR
      r.customer_name LIKE ? OR r.customer_phone LIKE ? OR
      r.sales_rep_name LIKE ? OR r.reason LIKE ? OR
      EXISTS (
        SELECT 1 FROM return_items ri
        WHERE ri.return_id = r.id
          AND (ri.product_name LIKE ? OR ri.barcode LIKE ? OR ri.product_code LIKE ? OR ri.original_bill_number LIKE ?)
      )
    )`);
    params.push(q, q, q, q, q, q, q, q, q, q);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limitSql =
    filters.limit && filters.limit > 0
      ? `LIMIT ${Math.max(1, Math.min(500, Math.round(filters.limit)))} OFFSET ${Math.max(0, Math.round(filters.offset || 0))}`
      : '';

  const res = await db
    .prepare(`SELECT r.* FROM returns r ${whereSql} ORDER BY r.id DESC ${limitSql}`)
    .bind(...params)
    .all<Record<string, unknown>>();
  const rows = res.results || [];
  const itemsMap = await getReturnItemsByReturnIdsD1(db, rows.map((r) => Number(r.id)));
  return rows.map((row) => mapReturnBillRow(row, itemsMap.get(Number(row.id)) || []));
}

export async function searchReturnEligibleItemsD1(
  db: D1Database,
  query: string
): Promise<ReturnEligibleBillItem[]> {
  const trimmed = query.trim();
  const q = `%${trimmed}%`;
  const digitsOnly = /^\d+$/.test(trimmed) ? Number(trimmed) : -1;

  const baseSql = `
    SELECT
      bi.id AS bill_item_id, bi.bill_id, b.bill_number, b.bill_date, b.bill_timestamp,
      b.customer_id, b.customer_name, b.customer_phone, b.customer_address,
      bi.product_id,
      COALESCE(p.product_code, CASE WHEN bi.product_id IS NOT NULL THEN 'PRD-' || printf('%03d', bi.product_id) ELSE '' END) AS product_code,
      bi.barcode, bi.product_name, bi.category, bi.size, bi.colour, bi.rate,
      bi.quantity AS billed_qty, bi.returned_qty,
      (bi.quantity - bi.returned_qty) AS remaining_qty,
      b.total_amount AS bill_total_amount, b.returned_amount AS bill_returned_amount
    FROM bill_items bi
    JOIN bills b ON b.id = bi.bill_id
    LEFT JOIN products p ON p.id = bi.product_id
    WHERE (bi.quantity - bi.returned_qty) > 0
  `;

  const res = trimmed.length === 0
    ? await db.prepare(`${baseSql} ORDER BY b.id DESC, bi.id ASC LIMIT 30`).all<Record<string, unknown>>()
    : await db
        .prepare(`
          ${baseSql}
          AND (
            bi.barcode LIKE ? OR bi.product_name LIKE ? OR COALESCE(p.product_code, '') LIKE ?
            OR bi.product_id = ? OR b.bill_number LIKE ? OR b.customer_name LIKE ? OR b.customer_phone LIKE ?
          )
          ORDER BY
            CASE
              WHEN bi.barcode = ? THEN 0
              WHEN COALESCE(p.product_code, '') = ? THEN 1
              WHEN b.bill_number = ? THEN 2
              ELSE 3
            END,
            b.id DESC, bi.id ASC
          LIMIT 40
        `)
        .bind(q, q, q, digitsOnly, q, q, q, trimmed, trimmed.toUpperCase(), trimmed.toUpperCase())
        .all<Record<string, unknown>>();

  return (res.results || []).map((r) => ({
    billItemId: Number(r.bill_item_id),
    billId: Number(r.bill_id),
    billNumber: String(r.bill_number),
    billDate: String(r.bill_date),
    billTimestamp: String(r.bill_timestamp),
    customerId: r.customer_id !== null && r.customer_id !== undefined ? Number(r.customer_id) : null,
    customerName: String(r.customer_name || 'Walk-in Customer'),
    customerPhone: String(r.customer_phone || ''),
    customerAddress: String(r.customer_address || ''),
    productId: r.product_id !== null && r.product_id !== undefined ? Number(r.product_id) : null,
    productCode: String(r.product_code || ''),
    barcode: String(r.barcode),
    productName: String(r.product_name),
    category: String(r.category || ''),
    size: String(r.size || ''),
    colour: String(r.colour || ''),
    rate: Number(r.rate),
    billedQty: Number(r.billed_qty),
    returnedQty: Number(r.returned_qty),
    remainingQty: Number(r.remaining_qty),
    billTotalAmount: Number(r.bill_total_amount),
    billReturnedAmount: Number(r.bill_returned_amount),
  }));
}

/**
 * Atomic D1 Return / Cash Refund processor using `db.batch([...])`.
 * Uses `CHECK (returned_qty >= 0)` via `CASE WHEN (quantity - returned_qty) >= ? ... ELSE -1 END`
 * to prevent concurrent double-returns and guarantee exact stock restoration.
 */
export async function processReturnTransactionD1(
  db: D1Database,
  input: {
    returnType: ReturnType;
    adjustOriginalBill: boolean;
    refundMode: PaymentMode;
    reason: string;
    manualRefundAmount?: number;
    originalBillNumber?: string;
    customerName?: string;
    customerPhone?: string;
    customerAddress?: string;
    salesRepKey?: string | null;
    salesRepId: number | null;
    salesRepPassword: string;
    items: Array<{ originalBillItemId: number; quantity: number }>;
    actorUsername: string;
    idempotencyKey?: string | null;
  }
): Promise<ReturnBill> {
  const cleanIdempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 128)
      : null;

  if (cleanIdempotencyKey) {
    const existing = await db
      .prepare('SELECT id FROM returns WHERE idempotency_key = ?')
      .bind(cleanIdempotencyKey)
      .first<{ id: number }>();
    if (existing) return (await getReturnByIdD1(db, Number(existing.id)))!;
  }

  const rep = await verifySalesRepresentativeD1(db, input.salesRepKey ?? null, input.salesRepId, input.salesRepPassword);

  const now = new Date();
  const returnDate = getLocalTodayISO(now);
  const dateCompact = returnDate.replace(/-/g, '');
  const nowIso = now.toISOString();

  const todayCountRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM returns WHERE return_date = ?')
    .bind(returnDate)
    .first<{ cnt: number }>();
  let sequence = Number(todayCountRow?.cnt || 0) + 1;
  let returnBillNumber = `RET-${dateCompact}-${String(sequence).padStart(4, '0')}`;
  while (await db.prepare('SELECT id FROM returns WHERE return_bill_number = ?').bind(returnBillNumber).first()) {
    sequence += 1;
    returnBillNumber = `RET-${dateCompact}-${String(sequence).padStart(4, '0')}`;
  }

  const cleanReason = (input.reason || '').trim();

  if (input.returnType === 'cash_refund') {
    if (input.items && input.items.length > 0) {
      throw new Error('Cash refund without product return cannot include return cart items.');
    }
    const amount = Number(Number(input.manualRefundAmount || 0).toFixed(2));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Enter a valid refund amount greater than 0.');
    }
    if (cleanReason.length < 3) {
      throw new Error('Please enter a refund reason or reference (minimum 3 characters).');
    }

    let linkedBillId: number | null = null;
    let linkedBillNo = (input.originalBillNumber || '').trim();
    let custId: number | null = null;
    let custName = (input.customerName || '').trim() || 'Walk-in Customer';
    let custPhone = (input.customerPhone || '').trim();
    let custAddress = (input.customerAddress || '').trim();

    if (linkedBillNo) {
      const refBill = await db
        .prepare('SELECT * FROM bills WHERE bill_number = ? COLLATE NOCASE')
        .bind(linkedBillNo)
        .first<Record<string, unknown>>();
      if (refBill) {
        linkedBillId = Number(refBill.id);
        linkedBillNo = String(refBill.bill_number);
        custId = refBill.customer_id !== null && refBill.customer_id !== undefined ? Number(refBill.customer_id) : null;
        if (custName === 'Walk-in Customer') custName = String(refBill.customer_name || 'Walk-in Customer');
        if (!custPhone) custPhone = String(refBill.customer_phone || '');
        if (!custAddress) custAddress = String(refBill.customer_address || '');
      }
    }

    await db.batch([
      db
        .prepare(`
          INSERT INTO returns (
            return_bill_number, return_date, return_timestamp, return_type, adjust_original_bill,
            original_bill_id, original_bill_number, customer_id, customer_name, customer_phone, customer_address,
            total_return_amount, refund_mode, reason, sales_rep_id, sales_rep_name, idempotency_key, created_by, created_at
          ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          returnBillNumber, returnDate, nowIso, 'cash_refund',
          linkedBillId, linkedBillNo, custId, custName, custPhone, custAddress,
          amount, 'Cash', cleanReason, rep.id, rep.fullName, cleanIdempotencyKey, input.actorUsername, nowIso
        ),
      buildAuditInsertStmt(db, 'CASH_REFUND_CREATED', 'return', returnBillNumber, rep.id, rep.fullName, {
        amount,
        refundMode: 'Cash',
        originalBillNumber: linkedBillNo,
        reason: cleanReason,
      }),
    ]);

    return (await getReturnByNumberD1(db, returnBillNumber))!;
  }

  // Product Return Workflow
  if (!input.items || input.items.length === 0) {
    throw new Error('Add at least one billed product to the Return Cart or process a direct cash refund.');
  }

  const seenBillItemIds = new Set<number>();
  const validatedItems: ReturnItem[] = [];
  const billAdjustmentTotals = new Map<number, number>();
  const uniqueBillIds = new Set<number>();
  const uniqueBillNumbers = new Set<string>();

  let primaryCustomerId: number | null = null;
  let primaryCustomerName = (input.customerName || '').trim();
  let primaryCustomerPhone = (input.customerPhone || '').trim();
  let primaryCustomerAddress = (input.customerAddress || '').trim();
  let totalReturnAmount = 0;

  for (const reqItem of input.items) {
    const billItemId = Math.round(Number(reqItem.originalBillItemId));
    const qty = Math.round(Number(reqItem.quantity));
    if (!Number.isInteger(billItemId) || billItemId <= 0) {
      throw new Error('Invalid original bill item referenced for return.');
    }
    if (seenBillItemIds.has(billItemId)) {
      throw new Error('Duplicate product entry in return cart.');
    }
    seenBillItemIds.add(billItemId);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new Error('Return quantity must be at least 1.');
    }

    const row = await db
      .prepare(`
        SELECT bi.*, b.bill_number, b.customer_id, b.customer_name, b.customer_phone, b.customer_address,
          COALESCE(p.product_code, CASE WHEN bi.product_id IS NOT NULL THEN 'PRD-' || printf('%03d', bi.product_id) ELSE '' END) AS product_code
        FROM bill_items bi
        JOIN bills b ON b.id = bi.bill_id
        LEFT JOIN products p ON p.id = bi.product_id
        WHERE bi.id = ?
      `)
      .bind(billItemId)
      .first<Record<string, unknown>>();

    if (!row) throw new Error(`Original billed item #${billItemId} no longer exists.`);

    const remainingQty = Number(row.quantity) - Number(row.returned_qty || 0);
    const productName = String(row.product_name);
    const billNumber = String(row.bill_number);
    if (remainingQty <= 0) {
      throw new Error(`"${productName}" on ${billNumber} has already been fully returned.`);
    }
    if (qty > remainingQty) {
      throw new Error(`Cannot return ${qty} unit(s) of "${productName}" from ${billNumber}. Remaining eligible quantity is ${remainingQty}.`);
    }

    const rate = Number(row.rate);
    const lineAmount = Number((rate * qty).toFixed(2));
    totalReturnAmount = Number((totalReturnAmount + lineAmount).toFixed(2));

    const billId = Number(row.bill_id);
    uniqueBillIds.add(billId);
    uniqueBillNumbers.add(billNumber);
    billAdjustmentTotals.set(billId, Number(((billAdjustmentTotals.get(billId) || 0) + lineAmount).toFixed(2)));

    if (!primaryCustomerName && row.customer_name) primaryCustomerName = String(row.customer_name);
    if (!primaryCustomerPhone && row.customer_phone) primaryCustomerPhone = String(row.customer_phone);
    if (!primaryCustomerAddress && row.customer_address) primaryCustomerAddress = String(row.customer_address);
    if (primaryCustomerId === null && row.customer_id !== null && row.customer_id !== undefined) {
      primaryCustomerId = Number(row.customer_id);
    }

    validatedItems.push({
      originalBillId: billId,
      originalBillNumber: billNumber,
      originalBillItemId: billItemId,
      productId: row.product_id !== null && row.product_id !== undefined ? Number(row.product_id) : null,
      productCode: String(row.product_code || ''),
      barcode: String(row.barcode),
      productName,
      category: String(row.category || ''),
      size: String(row.size || ''),
      colour: String(row.colour || ''),
      rate,
      quantity: qty,
      amount: lineAmount,
    });
  }

  const billNumsJoined = Array.from(uniqueBillNumbers).join(', ');
  const singleOrigBillId = uniqueBillIds.size === 1 ? Array.from(uniqueBillIds)[0] : null;
  const adjustFlag = input.adjustOriginalBill ? 1 : 0;

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(`
        INSERT INTO returns (
          return_bill_number, return_date, return_timestamp, return_type, adjust_original_bill,
          original_bill_id, original_bill_number, customer_id, customer_name, customer_phone, customer_address,
          total_return_amount, refund_mode, reason, sales_rep_id, sales_rep_name, idempotency_key, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        returnBillNumber, returnDate, nowIso, 'product_return', adjustFlag,
        singleOrigBillId, billNumsJoined, primaryCustomerId,
        primaryCustomerName || 'Walk-in Customer', primaryCustomerPhone, primaryCustomerAddress,
        totalReturnAmount, input.refundMode, cleanReason, rep.id, rep.fullName,
        cleanIdempotencyKey, input.actorUsername, nowIso
      ),
  ];

  for (const item of validatedItems) {
    stmts.push(
      db
        .prepare(`
          INSERT INTO return_items (
            return_id, original_bill_id, original_bill_number, original_bill_item_id,
            product_id, product_code, barcode, product_name, category, size, colour, rate, quantity, amount
          ) SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM returns WHERE return_bill_number = ?
        `)
        .bind(
          item.originalBillId, item.originalBillNumber, item.originalBillItemId,
          item.productId, item.productCode, item.barcode, item.productName,
          item.category, item.size, item.colour, item.rate, item.quantity, item.amount,
          returnBillNumber
        )
    );
    // Atomic double-return guard using CHECK (returned_qty >= 0) constraint rollback
    stmts.push(
      db
        .prepare(`
          UPDATE bill_items
          SET returned_qty = CASE WHEN (quantity - returned_qty) >= ? THEN returned_qty + ? ELSE -1 END
          WHERE id = ?
        `)
        .bind(item.quantity, item.quantity, item.originalBillItemId)
    );
    if (item.productId && item.productId > 0) {
      stmts.push(
        db
          .prepare(`UPDATE products SET available_qty = available_qty + ?, updated_at = ? WHERE id = ?`)
          .bind(item.quantity, nowIso, item.productId)
      );
    }
  }

  if (input.adjustOriginalBill) {
    for (const [origBillId, adjAmount] of billAdjustmentTotals.entries()) {
      stmts.push(
        db
          .prepare(`UPDATE bills SET returned_amount = MIN(total_amount, ROUND(returned_amount + ?, 2)) WHERE id = ?`)
          .bind(adjAmount, origBillId)
      );
    }
  }

  stmts.push(
    buildAuditInsertStmt(db, 'RETURN_SALE_CREATED', 'return', returnBillNumber, rep.id, rep.fullName, {
      adjustOriginalBill: input.adjustOriginalBill,
      originalBillNumbers: billNumsJoined,
      totalReturnAmount,
      refundMode: input.refundMode,
      itemCount: validatedItems.length,
      reason: cleanReason,
    })
  );

  try {
    await db.batch(stmts);
  } catch (err) {
    if (cleanIdempotencyKey && err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
      const existing = await db
        .prepare('SELECT id FROM returns WHERE idempotency_key = ?')
        .bind(cleanIdempotencyKey)
        .first<{ id: number }>();
      if (existing) return (await getReturnByIdD1(db, Number(existing.id)))!;
    }
    if (err instanceof Error && err.message.includes('CHECK constraint failed')) {
      throw new Error('Concurrent return quantity conflict. Please refresh return eligibility and try again.');
    }
    throw err;
  }

  return (await getReturnByNumberD1(db, returnBillNumber))!;
}
