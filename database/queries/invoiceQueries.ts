import type { InvoiceItem, InvoicePaymentStatus, SupplierInvoice } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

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
    lineTotal: Number(r.line_total),
  }));
}

function mapInvoiceRow(row: Record<string, unknown>, items: InvoiceItem[]): SupplierInvoice {
  return {
    id: Number(row.id),
    invoiceNumber: String(row.invoice_number),
    invoiceDate: String(row.invoice_date),
    supplierName: String(row.supplier_name),
    supplierPhone: String(row.supplier_phone || ''),
    totalValue: Number(row.total_value),
    paidAmount: Number(row.paid_amount),
    paymentStatus: row.payment_status as InvoicePaymentStatus,
    notes: String(row.notes || ''),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    items,
  };
}

export function listInvoices(): SupplierInvoice[] {
  const rows = db.prepare('SELECT * FROM invoices ORDER BY invoice_date DESC, id DESC').all() as Record<string, unknown>[];
  return rows.map((row) => mapInvoiceRow(row, getInvoiceItems(Number(row.id))));
}

export function getInvoiceById(id: number): SupplierInvoice | null {
  const row = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapInvoiceRow(row, getInvoiceItems(id)) : null;
}

export function createInvoiceTransaction(
  input: {
    invoiceDate: string;
    invoiceNumber: string;
    supplierName: string;
    supplierPhone: string;
    paymentStatus: InvoicePaymentStatus;
    paidAmount?: number;
    notes: string;
    updateStock: boolean;
    items: Array<{
      productId: number | null;
      barcode: string;
      productName: string;
      quantity: number;
      unitCost: number;
    }>;
  },
  actorId: number,
  actorName: string
): SupplierInvoice {
  return db.transaction(() => {
    if (!input.items || input.items.length === 0) {
      throw new Error('Invoice must include at least one item.');
    }

    const now = new Date().toISOString();
    let totalValue = 0;
    const processedItems: InvoiceItem[] = input.items.map((item) => {
      const qty = Math.max(1, Math.round(Number(item.quantity)));
      const unitCost = Math.max(0, Number(item.unitCost));
      const lineTotal = Number((qty * unitCost).toFixed(2));
      totalValue += lineTotal;
      return {
        productId: item.productId,
        barcode: item.barcode.trim(),
        productName: item.productName.trim(),
        quantity: qty,
        unitCost,
        lineTotal,
      };
    });

    totalValue = Number(totalValue.toFixed(2));
    let paidAmount = 0;
    if (input.paymentStatus === 'paid') {
      paidAmount = totalValue;
    } else if (input.paymentStatus === 'partial') {
      paidAmount = Math.max(0, Math.min(totalValue, Number(input.paidAmount) || 0));
    }

    const result = db.prepare(`
      INSERT INTO invoices (
        invoice_number, invoice_date, supplier_name, supplier_phone, total_value, paid_amount, payment_status, notes, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.invoiceNumber.trim(),
      input.invoiceDate.trim(),
      input.supplierName.trim(),
      input.supplierPhone.trim(),
      totalValue,
      paidAmount,
      input.paymentStatus,
      input.notes.trim(),
      actorName,
      now
    );

    const invoiceId = Number(result.lastInsertRowid);
    const itemStmt = db.prepare(`
      INSERT INTO invoice_items (invoice_id, product_id, barcode, product_name, quantity, unit_cost, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const stockStmt = db.prepare(`
      UPDATE products SET available_qty = available_qty + ?, purchase_price = ?, updated_at = ? WHERE id = ?
    `);

    for (const item of processedItems) {
      itemStmt.run(
        invoiceId,
        item.productId,
        item.barcode,
        item.productName,
        item.quantity,
        item.unitCost,
        item.lineTotal
      );
      if (input.updateStock && item.productId) {
        stockStmt.run(item.quantity, item.unitCost, now, item.productId);
      }
    }

    logAudit('INVOICE_CREATED', 'invoice', input.invoiceNumber.trim(), actorId, actorName, {
      invoiceId,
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
    supplierName: existing.supplierName,
    totalValue: existing.totalValue,
  });
}
