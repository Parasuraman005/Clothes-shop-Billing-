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
  const prodRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM products`)
    .get() as { cnt: number };
  const lowStockRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE available_qty <= ?`)
    .get(settings.lowStockThreshold) as { cnt: number };
  const invRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM invoices WHERE payment_status IN ('pending', 'partial')`)
    .get() as { cnt: number };
  const staffRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE is_active = 1`)
    .get() as { cnt: number };

  return {
    todaySalesTotal: Number(salesRow.total),
    todayBillsCount: Number(salesRow.cnt),
    totalProducts: Number(prodRow.cnt),
    lowStockCount: Number(lowStockRow.cnt),
    pendingInvoicesCount: Number(invRow.cnt),
    activeStaffCount: Number(staffRow.cnt),
  };
}

export function getReportsData(dateFrom: string, dateTo: string): ReportsData {
  const settings = getSettings();

  const billsInRange = db
    .prepare(`SELECT * FROM bills WHERE bill_date >= ? AND bill_date <= ? ORDER BY bill_date ASC`)
    .all(dateFrom, dateTo) as Record<string, unknown>[];

  let totalRevenue = 0;
  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0 };
  const dailyMap = new Map<string, { revenue: number; bills: number }>();
  const repMap = new Map<string, { billsCount: number; totalRevenue: number }>();

  for (const b of billsInRange) {
    const amt = Number(b.total_amount);
    const mode = b.payment_mode as PaymentMode;
    const date = String(b.bill_date);
    const repName = String(b.sales_rep_name);

    totalRevenue += amt;
    paymentBreakdown[mode] = Number(((paymentBreakdown[mode] || 0) + amt).toFixed(2));

    const dEntry = dailyMap.get(date) || { revenue: 0, bills: 0 };
    dEntry.revenue = Number((dEntry.revenue + amt).toFixed(2));
    dEntry.bills += 1;
    dailyMap.set(date, dEntry);

    const rEntry = repMap.get(repName) || { billsCount: 0, totalRevenue: 0 };
    rEntry.billsCount += 1;
    rEntry.totalRevenue = Number((rEntry.totalRevenue + amt).toFixed(2));
    repMap.set(repName, rEntry);
  }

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
        COALESCE(SUM(available_qty * selling_price), 0) AS retail_val
      FROM products
    `)
    .get() as Record<string, unknown>;

  const lowStockCount = (
    db
      .prepare('SELECT COUNT(*) AS cnt FROM products WHERE available_qty > 0 AND available_qty <= ?')
      .get(settings.lowStockThreshold) as { cnt: number }
  ).cnt;
  const outOfStockCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM products WHERE available_qty = 0').get() as { cnt: number }
  ).cnt;

  const payablesRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total_invoices,
        COALESCE(SUM(total_value - paid_amount), 0) AS pending_amount,
        COALESCE(SUM(paid_amount), 0) AS paid_amount
      FROM invoices
    `)
    .get() as Record<string, unknown>;

  return {
    dateFrom,
    dateTo,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    totalBills: billsInRange.length,
    averageBillValue: billsInRange.length > 0 ? Number((totalRevenue / billsInRange.length).toFixed(2)) : 0,
    totalItemsSold: Number(itemsSoldRow.qty),
    paymentBreakdown,
    dailySales: Array.from(dailyMap.entries()).map(([date, data]) => ({
      date,
      revenue: data.revenue,
      bills: data.bills,
    })),
    salesByRep: Array.from(repMap.entries())
      .map(([salesRepName, data]) => ({
        salesRepName,
        billsCount: data.billsCount,
        totalRevenue: data.totalRevenue,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue),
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
      lowStockCount,
      outOfStockCount,
    },
    payablesSummary: {
      totalInvoices: Number(payablesRow.total_invoices),
      pendingAmount: Number(payablesRow.pending_amount),
      paidAmount: Number(payablesRow.paid_amount),
    },
  };
}
