import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import type { Bill, BillItem, BillLinkedReturnSummary, PaymentMode, ReturnType } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';
import { upsertCustomerForBill } from './customerQueries.ts';
import { getProductById } from './productQueries.ts';
import { verifySalesRepresentativeInDb, type PasswordVerifier } from './salesRepQueries.ts';
import { getSettings } from './settingsQueries.ts';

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

function getBillItems(billId: number): BillItem[] {
  const rows = db
    .prepare(`
      SELECT bi.*, p.category AS joined_category, p.gst_rate AS joined_gst_rate
      FROM bill_items bi
      LEFT JOIN products p ON p.id = bi.product_id
      WHERE bi.bill_id = ?
      ORDER BY bi.id ASC
    `)
    .all(billId) as Record<string, unknown>[];
  return rows.map(mapBillItemRow);
}

// Batched item loader to prevent N+1 queries on bill lists
function getBillItemsByBillIds(billIds: number[]): Map<number, BillItem[]> {
  const map = new Map<number, BillItem[]>();
  if (billIds.length === 0) return map;

  const placeholders = billIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT bi.*, p.category AS joined_category, p.gst_rate AS joined_gst_rate
      FROM bill_items bi
      LEFT JOIN products p ON p.id = bi.product_id
      WHERE bi.bill_id IN (${placeholders})
      ORDER BY bi.bill_id ASC, bi.id ASC
    `)
    .all(...billIds) as Record<string, unknown>[];

  for (const row of rows) {
    const bId = Number(row.bill_id);
    const list = map.get(bId);
    const mapped = mapBillItemRow(row);
    if (list) {
      list.push(mapped);
    } else {
      map.set(bId, [mapped]);
    }
  }
  return map;
}

function getLinkedReturnsByBillIds(billIds: number[]): Map<number, BillLinkedReturnSummary[]> {
  const map = new Map<number, BillLinkedReturnSummary[]>();
  if (billIds.length === 0) return map;

  const placeholders = billIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT DISTINCT
        COALESCE(ri.original_bill_id, r.original_bill_id) AS bill_id,
        r.id,
        r.return_bill_number,
        r.return_date,
        r.return_type,
        r.adjust_original_bill,
        r.total_return_amount,
        r.refund_mode,
        r.reason
      FROM returns r
      LEFT JOIN return_items ri ON ri.return_id = r.id
      WHERE COALESCE(ri.original_bill_id, r.original_bill_id) IN (${placeholders})
      ORDER BY r.id DESC
    `)
    .all(...billIds) as Record<string, unknown>[];

  for (const row of rows) {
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

export function getBillById(id: number): Bill | null {
  const row = db.prepare('SELECT * FROM bills WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const linked = getLinkedReturnsByBillIds([id]).get(id) || [];
  return mapBillRow(row, getBillItems(id), linked);
}

export function listBills(filters: {
  date?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Bill[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.date && filters.date.trim().length > 0) {
    clauses.push('bill_date = ?');
    params.push(filters.date.trim());
  }

  if (filters.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(customer_name LIKE ? OR bill_number LIKE ? OR customer_phone LIKE ? OR sales_rep_name LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  let rows: Record<string, unknown>[];

  if (filters.limit && filters.limit > 0) {
    const safeLimit = Math.max(1, Math.min(500, Math.round(filters.limit)));
    const safeOffset = Math.max(0, Math.round(filters.offset || 0));
    rows = db
      .prepare(`SELECT * FROM bills ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, safeOffset) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM bills ${whereSql} ORDER BY id DESC`)
      .all(...params) as Record<string, unknown>[];
  }

  const billIds = rows.map((r) => Number(r.id));
  const itemsByBillId = getBillItemsByBillIds(billIds);
  const returnsByBillId = getLinkedReturnsByBillIds(billIds);
  return rows.map((row) =>
    mapBillRow(row, itemsByBillId.get(Number(row.id)) || [], returnsByBillId.get(Number(row.id)) || [])
  );
}

export function countBills(filters: { date?: string; search?: string }): number {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.date && filters.date.trim().length > 0) {
    clauses.push('bill_date = ?');
    params.push(filters.date.trim());
  }

  if (filters.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(customer_name LIKE ? OR bill_number LIKE ? OR customer_phone LIKE ? OR sales_rep_name LIKE ?)');
    params.push(q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM bills ${whereSql}`).get(...params) as { cnt: number };
  return row.cnt;
}

export function processBillTransaction(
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
  },
  verifyPassword: PasswordVerifier
): Bill {
  return db.transaction(() => {
    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 128)
        : null;

    if (cleanIdempotencyKey) {
      const existingBillRow = db
        .prepare('SELECT id FROM bills WHERE idempotency_key = ?')
        .get(cleanIdempotencyKey) as { id: number } | undefined;
      if (existingBillRow) {
        return getBillById(existingBillRow.id)!;
      }
    }

    if (!input.items || input.items.length === 0) {
      throw new Error('Cannot process an empty bill.');
    }

    const rep = verifySalesRepresentativeInDb(
      input.salesRepKey ?? null,
      input.salesRepId,
      input.salesRepPassword,
      verifyPassword
    );
    const settings = getSettings();

    const resolvedCustomerId = upsertCustomerForBill({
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
      if (!Number.isInteger(pid) || pid <= 0) {
        throw new Error('Invalid product referenced in bill.');
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Item quantity must be at least 1.');
      }
      mergedMap.set(pid, (mergedMap.get(pid) || 0) + qty);
    }

    const verifiedItems: BillItem[] = [];
    let subtotal = 0;

    for (const [productId, qty] of mergedMap.entries()) {
      const product = getProductById(productId);
      if (!product) {
        throw new Error(`Product #${productId} no longer exists.`);
      }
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
    const billDate = getLocalTodayISO(now);
    const dateCompact = billDate.replace(/-/g, '');

    const todayCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM bills WHERE bill_date = ?')
      .get(billDate) as { cnt: number };

    // Ensure unique bill number even after deletions
    let sequence = todayCountRow.cnt + 1;
    let billNumber = `BILL-${dateCompact}-${String(sequence).padStart(4, '0')}`;
    while (db.prepare('SELECT id FROM bills WHERE bill_number = ?').get(billNumber)) {
      sequence += 1;
      billNumber = `BILL-${dateCompact}-${String(sequence).padStart(4, '0')}`;
    }

    const billResult = db.prepare(`
      INSERT INTO bills (
        bill_number, bill_date, bill_timestamp, customer_id, customer_name, customer_phone, customer_address,
        subtotal, tax_amount, discount_amount, total_amount, payment_mode, sales_rep_id, sales_rep_name,
        idempotency_key, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      billNumber,
      billDate,
      now.toISOString(),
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
    );

    const billId = Number(billResult.lastInsertRowid);
    const insertItemStmt = db.prepare(`
      INSERT INTO bill_items (bill_id, product_id, barcode, product_name, category, gst_rate, size, colour, rate, quantity, amount)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateStockStmt = db.prepare(`
      UPDATE products SET available_qty = available_qty - ?, updated_at = ? WHERE id = ? AND available_qty >= ?
    `);

    for (const item of verifiedItems) {
      insertItemStmt.run(
        billId,
        item.productId,
        item.barcode,
        item.productName,
        item.category || '',
        item.gstRate || '5',
        item.size,
        item.colour,
        item.rate,
        item.quantity,
        item.amount
      );

      const stockRes = updateStockStmt.run(item.quantity, now.toISOString(), item.productId, item.quantity);
      if (stockRes.changes !== 1) {
        throw new Error(`Stock update conflict for "${item.productName}".`);
      }
    }

    logAudit('BILL_CREATED', 'bill', billNumber, rep.id, rep.fullName, {
      billId,
      totalAmount,
      paymentMode: input.paymentMode,
      itemCount: verifiedItems.length,
    });

    return getBillById(billId)!;
  })();
}

export function deleteBillTransaction(billId: number, actorId: number, actorName: string): void {
  db.transaction(() => {
    const bill = getBillById(billId);
    if (!bill) {
      throw new Error('Bill record not found.');
    }

    const now = new Date().toISOString();
    const restoreStmt = db.prepare(`
      UPDATE products SET available_qty = available_qty + ?, updated_at = ? WHERE id = ?
    `);

    for (const item of bill.items) {
      if (item.productId > 0) {
        restoreStmt.run(item.quantity, now, item.productId);
      }
    }

    db.prepare('DELETE FROM bills WHERE id = ?').run(billId);

    logAudit('BILL_DELETED_STOCK_RESTORED', 'bill', bill.billNumber, actorId, actorName, {
      deletedBillSnapshot: bill,
    });
  })();
}

export function updateBillDetails(
  billId: number,
  input: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    paymentMode: PaymentMode;
  },
  actorId: number,
  actorName: string
): Bill {
  return db.transaction(() => {
    const existing = getBillById(billId);
    if (!existing) throw new Error('Bill record not found.');

    db.prepare(`
      UPDATE bills SET customer_name = ?, customer_phone = ?, customer_address = ?, payment_mode = ?
      WHERE id = ?
    `).run(
      input.customerName.trim() || 'Walk-in Customer',
      input.customerPhone.trim(),
      input.customerAddress.trim(),
      input.paymentMode,
      billId
    );

    logAudit('BILL_UPDATED', 'bill', existing.billNumber, actorId, actorName, input);
    return getBillById(billId)!;
  })();
}
