import { getLocalTodayISO } from '../../shared/dateUtils.ts';
import type { DailyAccountRecord, DashboardSummary, PaymentMode, ReportsData } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { getSettings } from './settingsQueries.ts';

export function getDashboardSummary(): DashboardSummary {
  const today = getLocalTodayISO();
  const settings = getSettings();

  const salesRow = db
    .prepare(`SELECT COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS cnt FROM bills WHERE bill_date = ?`)
    .get(today) as { total: number; cnt: number };
  const returnsRow = db
    .prepare(`SELECT COALESCE(SUM(total_return_amount), 0) AS total FROM returns WHERE return_date = ?`)
    .get(today) as { total: number };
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
    todaySalesTotal: Number((Number(salesRow.total) - Number(returnsRow.total)).toFixed(2)),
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
        COALESCE(SUM(total_amount), 0) AS gross_revenue
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
    `)
    .get(dateFrom, dateTo) as { total_bills: number; gross_revenue: number };

  const returnsTotalsRow = db
    .prepare(`
      SELECT
        COUNT(*) AS total_returns_count,
        COALESCE(SUM(CASE WHEN return_type = 'product_return' THEN total_return_amount ELSE 0 END), 0) AS product_returns,
        COALESCE(SUM(CASE WHEN return_type = 'product_return' AND adjust_original_bill = 1 THEN total_return_amount ELSE 0 END), 0) AS adjusted_returns,
        COALESCE(SUM(CASE WHEN return_type = 'product_return' AND adjust_original_bill = 0 THEN total_return_amount ELSE 0 END), 0) AS separate_returns,
        COALESCE(SUM(CASE WHEN return_type = 'cash_refund' THEN total_return_amount ELSE 0 END), 0) AS cash_refunds
      FROM returns
      WHERE return_date >= ? AND return_date <= ?
    `)
    .get(dateFrom, dateTo) as {
      total_returns_count: number;
      product_returns: number;
      adjusted_returns: number;
      separate_returns: number;
      cash_refunds: number;
    };

  const paymentRows = db
    .prepare(`
      SELECT payment_mode, COALESCE(SUM(total_amount), 0) AS total
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY payment_mode
    `)
    .all(dateFrom, dateTo) as Array<{ payment_mode: PaymentMode; total: number }>;

  const refundPaymentRows = db
    .prepare(`
      SELECT refund_mode, COALESCE(SUM(total_return_amount), 0) AS total
      FROM returns
      WHERE return_date >= ? AND return_date <= ?
      GROUP BY refund_mode
    `)
    .all(dateFrom, dateTo) as Array<{ refund_mode: PaymentMode; total: number }>;

  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0 };
  for (const row of paymentRows) {
    if (row.payment_mode in paymentBreakdown) {
      paymentBreakdown[row.payment_mode] += Number(row.total);
    }
  }
  for (const row of refundPaymentRows) {
    if (row.refund_mode in paymentBreakdown) {
      paymentBreakdown[row.refund_mode] -= Number(row.total);
    }
  }
  paymentBreakdown.Cash = Number(paymentBreakdown.Cash.toFixed(2));
  paymentBreakdown.UPI = Number(paymentBreakdown.UPI.toFixed(2));
  paymentBreakdown.Card = Number(paymentBreakdown.Card.toFixed(2));

  const dailyRows = db
    .prepare(`
      SELECT bill_date, payment_mode, COALESCE(SUM(total_amount), 0) AS total, COUNT(*) AS bills
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY bill_date, payment_mode
      ORDER BY bill_date ASC
    `)
    .all(dateFrom, dateTo) as Array<{
      bill_date: string;
      payment_mode: PaymentMode;
      total: number;
      bills: number;
    }>;

  const dailyReturnRows = db
    .prepare(`
      SELECT return_date, refund_mode, COALESCE(SUM(total_return_amount), 0) AS total
      FROM returns
      WHERE return_date >= ? AND return_date <= ?
      GROUP BY return_date, refund_mode
    `)
    .all(dateFrom, dateTo) as Array<{
      return_date: string;
      refund_mode: PaymentMode;
      total: number;
    }>;

  const dailyMap = new Map<
    string,
    {
      grossRevenue: number;
      returnsAmount: number;
      revenue: number;
      cash: number;
      upi: number;
      card: number;
      bills: number;
    }
  >();

  const ensureDay = (dt: string) => {
    let entry = dailyMap.get(dt);
    if (!entry) {
      entry = {
        grossRevenue: 0,
        returnsAmount: 0,
        revenue: 0,
        cash: 0,
        upi: 0,
        card: 0,
        bills: 0,
      };
      dailyMap.set(dt, entry);
    }
    return entry;
  };

  for (const d of dailyRows) {
    const entry = ensureDay(String(d.bill_date));
    const amt = Number(d.total);
    entry.grossRevenue = Number((entry.grossRevenue + amt).toFixed(2));
    entry.revenue = Number((entry.revenue + amt).toFixed(2));
    entry.bills += Number(d.bills);
    if (d.payment_mode === 'Cash') entry.cash = Number((entry.cash + amt).toFixed(2));
    else if (d.payment_mode === 'UPI') entry.upi = Number((entry.upi + amt).toFixed(2));
    else if (d.payment_mode === 'Card') entry.card = Number((entry.card + amt).toFixed(2));
  }

  for (const r of dailyReturnRows) {
    const entry = ensureDay(String(r.return_date));
    const amt = Number(r.total);
    entry.returnsAmount = Number((entry.returnsAmount + amt).toFixed(2));
    entry.revenue = Number((entry.revenue - amt).toFixed(2));
    if (r.refund_mode === 'Cash') entry.cash = Number((entry.cash - amt).toFixed(2));
    else if (r.refund_mode === 'UPI') entry.upi = Number((entry.upi - amt).toFixed(2));
    else if (r.refund_mode === 'Card') entry.card = Number((entry.card - amt).toFixed(2));
  }

  const mergedDailySales = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, stats]) => ({
      date,
      revenue: Number(stats.revenue.toFixed(2)),
      grossRevenue: Number(stats.grossRevenue.toFixed(2)),
      returnsAmount: Number(stats.returnsAmount.toFixed(2)),
      cash: Number(stats.cash.toFixed(2)),
      upi: Number(stats.upi.toFixed(2)),
      card: Number(stats.card.toFixed(2)),
      bills: stats.bills,
    }));

  const repRows = db
    .prepare(`
      SELECT sales_rep_name, COUNT(*) AS bills_count, COALESCE(SUM(total_amount), 0) AS total_revenue
      FROM bills
      WHERE bill_date >= ? AND bill_date <= ?
      GROUP BY sales_rep_name
      ORDER BY total_revenue DESC
    `)
    .all(dateFrom, dateTo) as Array<{ sales_rep_name: string; bills_count: number; total_revenue: number }>;

  const repReturnRows = db
    .prepare(`
      SELECT sales_rep_name, COALESCE(SUM(total_return_amount), 0) AS returned
      FROM returns
      WHERE return_date >= ? AND return_date <= ?
      GROUP BY sales_rep_name
    `)
    .all(dateFrom, dateTo) as Array<{ sales_rep_name: string; returned: number }>;

  const repMap = new Map<string, { billsCount: number; totalRevenue: number }>();
  for (const r of repRows) {
    repMap.set(String(r.sales_rep_name), {
      billsCount: Number(r.bills_count),
      totalRevenue: Number(r.total_revenue),
    });
  }
  for (const rr of repReturnRows) {
    const name = String(rr.sales_rep_name);
    if (!name) continue;
    const existing = repMap.get(name) || { billsCount: 0, totalRevenue: 0 };
    existing.totalRevenue = Number((existing.totalRevenue - Number(rr.returned)).toFixed(2));
    repMap.set(name, existing);
  }

  const itemsSoldRow = db
    .prepare(`
      SELECT COALESCE(SUM(bi.quantity - bi.returned_qty), 0) AS qty
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.bill_date >= ? AND b.bill_date <= ?
    `)
    .get(dateFrom, dateTo) as { qty: number };

  const topProductsRows = db
    .prepare(`
      SELECT bi.product_name, bi.barcode, SUM(bi.quantity - bi.returned_qty) AS qty_sold, SUM((bi.quantity - bi.returned_qty) * bi.rate) AS revenue
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.bill_date >= ? AND b.bill_date <= ?
      GROUP BY bi.barcode, bi.product_name
      HAVING qty_sold > 0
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

  const grossSales = Number(Number(totalsRow.gross_revenue).toFixed(2));
  const totalProductReturns = Number(Number(returnsTotalsRow.product_returns).toFixed(2));
  const adjustedReturnsAmount = Number(Number(returnsTotalsRow.adjusted_returns).toFixed(2));
  const separateReturnsAmount = Number(Number(returnsTotalsRow.separate_returns).toFixed(2));
  const totalCashRefunds = Number(Number(returnsTotalsRow.cash_refunds).toFixed(2));
  const totalReturnsCount = Number(returnsTotalsRow.total_returns_count || 0);

  // Net sales = grossSales - totalProductReturns - totalCashRefunds (single subtraction, no double-counting)
  const totalRevenue = Number((grossSales - totalProductReturns - totalCashRefunds).toFixed(2));
  const totalBills = Number(totalsRow.total_bills);

  return {
    dateFrom,
    dateTo,
    grossSales,
    totalProductReturns,
    adjustedReturnsAmount,
    separateReturnsAmount,
    totalCashRefunds,
    totalReturnsCount,
    totalRevenue,
    totalBills,
    averageBillValue: totalBills > 0 ? Number((totalRevenue / totalBills).toFixed(2)) : 0,
    totalItemsSold: Number(itemsSoldRow.qty),
    paymentBreakdown,
    dailySales: mergedDailySales,
    salesByRep: Array.from(repMap.entries())
      .map(([salesRepName, stats]) => ({
        salesRepName,
        billsCount: stats.billsCount,
        totalRevenue: Number(stats.totalRevenue.toFixed(2)),
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue),
    topProducts: topProductsRows.map((r) => ({
      productName: String(r.product_name),
      barcode: String(r.barcode),
      qtySold: Number(r.qty_sold),
      revenue: Number(Number(r.revenue).toFixed(2)),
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

function parseDenomsJson(raw: unknown): Record<number, string> {
  try {
    const parsed = JSON.parse(String(raw || '{}')) as Record<string, unknown>;
    const allowed = [500, 200, 100, 50, 20, 10, 5, 2, 1];
    const out: Record<number, string> = {};
    for (const k of allowed) {
      const val = parsed[String(k)];
      if (typeof val === 'string' && val.trim()) {
        out[k] = val.trim();
      } else if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        out[k] = String(Math.floor(val));
      } else {
        out[k] = '';
      }
    }
    return out;
  } catch {
    return { 500: '', 200: '', 100: '', 50: '', 20: '', 10: '', 5: '', 2: '', 1: '' };
  }
}

export function listDailyAccounts(dateFrom: string, dateTo: string): DailyAccountRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM daily_accounts WHERE date >= ? AND date <= ? ORDER BY date DESC`
    )
    .all(dateFrom, dateTo) as Record<string, unknown>[];

  return rows.map((row) => ({
    date: String(row.date),
    openingBalance: Number(row.opening_balance || 0),
    expenses: Number(row.expenses || 0),
    denoms: parseDenomsJson(row.denoms_json),
    updatedBy: String(row.updated_by || ''),
    updatedAt: String(row.updated_at || ''),
  }));
}

export function upsertDailyAccount(input: {
  date: string;
  openingBalance: number;
  expenses: number;
  denoms: Record<number, string>;
  updatedBy: string;
}): DailyAccountRecord {
  const now = new Date().toISOString();
  const cleanOpening = Math.max(0, Number(Number(input.openingBalance || 0).toFixed(2)));
  const cleanExpenses = Math.max(0, Number(Number(input.expenses || 0).toFixed(2)));
  const cleanDenoms = parseDenomsJson(JSON.stringify(input.denoms || {}));

  db.prepare(`
    INSERT INTO daily_accounts (date, opening_balance, expenses, denoms_json, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(date) DO UPDATE SET
      opening_balance = excluded.opening_balance,
      expenses = excluded.expenses,
      denoms_json = excluded.denoms_json,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(
    input.date,
    cleanOpening,
    cleanExpenses,
    JSON.stringify(cleanDenoms),
    input.updatedBy,
    now
  );

  return {
    date: input.date,
    openingBalance: cleanOpening,
    expenses: cleanExpenses,
    denoms: cleanDenoms,
    updatedBy: input.updatedBy,
    updatedAt: now,
  };
}
