import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import type {
  PaymentMode,
  ReturnBill,
  ReturnEligibleBillItem,
  ReturnItem,
  ReturnType,
} from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';
import { verifySalesRepresentativeInDb, type PasswordVerifier } from './salesRepQueries.ts';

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
    originalBillId:
      row.original_bill_id !== null && row.original_bill_id !== undefined
        ? Number(row.original_bill_id)
        : null,
    originalBillNumber: String(row.original_bill_number || ''),
    customerId:
      row.customer_id !== null && row.customer_id !== undefined ? Number(row.customer_id) : null,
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

function getReturnItems(returnId: number): ReturnItem[] {
  const rows = db
    .prepare('SELECT * FROM return_items WHERE return_id = ? ORDER BY id ASC')
    .all(returnId) as Record<string, unknown>[];
  return rows.map(mapReturnItemRow);
}

function getReturnItemsByReturnIds(returnIds: number[]): Map<number, ReturnItem[]> {
  const map = new Map<number, ReturnItem[]>();
  if (returnIds.length === 0) return map;

  const placeholders = returnIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT * FROM return_items WHERE return_id IN (${placeholders}) ORDER BY return_id ASC, id ASC`
    )
    .all(...returnIds) as Record<string, unknown>[];

  for (const row of rows) {
    const rId = Number(row.return_id);
    const mapped = mapReturnItemRow(row);
    const list = map.get(rId);
    if (list) list.push(mapped);
    else map.set(rId, [mapped]);
  }
  return map;
}

export function getReturnById(id: number): ReturnBill | null {
  const row = db
    .prepare('SELECT * FROM returns WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapReturnBillRow(row, getReturnItems(id));
}

export function listReturns(filters: {
  date?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): ReturnBill[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.date && filters.date.trim().length > 0) {
    clauses.push('r.return_date = ?');
    params.push(filters.date.trim());
  }

  if (filters.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(`(
      r.return_bill_number LIKE ? OR
      r.original_bill_number LIKE ? OR
      r.customer_name LIKE ? OR
      r.customer_phone LIKE ? OR
      r.sales_rep_name LIKE ? OR
      r.reason LIKE ? OR
      EXISTS (
        SELECT 1 FROM return_items ri
        WHERE ri.return_id = r.id
          AND (ri.product_name LIKE ? OR ri.barcode LIKE ? OR ri.product_code LIKE ? OR ri.original_bill_number LIKE ?)
      )
    )`);
    params.push(q, q, q, q, q, q, q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  let rows: Record<string, unknown>[];

  if (filters.limit && filters.limit > 0) {
    const safeLimit = Math.max(1, Math.min(500, Math.round(filters.limit)));
    const safeOffset = Math.max(0, Math.round(filters.offset || 0));
    rows = db
      .prepare(`SELECT r.* FROM returns r ${whereSql} ORDER BY r.id DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, safeOffset) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT r.* FROM returns r ${whereSql} ORDER BY r.id DESC`)
      .all(...params) as Record<string, unknown>[];
  }

  const itemsMap = getReturnItemsByReturnIds(rows.map((r) => Number(r.id)));
  return rows.map((row) => mapReturnBillRow(row, itemsMap.get(Number(row.id)) || []));
}

export function searchReturnEligibleItems(query: string): ReturnEligibleBillItem[] {
  const trimmed = query.trim();
  const q = `%${trimmed}%`;
  const digitsOnly = /^\d+$/.test(trimmed) ? Number(trimmed) : -1;

  const baseSql = `
    SELECT
      bi.id AS bill_item_id,
      bi.bill_id,
      b.bill_number,
      b.bill_date,
      b.bill_timestamp,
      b.customer_id,
      b.customer_name,
      b.customer_phone,
      b.customer_address,
      bi.product_id,
      COALESCE(p.product_code, CASE WHEN bi.product_id IS NOT NULL THEN 'PRD-' || printf('%03d', bi.product_id) ELSE '' END) AS product_code,
      bi.barcode,
      bi.product_name,
      bi.category,
      bi.size,
      bi.colour,
      bi.rate,
      bi.quantity AS billed_qty,
      bi.returned_qty,
      (bi.quantity - bi.returned_qty) AS remaining_qty,
      b.total_amount AS bill_total_amount,
      b.returned_amount AS bill_returned_amount
    FROM bill_items bi
    JOIN bills b ON b.id = bi.bill_id
    LEFT JOIN products p ON p.id = bi.product_id
    WHERE (bi.quantity - bi.returned_qty) > 0
  `;

  const rows = (
    trimmed.length === 0
      ? db
          .prepare(`${baseSql} ORDER BY b.id DESC, bi.id ASC LIMIT 30`)
          .all()
      : db
          .prepare(
            `${baseSql}
            AND (
              bi.barcode LIKE ? OR
              bi.product_name LIKE ? OR
              COALESCE(p.product_code, '') LIKE ? OR
              bi.product_id = ? OR
              b.bill_number LIKE ? OR
              b.customer_name LIKE ? OR
              b.customer_phone LIKE ?
            )
            ORDER BY
              CASE
                WHEN bi.barcode = ? THEN 0
                WHEN COALESCE(p.product_code, '') = ? THEN 1
                WHEN b.bill_number = ? THEN 2
                ELSE 3
              END,
              b.id DESC,
              bi.id ASC
            LIMIT 40`
          )
          .all(q, q, q, digitsOnly, q, q, q, trimmed, trimmed.toUpperCase(), trimmed.toUpperCase())
  ) as Record<string, unknown>[];

  return rows.map((r) => ({
    billItemId: Number(r.bill_item_id),
    billId: Number(r.bill_id),
    billNumber: String(r.bill_number),
    billDate: String(r.bill_date),
    billTimestamp: String(r.bill_timestamp),
    customerId:
      r.customer_id !== null && r.customer_id !== undefined ? Number(r.customer_id) : null,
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

export function processReturnTransaction(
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
  },
  verifyPassword: PasswordVerifier
): ReturnBill {
  return db.transaction(() => {
    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 128)
        : null;

    if (cleanIdempotencyKey) {
      const existingRow = db
        .prepare('SELECT id FROM returns WHERE idempotency_key = ?')
        .get(cleanIdempotencyKey) as { id: number } | undefined;
      if (existingRow) {
        return getReturnById(existingRow.id)!;
      }
    }

    const rep = verifySalesRepresentativeInDb(
      input.salesRepKey ?? null,
      input.salesRepId,
      input.salesRepPassword,
      verifyPassword
    );

    const now = new Date();
    const returnDate = getLocalTodayISO(now);
    const dateCompact = returnDate.replace(/-/g, '');
    const nowIso = now.toISOString();

    const todayCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM returns WHERE return_date = ?')
      .get(returnDate) as { cnt: number };

    let sequence = todayCountRow.cnt + 1;
    let returnBillNumber = `RET-${dateCompact}-${String(sequence).padStart(4, '0')}`;
    while (db.prepare('SELECT id FROM returns WHERE return_bill_number = ?').get(returnBillNumber)) {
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
        const refBill = db
          .prepare('SELECT * FROM bills WHERE bill_number = ? COLLATE NOCASE')
          .get(linkedBillNo) as Record<string, unknown> | undefined;
        if (refBill) {
          linkedBillId = Number(refBill.id);
          linkedBillNo = String(refBill.bill_number);
          custId = refBill.customer_id !== null && refBill.customer_id !== undefined ? Number(refBill.customer_id) : null;
          if (custName === 'Walk-in Customer') custName = String(refBill.customer_name || 'Walk-in Customer');
          if (!custPhone) custPhone = String(refBill.customer_phone || '');
          if (!custAddress) custAddress = String(refBill.customer_address || '');
        }
      }

      const retRes = db
        .prepare(
          `INSERT INTO returns (
            return_bill_number, return_date, return_timestamp, return_type, adjust_original_bill,
            original_bill_id, original_bill_number, customer_id, customer_name, customer_phone, customer_address,
            total_return_amount, refund_mode, reason, sales_rep_id, sales_rep_name, idempotency_key, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          returnBillNumber,
          returnDate,
          nowIso,
          'cash_refund',
          0, // Cash refund without product return never alters inventory or original bill product rows
          linkedBillId,
          linkedBillNo,
          custId,
          custName,
          custPhone,
          custAddress,
          amount,
          'Cash',
          cleanReason,
          rep.id,
          rep.fullName,
          cleanIdempotencyKey,
          input.actorUsername,
          nowIso
        );

      const returnId = Number(retRes.lastInsertRowid);
      logAudit('CASH_REFUND_CREATED', 'return', returnBillNumber, rep.id, rep.fullName, {
        returnId,
        amount,
        refundMode: 'Cash',
        originalBillNumber: linkedBillNo,
        reason: cleanReason,
      });

      return getReturnById(returnId)!;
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

    const getBillItemStmt = db.prepare(`
      SELECT
        bi.*,
        b.bill_number,
        b.customer_id,
        b.customer_name,
        b.customer_phone,
        b.customer_address,
        b.total_amount AS bill_total_amount,
        b.returned_amount AS bill_returned_amount,
        COALESCE(p.product_code, CASE WHEN bi.product_id IS NOT NULL THEN 'PRD-' || printf('%03d', bi.product_id) ELSE '' END) AS product_code
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      LEFT JOIN products p ON p.id = bi.product_id
      WHERE bi.id = ?
    `);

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

      const row = getBillItemStmt.get(billItemId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new Error(`Original billed item #${billItemId} no longer exists.`);
      }

      const billedQty = Number(row.quantity);
      const alreadyReturnedQty = Number(row.returned_qty || 0);
      const remainingQty = billedQty - alreadyReturnedQty;
      const productName = String(row.product_name);
      const billNumber = String(row.bill_number);

      if (remainingQty <= 0) {
        throw new Error(`"${productName}" on ${billNumber} has already been fully returned.`);
      }
      if (qty > remainingQty) {
        throw new Error(
          `Cannot return ${qty} unit(s) of "${productName}" from ${billNumber}. Remaining eligible quantity is ${remainingQty}.`
        );
      }

      const rate = Number(row.rate); // Always use original billed selling rate
      const lineAmount = Number((rate * qty).toFixed(2));
      totalReturnAmount = Number((totalReturnAmount + lineAmount).toFixed(2));

      const billId = Number(row.bill_id);
      uniqueBillIds.add(billId);
      uniqueBillNumbers.add(billNumber);
      billAdjustmentTotals.set(billId, Number(((billAdjustmentTotals.get(billId) || 0) + lineAmount).toFixed(2)));

      if (!primaryCustomerName && row.customer_name) {
        primaryCustomerName = String(row.customer_name);
      }
      if (!primaryCustomerPhone && row.customer_phone) {
        primaryCustomerPhone = String(row.customer_phone);
      }
      if (!primaryCustomerAddress && row.customer_address) {
        primaryCustomerAddress = String(row.customer_address);
      }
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

    const retRes = db
      .prepare(
        `INSERT INTO returns (
          return_bill_number, return_date, return_timestamp, return_type, adjust_original_bill,
          original_bill_id, original_bill_number, customer_id, customer_name, customer_phone, customer_address,
          total_return_amount, refund_mode, reason, sales_rep_id, sales_rep_name, idempotency_key, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        returnBillNumber,
        returnDate,
        nowIso,
        'product_return',
        adjustFlag,
        singleOrigBillId,
        billNumsJoined,
        primaryCustomerId,
        primaryCustomerName || 'Walk-in Customer',
        primaryCustomerPhone,
        primaryCustomerAddress,
        totalReturnAmount,
        input.refundMode,
        cleanReason,
        rep.id,
        rep.fullName,
        cleanIdempotencyKey,
        input.actorUsername,
        nowIso
      );

    const returnId = Number(retRes.lastInsertRowid);

    const insertReturnItemStmt = db.prepare(`
      INSERT INTO return_items (
        return_id, original_bill_id, original_bill_number, original_bill_item_id,
        product_id, product_code, barcode, product_name, category, size, colour, rate, quantity, amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateBillItemReturnedStmt = db.prepare(`
      UPDATE bill_items
      SET returned_qty = returned_qty + ?
      WHERE id = ? AND (quantity - returned_qty) >= ?
    `);
    const restoreProductStockStmt = db.prepare(`
      UPDATE products
      SET available_qty = available_qty + ?, updated_at = ?
      WHERE id = ?
    `);

    for (const item of validatedItems) {
      insertReturnItemStmt.run(
        returnId,
        item.originalBillId,
        item.originalBillNumber,
        item.originalBillItemId,
        item.productId,
        item.productCode,
        item.barcode,
        item.productName,
        item.category,
        item.size,
        item.colour,
        item.rate,
        item.quantity,
        item.amount
      );

      const biRes = updateBillItemReturnedStmt.run(
        item.quantity,
        item.originalBillItemId,
        item.quantity
      );
      if (biRes.changes !== 1) {
        throw new Error(`Concurrent return quantity conflict for "${item.productName}".`);
      }

      if (item.productId && item.productId > 0) {
        restoreProductStockStmt.run(item.quantity, nowIso, item.productId);
      }
    }

    // Scenario A: Deduct return amount from corresponding original bill's net sales value
    if (input.adjustOriginalBill) {
      const updateOriginalBillStmt = db.prepare(`
        UPDATE bills
        SET returned_amount = MIN(total_amount, ROUND(returned_amount + ?, 2))
        WHERE id = ?
      `);
      for (const [origBillId, adjAmount] of billAdjustmentTotals.entries()) {
        updateOriginalBillStmt.run(adjAmount, origBillId);
      }
    }

    logAudit('RETURN_SALE_CREATED', 'return', returnBillNumber, rep.id, rep.fullName, {
      returnId,
      adjustOriginalBill: input.adjustOriginalBill,
      originalBillNumbers: billNumsJoined,
      totalReturnAmount,
      refundMode: input.refundMode,
      itemCount: validatedItems.length,
      reason: cleanReason,
    });

    return getReturnById(returnId)!;
  })();
}
