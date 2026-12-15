import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import type { GstRateOption, InvoiceItem, InvoicePaymentStatus, SupplierInvoice } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';
import { verifySalesRepresentativeInDb, type PasswordVerifier } from './salesRepQueries.ts';

const VALID_GST_RATES: GstRateOption[] = ['0', '5', '6', '12', '18', '24', 'Exempted'];

function normalizeGstRate(raw: unknown): GstRateOption {
  const s = String(raw ?? '0').trim();
  return VALID_GST_RATES.includes(s as GstRateOption) ? (s as GstRateOption) : '0';
}

function gstPercent(gstRate: GstRateOption): number {
  if (gstRate === 'Exempted') return 0;
  const n = Number(gstRate);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function getInvoiceItems(invoiceId: number): InvoiceItem[] {
  const rows = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
    .all(invoiceId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    productId: r.product_id !== null ? Number(r.product_id) : null,
    barcode: String(r.barcode),
    productName: String(r.product_name),
    quantity: Number(r.quantity),
    unitCost: Number(r.unit_cost),
    sellingRate: Number(r.selling_rate || 0),
    gstRate: normalizeGstRate(r.gst_rate),
    lineTotal: Number(r.line_total),
  }));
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

export function listInvoices(): SupplierInvoice[] {
  const rows = db.prepare('SELECT * FROM invoices ORDER BY invoice_date DESC, id DESC').all() as Record<string, unknown>[];
  return rows.map((row) => mapInvoiceRow(row, getInvoiceItems(Number(row.id))));
}

function getInvoiceById(id: number): SupplierInvoice | null {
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
      const qty = Math.max(1, Math.round(Number(item.quantity)));
      const unitCost = Math.max(0, Number(item.unitCost));
      const sellingRate = Math.max(0, Number(item.sellingRate || 0));
      const gstRate = normalizeGstRate(item.gstRate ?? '0');
      const pct = gstPercent(gstRate);
      const lineTotal = Number((qty * unitCost * (1 + pct / 100)).toFixed(2));
      calculatedTotal += lineTotal;
      return {
        productId: item.productId,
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
        authorized_rep_name, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    if (increment <= 0) {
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
  const existing = getInvoiceById(invoiceId);
  if (!existing) throw new Error('Invoice not found.');
  db.prepare('DELETE FROM invoices WHERE id = ?').run(invoiceId);
  logAudit('INVOICE_DELETED', 'invoice', existing.invoiceNumber, actorId, actorName, {
    grnNumber: existing.grnNumber,
    supplierName: existing.supplierName,
    totalValue: existing.totalValue,
  });
}
