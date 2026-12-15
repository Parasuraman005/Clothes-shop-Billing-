import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import type { DashboardSummary, PaymentMode, ReportsData } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { getSettings } from './settingsQueries.ts';

export function getDashboardSummary(): DashboardSummary {
  const today = getLocalTodayISO();
  const settings = getSettings();

  const salesRow = db
    .prepare(`SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS cnt FROM bills WHERE bill_date = ?`)
    .get(today) as { total: number; cnt: number };
  const productStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_products,
        COALESCE(SUM(CASE WHEN available_qty <= ? THEN 1 ELSE 0 END), 0) AS low_stock_count
      FROM products
    `)
    .get(settings.lowStockThreshold) as { total_products: number; low_stock_count: number };
  const invRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM invoices WHERE payment_status IN ('pending', 'partial')`)
    .get() as { cnt: number };
  const staffRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE is_active = 1`)
    .get() as { cnt: number };

  return {
    todaySalesTotal: Number(salesRow.total),
    todayBillsCount: Number(salesRow.cnt),
    totalProducts: Number(productStats.total_products),
    lowStockCount: Number(productStats.low_stock_count),
    pendingInvoicesCount: Number(invRow.cnt),
    activeStaffCount: Number(staffRow.cnt),
  };
}

export function getReportsData(dateFrom: string, dateTo: string): ReportsData {
  const settings = getSettings();

  const totalsRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total_bills,
        COALESCE(SUM(total_amount), 0) AS total_revenue
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
    `)
    .get(dateFrom, dateTo) as { total_bills: number; total_revenue: number };

  const paymentRows = db
    .prepare(`
      SELECT payment_mode, COALESCE(SUM(total_amount), 0) AS total
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY payment_mode
    `)
    .all(dateFrom, dateTo) as Array<{ payment_mode: PaymentMode; total: number }>;

  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0 };
  for (const row of paymentRows) {
    if (row.payment_mode in paymentBreakdown) {
      paymentBreakdown[row.payment_mode] = Number(Number(row.total).toFixed(2));
    }
  }

  const dailyRows = db
    .prepare(`
      SELECT bill_date, COALESCE(SUM(total_amount), 0) AS revenue, COUNT(*) AS bills
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY bill_date
      ORDER BY bill_date ASC
    `)
    .all(dateFrom, dateTo) as Array<{ bill_date: string; revenue: number; bills: number }>;

  const repRows = db
    .prepare(`
      SELECT sales_rep_name, COUNT(*) AS bills_count, COALESCE(SUM(total_amount), 0) AS total_revenue
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY sales_rep_name
      ORDER BY total_revenue DESC
    `)
    .all(dateFrom, dateTo) as Array<{ sales_rep_name: string; bills_count: number; total_revenue: number }>;

  const itemsSoldRow = db
    .prepare(`
      SELECT COALESCE(SUM(bi.quantity), 0) AS qty
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.bill_date >= ? AND b.bill_date <= ?
    `)
    .get(dateFrom, dateTo) as { qty: number };

  const topProductsRows = db
    .prepare(`
      SELECT bi.product_name, bi.barcode, SUM(bi.quantity) AS qty_sold, SUM(bi.amount) AS revenue
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.bill_date >= ? AND b.bill_date <= ?
      GROUP BY bi.barcode, bi.product_name
      ORDER BY qty_sold DESC, revenue DESC
      LIMIT 10
    `)
    .all(dateFrom, dateTo) as Record<string, unknown>[];

  const categoryRows = db
    .prepare(`
      SELECT category, COUNT(*) AS product_count, COALESCE(SUM(available_qty), 0) AS total_units,
        COALESCE(SUM(available_qty * selling_price), 0) AS retail_value
      FROM products
      GROUP BY category
      ORDER BY retail_value DESC
    `)
    .all() as Record<string, unknown>[];

  const valuationRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total_skus,
        COALESCE(SUM(available_qty), 0) AS total_units,
        COALESCE(SUM(available_qty * purchase_price), 0) AS purchase_val,
        COALESCE(SUM(available_qty * selling_price), 0) AS retail_val,
        COALESCE(SUM(CASE WHEN available_qty > 0 AND available_qty <= ? THEN 1 ELSE 0 END), 0) AS low_stock_cnt,
        COALESCE(SUM(CASE WHEN available_qty = 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_cnt
      FROM products
    `)
    .get(settings.lowStockThreshold) as Record<string, unknown>;

  const payablesRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total_invoices,
        COALESCE(SUM(total_value - paid_amount), 0) AS pending_amount,
        COALESCE(SUM(paid_amount), 0) AS paid_amount
      FROM invoices
    `)
    .get() as Record<string, unknown>;

  const totalRevenue = Number(Number(totalsRow.total_revenue).toFixed(2));
  const totalBills = Number(totalsRow.total_bills);

  return {
    dateFrom,
    dateTo,
    totalRevenue,
    totalBills,
    averageBillValue: totalBills > 0 ? Number((totalRevenue / totalBills).toFixed(2)) : 0,
    totalItemsSold: Number(itemsSoldRow.qty),
    paymentBreakdown,
    dailySales: dailyRows.map((d) => ({
      date: String(d.bill_date),
      revenue: Number(Number(d.revenue).toFixed(2)),
      bills: Number(d.bills),
    })),
    salesByRep: repRows.map((r) => ({
      salesRepName: String(r.sales_rep_name),
      billsCount: Number(r.bills_count),
      totalRevenue: Number(Number(r.total_revenue).toFixed(2)),
    })),
    topProducts: topProductsRows.map((r) => ({
      productName: String(r.product_name),
      barcode: String(r.barcode),
      qtySold: Number(r.qty_sold),
      revenue: Number(r.revenue),
    })),
    categoryBreakdown: categoryRows.map((r) => ({
      category: String(r.category),
      productCount: Number(r.product_count),
      totalUnits: Number(r.total_units),
      retailValue: Number(r.retail_value),
    })),
    inventoryValuation: {
      totalSkus: Number(valuationRow.total_skus),
      totalUnits: Number(valuationRow.total_units),
      totalPurchaseValue: Number(valuationRow.purchase_val),
      totalRetailValue: Number(valuationRow.retail_val),
      lowStockCount: Number(valuationRow.low_stock_cnt),
      outOfStockCount: Number(valuationRow.out_of_stock_cnt),
    },
    payablesSummary: {
      totalInvoices: Number(payablesRow.total_invoices),
      pendingAmount: Number(payablesRow.pending_amount),
      paidAmount: Number(payablesRow.paid_amount),
    },
  };
}
