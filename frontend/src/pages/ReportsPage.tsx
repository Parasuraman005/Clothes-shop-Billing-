import { useEffect, useState, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calculator,
  Calendar,
  Download,
  Edit2,
  Eye,
  FileText,
  MessageCircle,
  Package,
  Receipt,
  Save,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, shiftLocalDaysISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type {
  AuthUser,
  DailyAccountRecord,
  ModuleKey,
  ReportsData,
  SalesRepresentative,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';

interface ReportsPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  todayISO: string;
  selectedDate: string;
  dateFrom: string;
  dateTo: string;
  onDateRangeChange: (from: string, to: string) => void;
  onOpenSalesForDate: (isoDate: string) => void;
  onOpenLowStockInventory?: () => void;
  onNavigate?: (mod: ModuleKey) => void;
}

type SubReportType = 'overview' | 'accounts' | 'daily' | 'sales_report' | 'rep_report' | 'monthly';

const DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function emptyDenoms(): Record<number, string> {
  return { 500: '', 200: '', 100: '', 50: '', 20: '', 10: '', 5: '', 2: '', 1: '' };
}

function getMonthBounds(year: number, month: number): { start: string; end: string; daysInMonth: number } {
  const daysInMonth = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

export function ReportsPage({
  token,
  user,
  settings,
  todayISO,
  dateFrom,
  dateTo,
  onDateRangeChange,
  onOpenSalesForDate,
  onOpenLowStockInventory,
  onNavigate,
}: ReportsPageProps) {
  const [report, setReport] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSubReport, setActiveSubReport] = useState<SubReportType>('overview');

  // Additional interconnected data for robust reports
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [, setSalesRepsList] = useState<SalesRepresentative[]>([]);
  const [repIncentives, setRepIncentives] = useState<Record<string, number>>({});

  // Persistent daily accounts keyed by ISO date (backed by SQLite daily_accounts table)
  const [dailyAccounts, setDailyAccounts] = useState<Record<string, DailyAccountRecord>>({});
  const [accountsSaving, setAccountsSaving] = useState(false);
  const [accountsSavedMsg, setAccountsSavedMsg] = useState('');

  // Active Daily edit modal state
  const [modalDate, setModalDate] = useState<string | null>(null);
  const [editOpening, setEditOpening] = useState<string>('0');
  const [editExpenses, setEditExpenses] = useState<string>('0');
  const [editDenoms, setEditDenoms] = useState<Record<number, string>>(() => emptyDenoms());
  const [modalSaving, setModalSaving] = useState(false);

  // Sales Report Month & Year state + dedicated month query
  const now = new Date();
  const [salesReportYear, setSalesReportYear] = useState<number>(now.getFullYear());
  const [salesReportMonth, setSalesReportMonth] = useState<number>(now.getMonth() + 1);
  const [salesMonthReport, setSalesMonthReport] = useState<ReportsData | null>(null);

  // Monthly Report Year & Month state + dedicated month query
  const [monthlyReportYear, setMonthlyReportYear] = useState<number>(now.getFullYear());
  const [monthlyReportMonth, setMonthlyReportMonth] = useState<number>(now.getMonth() + 1);
  const [monthlyBusinessReport, setMonthlyBusinessReport] = useState<ReportsData | null>(null);

  // Rep Report Date Range
  const [repDateFrom, setRepDateFrom] = useState<string>(dateFrom);
  const [repDateTo, setRepDateTo] = useState<string>(dateTo);
  const [repReportData, setRepReportData] = useState<ReportsData | null>(null);

  const sym = settings.currencySymbol;
  const canExport = hasPermission(user, 'exportReports');
  const canInventory = hasPermission(user, 'inventory');
  const canInvoices = hasPermission(user, 'invoices');
  const canSales = hasPermission(user, 'sales');

  const availableYears = useMemo(() => {
    const cy = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => cy - i);
  }, []);

  // Load primary report + interconnected invoices, reps, and persistent daily_accounts
  async function loadReport() {
    setLoading(true);
    setError('');
    try {
      const [res, invRes, repsRes, accountsRes] = await Promise.all([
        apiService.reports.get(token, dateFrom, dateTo),
        apiService.invoices.list(token).catch(() => ({ invoices: [] })),
        apiService.salesReps.listManaged(token).catch(() => ({ salesReps: [] })),
        apiService.reports.listDailyAccounts(token).catch(() => ({ accounts: [] })),
      ]);
      setReport(res.report);
      setInvoices(invRes.invoices || []);
      setSalesRepsList(repsRes.salesReps || []);

      const nextAccounts: Record<string, DailyAccountRecord> = {};
      try {
        const legacy = localStorage.getItem('store_daily_account_overrides');
        if (legacy) {
          const parsed = JSON.parse(legacy) as Record<
            string,
            { openingBalance: number; expenses: number; denoms: Record<number, string> }
          >;
          for (const [dt, val] of Object.entries(parsed)) {
            nextAccounts[dt] = {
              date: dt,
              openingBalance: Number(val.openingBalance) || 0,
              expenses: Number(val.expenses) || 0,
              denoms: { ...emptyDenoms(), ...(val.denoms || {}) },
              updatedBy: '',
              updatedAt: '',
            };
          }
        }
      } catch {
        // ignore localStorage read issues
      }
      for (const rec of accountsRes.accounts || []) {
        nextAccounts[rec.date] = {
          ...rec,
          denoms: { ...emptyDenoms(), ...(rec.denoms || {}) },
        };
      }
      setDailyAccounts(nextAccounts);

      setRepIncentives((prev) => {
        const next = { ...prev };
        for (const rep of repsRes.salesReps || []) {
          if (next[rep.repName] === undefined) {
            next[rep.repName] = 2.5;
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [token, dateFrom, dateTo]);

  // Dedicated fetch for Sales Report selected Month & Year
  useEffect(() => {
    let active = true;
    const { start, end } = getMonthBounds(salesReportYear, salesReportMonth);
    apiService.reports
      .get(token, start, end)
      .then((res) => {
        if (active) setSalesMonthReport(res.report);
      })
      .catch(() => {
        // Keep previous data on transient failure
      });
    return () => {
      active = false;
    };
  }, [token, salesReportYear, salesReportMonth]);

  // Dedicated fetch for Monthly Business Performance selected Month & Year
  useEffect(() => {
    let active = true;
    const { start, end } = getMonthBounds(monthlyReportYear, monthlyReportMonth);
    apiService.reports
      .get(token, start, end)
      .then((res) => {
        if (active) setMonthlyBusinessReport(res.report);
      })
      .catch(() => {
        // Keep previous data on transient failure
      });
    return () => {
      active = false;
    };
  }, [token, monthlyReportYear, monthlyReportMonth]);

  // Load rep report when repDateFrom / repDateTo change
  async function loadRepReport() {
    try {
      const res = await apiService.reports.get(token, repDateFrom, repDateTo);
      setRepReportData(res.report);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadRepReport();
  }, [token, repDateFrom, repDateTo]);

  async function saveDailyAccountRecord(
    dateStr: string,
    opening: number,
    exp: number,
    denoms: Record<number, string>
  ): Promise<void> {
    const res = await apiService.reports.saveDailyAccount(token, dateStr, {
      openingBalance: opening,
      expenses: exp,
      denoms,
    });
    setDailyAccounts((prev) => ({
      ...prev,
      [res.account.date]: {
        ...res.account,
        denoms: { ...emptyDenoms(), ...(res.account.denoms || {}) },
      },
    }));
  }

  // Format date nicely with month name in words e.g. "17 December 2026"
  function formatLongDate(isoDate: string): string {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return isoDate;
    const monthName = MONTH_NAMES[m - 1] || '';
    return `${d} ${monthName} ${y}`;
  }

  // Default date range for current month (first and last date)
  function getDefaultCurrentMonthRange() {
    const d = new Date();
    const y = d.getFullYear();
    const m = d.getMonth();
    const firstDay = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const lastDayObj = new Date(y, m + 1, 0);
    const lastDay = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDayObj.getDate()).padStart(2, '0')}`;
    return { firstDay, lastDay };
  }

  // Set default current month range on initial mount if needed
  useEffect(() => {
    const { firstDay, lastDay } = getDefaultCurrentMonthRange();
    if (!dateFrom || !dateTo) {
      onDateRangeChange(firstDay, lastDay);
      setRepDateFrom(firstDay);
      setRepDateTo(lastDay);
    }
  }, []);

  // Accounts calculations for active report
  const totalCashSales = report?.paymentBreakdown.Cash || 0;
  const totalUpiSales = report?.paymentBreakdown.UPI || 0;
  const totalCardSales = report?.paymentBreakdown.Card || 0;
  const grossSalesVal = report?.grossSales ?? report?.totalRevenue ?? 0;
  const productReturnsVal = report?.totalProductReturns ?? 0;
  const cashRefundsVal = report?.totalCashRefunds ?? 0;
  const totalSalesVal = report?.totalRevenue || 0;
  const totalBillsCount = report?.totalBills || 0;

  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [expenses, setExpenses] = useState<string>('0');
  const [denomCounts, setDenomCounts] = useState<Record<number, string>>(() => emptyDenoms());

  // Keep Accounts Report inputs synced with the persistent record for dateFrom
  useEffect(() => {
    const rec = dailyAccounts[dateFrom];
    if (rec) {
      setOpeningBalance(String(rec.openingBalance ?? 0));
      setExpenses(String(rec.expenses ?? 0));
      setDenomCounts({ ...emptyDenoms(), ...(rec.denoms || {}) });
    } else {
      setOpeningBalance('0');
      setExpenses('0');
      setDenomCounts(emptyDenoms());
    }
    setAccountsSavedMsg('');
  }, [dateFrom, dailyAccounts]);

  const inHandCashTotal = useMemo(() => {
    return DENOMINATIONS.reduce((acc, val) => {
      const count = Number(denomCounts[val]) || 0;
      return acc + val * count;
    }, 0);
  }, [denomCounts]);

  const openingBalNum = Number(openingBalance) || 0;
  const expensesNum = Number(expenses) || 0;
  const closingBalance = openingBalNum + totalCashSales - expensesNum;
  const differenceAmount = inHandCashTotal - closingBalance;

  async function handleSaveActiveAccounts() {
    setAccountsSaving(true);
    setAccountsSavedMsg('');
    setError('');
    try {
      await saveDailyAccountRecord(dateFrom, openingBalNum, expensesNum, denomCounts);
      setAccountsSavedMsg(`Saved accounts entry for ${formatDateDDMMYYYY(dateFrom)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save daily accounts entry.');
    } finally {
      setAccountsSaving(false);
    }
  }

  // Export CSV
  function exportCSV() {
    if (!report) return;
    const rows: string[] = [
      'Section,Label,Count,Amount',
      `Summary,Gross Sales,${report.totalBills},${(report.grossSales ?? report.totalRevenue).toFixed(2)}`,
      `Summary,Product Returns,${report.totalReturnsCount ?? 0},-${(report.totalProductReturns ?? 0).toFixed(2)}`,
      `Summary,Cash Refunds (No Product Return),,-${(report.totalCashRefunds ?? 0).toFixed(2)}`,
      `Summary,Net Sales Revenue,${report.totalBills},${report.totalRevenue.toFixed(2)}`,
      `Payment,Cash (Net),,${report.paymentBreakdown.Cash.toFixed(2)}`,
      `Payment,UPI (Net),,${report.paymentBreakdown.UPI.toFixed(2)}`,
      `Payment,Card (Net),,${report.paymentBreakdown.Card.toFixed(2)}`,
      ...report.salesByRep.map(
        (r) => `Sales Rep,"${r.salesRepName.replace(/"/g, '""')}",${r.billsCount},${r.totalRevenue.toFixed(2)}`
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `store-report-${dateFrom}-to-${dateTo}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Print PDF for any Accounts Report snapshot (used by both Accounts Report & Daily Report row PDF)
  function printAccountsPdfForReport(
    targetDate: string,
    targetReport: ReportsData | null,
    accountSnapshot: { openingBalance: number; expenses: number; denoms: Record<number, string> }
  ) {
    if (!targetReport) return;
    const shopNameClean = (settings.shopName || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${shopNameClean}_Accounts_Report_${targetDate}.pdf`;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    const cashSales = targetReport.paymentBreakdown.Cash || 0;
    const upiSales = targetReport.paymentBreakdown.UPI || 0;
    const cardSales = targetReport.paymentBreakdown.Card || 0;
    const grossVal = targetReport.grossSales ?? targetReport.totalRevenue ?? 0;
    const prodRetVal = targetReport.totalProductReturns ?? 0;
    const cashRefVal = targetReport.totalCashRefunds ?? 0;
    const netVal = targetReport.totalRevenue || 0;
    const billsCount = targetReport.totalBills || 0;
    const opBal = Number(accountSnapshot.openingBalance) || 0;
    const expVal = Number(accountSnapshot.expenses) || 0;
    const inHand = DENOMINATIONS.reduce(
      (sum, val) => sum + val * (Number(accountSnapshot.denoms?.[val]) || 0),
      0
    );
    const closing = opBal + cashSales - expVal;
    const diff = inHand - closing;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(filename)}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; color: #173B57; }
            h1 { text-align: center; font-size: 20px; margin-bottom: 5px; }
            .subtitle { text-align: center; font-size: 12px; color: #5A6B7F; margin-bottom: 20px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
            th, td { border: 1px solid #DCE3EC; padding: 8px; text-align: left; }
            th { background: #EAF3FA; color: #173B57; }
            .text-right { text-align: right; }
            .section-title { font-weight: bold; margin-top: 15px; margin-bottom: 5px; font-size: 14px; }
          </style>
        </head>
        <body>
          <h1>ACCOUNTS REPORT &amp; CASH RECONCILIATION</h1>
          <div class="subtitle">${escapeHtml(settings.shopName)} · Date: ${escapeHtml(formatLongDate(targetDate))}</div>
          
          <div class="section-title">Accounts Summary</div>
          <table>
            <tr><td>Opening Balance</td><td class="text-right">${escapeHtml(formatCurrency(opBal, sym))}</td></tr>
            <tr><td>Gross Sales</td><td class="text-right">${escapeHtml(formatCurrency(grossVal, sym))}</td></tr>
            <tr><td>Product Returns</td><td class="text-right">-${escapeHtml(formatCurrency(prodRetVal, sym))}</td></tr>
            <tr><td>Cash Refunds (No Product Return)</td><td class="text-right">-${escapeHtml(formatCurrency(cashRefVal, sym))}</td></tr>
            <tr><td><strong>Net Sales</strong></td><td class="text-right"><strong>${escapeHtml(formatCurrency(netVal, sym))}</strong></td></tr>
            <tr><td>Net Cash Sales</td><td class="text-right">${escapeHtml(formatCurrency(cashSales, sym))}</td></tr>
            <tr><td>Net UPI Sales</td><td class="text-right">${escapeHtml(formatCurrency(upiSales, sym))}</td></tr>
            <tr><td>Net Card Sales</td><td class="text-right">${escapeHtml(formatCurrency(cardSales, sym))}</td></tr>
            <tr><td>Expenses</td><td class="text-right">${escapeHtml(formatCurrency(expVal, sym))}</td></tr>
            <tr><td>In-Hand Cash (Calculated)</td><td class="text-right">${escapeHtml(formatCurrency(inHand, sym))}</td></tr>
            <tr><td><strong>Closing Balance</strong></td><td class="text-right"><strong>${escapeHtml(formatCurrency(closing, sym))}</strong></td></tr>
            <tr><td>Total Bills</td><td class="text-right">${billsCount}</td></tr>
            <tr><td>Difference (In-Hand vs Closing)</td><td class="text-right">${escapeHtml(formatCurrency(diff, sym))} (${diff > 0 ? 'Excess' : diff < 0 ? 'Shortage' : 'Balanced'})</td></tr>
          </table>

          <div class="section-title">Sales Representative Performance</div>
          <table>
            <thead><tr><th>#</th><th>Representative Name</th><th class="text-right">Bills</th><th class="text-right">Net Revenue</th></tr></thead>
            <tbody>
              ${(targetReport.salesByRep || []).map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(r.salesRepName)}</td><td class="text-right">${r.billsCount}</td><td class="text-right">${escapeHtml(formatCurrency(r.totalRevenue, sym))}</td></tr>`).join('')}
            </tbody>
          </table>

          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  function downloadAccountsPdf() {
    printAccountsPdfForReport(dateFrom, report, {
      openingBalance: openingBalNum,
      expenses: expensesNum,
      denoms: denomCounts,
    });
  }

  async function handleDownloadDailyPdf(dtStr: string) {
    try {
      const res = await apiService.reports.get(token, dtStr, dtStr);
      const rec = dailyAccounts[dtStr];
      printAccountsPdfForReport(dtStr, res.report, {
        openingBalance: rec?.openingBalance ?? 0,
        expenses: rec?.expenses ?? 0,
        denoms: rec?.denoms ?? emptyDenoms(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate daily accounts PDF.');
    }
  }

  function sendWhatsAppReport() {
    const text = encodeURIComponent(
      `*${settings.shopName} - Accounts Report (${formatLongDate(dateFrom)})*\n\n` +
      `• Gross Sales: ${formatCurrency(grossSalesVal, sym)}\n` +
      `• Product Returns: -${formatCurrency(productReturnsVal, sym)}\n` +
      `• Cash Refunds: -${formatCurrency(cashRefundsVal, sym)}\n` +
      `• Net Sales: ${formatCurrency(totalSalesVal, sym)}\n` +
      `• Cash Sales (Net): ${formatCurrency(totalCashSales, sym)}\n` +
      `• UPI Sales (Net): ${formatCurrency(totalUpiSales, sym)}\n` +
      `• Card Sales (Net): ${formatCurrency(totalCardSales, sym)}\n` +
      `• Expenses: ${formatCurrency(expensesNum, sym)}\n` +
      `• In-Hand Cash: ${formatCurrency(inHandCashTotal, sym)}\n` +
      `• Closing Balance: ${formatCurrency(closingBalance, sym)}\n` +
      `• Total Bills: ${totalBillsCount}\n` +
      `• Difference: ${formatCurrency(differenceAmount, sym)}`
    );
    const phone = settings.whatsappNumber ? settings.whatsappNumber.replace(/\D/g, '') : '';
    const url = `https://wa.me/${phone}?text=${text}`;
    window.open(url, '_blank');
  }

  // Sales Report (Monthly Sales Overview) backed by month-scoped backend report & exact per-day payment splits
  const monthlySalesDays = useMemo(() => {
    const sourceReport = salesMonthReport || report;
    if (!sourceReport) return [];
    const { daysInMonth } = getMonthBounds(salesReportYear, salesReportMonth);
    const result: Array<{
      dateISO: string;
      dayNum: number;
      totalSales: number;
      cash: number;
      upi: number;
      card: number;
      bills: number;
      expenses: number;
      net: number;
    }> = [];

    const salesMap = new Map<
      string,
      { revenue: number; bills: number; cash: number; upi: number; card: number }
    >();
    if (sourceReport.dailySales) {
      for (const ds of sourceReport.dailySales) {
        salesMap.set(ds.date, {
          revenue: ds.revenue,
          bills: ds.bills,
          cash: ds.cash ?? 0,
          upi: ds.upi ?? 0,
          card: ds.card ?? 0,
        });
      }
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = `${salesReportYear}-${String(salesReportMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const revData = salesMap.get(dateISO);
      const rec = dailyAccounts[dateISO];
      const exp = rec ? Number(rec.expenses) || 0 : 0;
      const total = revData ? revData.revenue : 0;
      const cash = revData ? revData.cash : 0;
      const upi = revData ? revData.upi : 0;
      const card = revData ? revData.card : 0;
      const net = Number((total - exp).toFixed(2));

      result.push({
        dateISO,
        dayNum: d,
        totalSales: total,
        cash,
        upi,
        card,
        bills: revData ? revData.bills : 0,
        expenses: exp,
        net,
      });
    }
    return result;
  }, [salesMonthReport, report, salesReportYear, salesReportMonth, dailyAccounts]);

  const monthlySalesTotals = useMemo(() => {
    return monthlySalesDays.reduce(
      (acc, curr) => ({
        totalSales: acc.totalSales + curr.totalSales,
        cash: acc.cash + curr.cash,
        upi: acc.upi + curr.upi,
        card: acc.card + curr.card,
        expenses: acc.expenses + curr.expenses,
        net: acc.net + curr.net,
      }),
      { totalSales: 0, cash: 0, upi: 0, card: 0, expenses: 0, net: 0 }
    );
  }, [monthlySalesDays]);

  function downloadMonthlySalesPdf() {
    const shopNameClean = (settings.shopName || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${shopNameClean}_Monthly_Sales_${salesReportMonth}_${salesReportYear}.pdf`;
    const nowStr = new Date().toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'medium' });
    const activeDaysCount = monthlySalesDays.filter(d => d.totalSales > 0).length;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(filename)}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; color: #173B57; }
            h1 { text-align: center; font-size: 20px; margin-bottom: 5px; }
            .subtitle { text-align: center; font-size: 12px; color: #5A6B7F; margin-bottom: 20px; }
            .shop-info { margin-bottom: 15px; font-size: 12px; border: 1px solid #DCE3EC; padding: 10px; border-radius: 6px; background: #F5F7FA; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 11px; }
            th, td { border: 1px solid #DCE3EC; padding: 6px 8px; text-align: left; }
            th { background: #EAF3FA; color: #173B57; }
            .text-right { text-align: right; }
            .summary-box { display: flex; gap: 15px; margin-bottom: 20px; }
            .summary-card { flex: 1; border: 1px solid #DCE3EC; padding: 10px; border-radius: 6px; background: #EAF3FA; text-align: center; }
            .summary-card div:first-child { font-size: 11px; color: #5A6B7F; font-weight: bold; }
            .summary-card div:last-child { font-size: 16px; font-weight: bold; color: #173B57; margin-top: 4px; }
            .footer-meta { font-size: 10px; color: #5A6B7F; text-align: right; margin-top: 30px; border-top: 1px solid #DCE3EC; pt: 5px; }
          </style>
        </head>
        <body>
          <h1>MONTHLY SALES OVERVIEW REPORT</h1>
          <div class="subtitle">${escapeHtml(settings.shopName)} · Period: ${escapeHtml(MONTH_NAMES[salesReportMonth - 1])} ${salesReportYear}</div>
          
          <div class="shop-info">
            <strong>Shop Name:</strong> ${escapeHtml(settings.shopName)}<br/>
            <strong>Address:</strong> ${escapeHtml(settings.shopAddress)}<br/>
            <strong>GSTIN:</strong> ${escapeHtml(settings.gstin || 'N/A')} | <strong>Phone:</strong> ${escapeHtml(settings.phone)}<br/>
            <strong>Report Period:</strong> ${escapeHtml(MONTH_NAMES[salesReportMonth - 1])} ${salesReportYear} | <strong>Active Reporting Days:</strong> ${activeDaysCount}
          </div>

          <div class="summary-box">
            <div class="summary-card">
              <div>Overall Total Sales</div>
              <div>${formatCurrency(monthlySalesTotals.totalSales, sym)}</div>
            </div>
            <div class="summary-card">
              <div>Overall Expenses</div>
              <div>${formatCurrency(monthlySalesTotals.expenses, sym)}</div>
            </div>
            <div class="summary-card">
              <div>Overall Net Sales</div>
              <div>${formatCurrency(monthlySalesTotals.net, sym)}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th class="text-right">Total Sales</th>
                <th class="text-right">Cash</th>
                <th class="text-right">UPI</th>
                <th class="text-right">Card</th>
                <th class="text-right">Expenses</th>
                <th class="text-right">Net Sales</th>
              </tr>
            </thead>
            <tbody>
              ${monthlySalesDays.map((row, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>${row.dayNum} ${MONTH_NAMES[salesReportMonth - 1]} ${salesReportYear}</td>
                  <td class="text-right">${formatCurrency(row.totalSales, sym)}</td>
                  <td class="text-right">${formatCurrency(row.cash, sym)}</td>
                  <td class="text-right">${formatCurrency(row.upi, sym)}</td>
                  <td class="text-right">${formatCurrency(row.card, sym)}</td>
                  <td class="text-right">${formatCurrency(row.expenses, sym)}</td>
                  <td class="text-right"><strong>${formatCurrency(row.net, sym)}</strong></td>
                </tr>
              `).join('')}
              <tr style="background: #EAF3FA; font-weight: bold;">
                <td colspan="2">Overall Total</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.totalSales, sym)}</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.cash, sym)}</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.upi, sym)}</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.card, sym)}</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.expenses, sym)}</td>
                <td class="text-right">${formatCurrency(monthlySalesTotals.net, sym)}</td>
              </tr>
            </tbody>
          </table>

          <div class="footer-meta">
            Generated on: ${nowStr}
          </div>

          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  // Sales Representative-Wise Report Calculations & Data
  const repPerformanceRows = useMemo(() => {
    const dataRep = repReportData || report;
    if (!dataRep || !dataRep.salesByRep) return [];
    return dataRep.salesByRep.map((r, idx) => {
      const percentage = repIncentives[r.salesRepName] ?? 2.5;
      const incentiveValue = Number(((r.totalRevenue * percentage) / 100).toFixed(2));
      return {
        serial: idx + 1,
        repId: `REP-${String(idx + 1).padStart(3, '0')}`,
        repName: r.salesRepName,
        billsCount: r.billsCount,
        totalRevenue: r.totalRevenue,
        percentage,
        incentiveValue,
      };
    });
  }, [repReportData, report, repIncentives]);

  const totalRepIncentives = useMemo(() => {
    return repPerformanceRows.reduce((sum, r) => sum + r.incentiveValue, 0);
  }, [repPerformanceRows]);

  const totalRepSales = useMemo(() => {
    return repPerformanceRows.reduce((sum, r) => sum + r.totalRevenue, 0);
  }, [repPerformanceRows]);

  const totalRepBills = useMemo(() => {
    return repPerformanceRows.reduce((sum, r) => sum + r.billsCount, 0);
  }, [repPerformanceRows]);

  function downloadRepReportPdf() {
    const shopNameClean = (settings.shopName || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${shopNameClean}_Sales_Representative_Report_${repDateFrom}_to_${repDateTo}.pdf`;
    const nowStr = new Date().toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'medium' });

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(filename)}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; color: #173B57; }
            h1 { text-align: center; font-size: 20px; margin-bottom: 5px; }
            .subtitle { text-align: center; font-size: 12px; color: #5A6B7F; margin-bottom: 20px; }
            .shop-info { margin-bottom: 15px; font-size: 12px; border: 1px solid #DCE3EC; padding: 10px; border-radius: 6px; background: #F5F7FA; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 11px; }
            th, td { border: 1px solid #DCE3EC; padding: 6px 8px; text-align: left; }
            th { background: #EAF3FA; color: #173B57; }
            .text-right { text-align: right; }
            .summary-box { border: 1px solid #2878B5; background: #EAF3FA; padding: 15px; border-radius: 8px; margin-bottom: 20px; text-align: center; }
            .summary-box div:first-child { font-size: 12px; color: #5A6B7F; font-weight: bold; }
            .summary-box div:last-child { font-size: 20px; font-weight: bold; color: #2878B5; margin-top: 5px; }
            .footer-meta { font-size: 10px; color: #5A6B7F; text-align: right; margin-top: 30px; border-top: 1px solid #DCE3EC; pt: 5px; }
          </style>
        </head>
        <body>
          <h1>SALES REPRESENTATIVE PERFORMANCE &amp; INCENTIVES</h1>
          <div class="subtitle">${escapeHtml(settings.shopName)} · Period: ${escapeHtml(formatDateDDMMYYYY(repDateFrom))} to ${escapeHtml(formatDateDDMMYYYY(repDateTo))}</div>
          
          <div class="shop-info">
            <strong>Shop Name:</strong> ${escapeHtml(settings.shopName)}<br/>
            <strong>Address:</strong> ${escapeHtml(settings.shopAddress)}<br/>
            <strong>GSTIN:</strong> ${escapeHtml(settings.gstin || 'N/A')} | <strong>Reporting Date Range:</strong> ${escapeHtml(formatDateDDMMYYYY(repDateFrom))} to ${escapeHtml(formatDateDDMMYYYY(repDateTo))}
          </div>

          <div class="summary-box">
            <div>Overall Total Incentive Payable</div>
            <div>${escapeHtml(formatCurrency(totalRepIncentives, sym))}</div>
          </div>

          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Rep ID</th>
                <th>Representative Name</th>
                <th class="text-right">Bill Count</th>
                <th class="text-right">Total Sales</th>
                <th class="text-right">Incentive %</th>
                <th class="text-right">Incentive Value</th>
              </tr>
            </thead>
            <tbody>
              ${repPerformanceRows.map((row) => `
                <tr>
                  <td>${row.serial}</td>
                  <td>${escapeHtml(row.repId)}</td>
                  <td><strong>${escapeHtml(row.repName)}</strong></td>
                  <td class="text-right">${row.billsCount}</td>
                  <td class="text-right">${escapeHtml(formatCurrency(row.totalRevenue, sym))}</td>
                  <td class="text-right">${row.percentage}%</td>
                  <td class="text-right"><strong>${escapeHtml(formatCurrency(row.incentiveValue, sym))}</strong></td>
                </tr>
              `).join('')}
              <tr style="background: #EAF3FA; font-weight: bold;">
                <td colspan="3">Overall Total</td>
                <td class="text-right">${totalRepBills}</td>
                <td class="text-right">${formatCurrency(totalRepSales, sym)}</td>
                <td class="text-right">-</td>
                <td class="text-right">${formatCurrency(totalRepIncentives, sym)}</td>
              </tr>
            </tbody>
          </table>

          <div class="footer-meta">
            Generated on: ${nowStr}
          </div>

          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  // Monthly Report (Monthly Business Performance) backed by month-scoped backend report & daily_accounts
  const monthlyBusinessData = useMemo(() => {
    const { start, end, daysInMonth } = getMonthBounds(monthlyReportYear, monthlyReportMonth);
    const activeMonthRep = monthlyBusinessReport || report;

    const paidInvoicesVal = invoices
      .filter((inv) => inv.paymentStatus === 'paid' && inv.invoiceDate >= start && inv.invoiceDate <= end)
      .reduce((sum, inv) => sum + inv.totalValue, 0);

    const salesByDate = new Map<string, { revenue: number; bills: number }>();
    for (const ds of activeMonthRep?.dailySales || []) {
      salesByDate.set(ds.date, { revenue: ds.revenue, bills: ds.bills });
    }

    let totalMonthSales = 0;
    let totalMonthExpenses = 0;
    let totalMonthBills = 0;
    let highestDay = { date: start, sales: -1, bills: 0 };
    let lowestDay = { date: start, sales: Infinity, bills: 0 };

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = `${monthlyReportYear}-${String(monthlyReportMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayStats = salesByDate.get(dateISO);
      const daySales = dayStats ? dayStats.revenue : 0;
      const dayBills = dayStats ? dayStats.bills : 0;
      const dayExp = Number(dailyAccounts[dateISO]?.expenses) || 0;

      totalMonthSales += daySales;
      totalMonthBills += dayBills;
      totalMonthExpenses += dayExp;

      if (daySales > highestDay.sales) {
        highestDay = { date: dateISO, sales: daySales, bills: dayBills };
      }
      if (daySales < lowestDay.sales && (daySales > 0 || dayBills > 0)) {
        lowestDay = { date: dateISO, sales: daySales, bills: dayBills };
      }
    }

    if (highestDay.sales < 0) {
      highestDay = { date: start, sales: 0, bills: 0 };
    }
    if (lowestDay.sales === Infinity) {
      lowestDay = { date: start, sales: 0, bills: 0 };
    }

    const monthReps = activeMonthRep?.salesByRep || [];
    const salesRepCount = monthReps.length;
    const totalIncentives = monthReps.reduce((sum, r) => {
      const pct = repIncentives[r.salesRepName] ?? 2.5;
      return sum + Number(((r.totalRevenue * pct) / 100).toFixed(2));
    }, 0);

    return {
      totalBillCount: activeMonthRep ? activeMonthRep.totalBills : totalMonthBills,
      totalPaidInvoiceValue: paidInvoicesVal,
      highestSalesDay: highestDay,
      lowestSalesDay: lowestDay,
      totalMonthlyExpenses: totalMonthExpenses,
      totalSalesIncentives: totalIncentives,
      salesRepresentativeCount: salesRepCount,
      totalMonthlySales: activeMonthRep ? activeMonthRep.totalRevenue : totalMonthSales,
    };
  }, [monthlyReportYear, monthlyReportMonth, monthlyBusinessReport, report, invoices, dailyAccounts, repIncentives]);

  function downloadMonthlyBusinessPdf() {
    const shopNameClean = (settings.shopName || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${shopNameClean}_Monthly_Business_Performance_${monthlyReportMonth}_${monthlyReportYear}.pdf`;
    const nowStr = new Date().toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'medium' });

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(filename)}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; color: #173B57; }
            h1 { text-align: center; font-size: 20px; margin-bottom: 5px; }
            .subtitle { text-align: center; font-size: 12px; color: #5A6B7F; margin-bottom: 20px; }
            .shop-info { margin-bottom: 15px; font-size: 12px; border: 1px solid #DCE3EC; padding: 10px; border-radius: 6px; background: #F5F7FA; }
            .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin-bottom: 20px; }
            .card { border: 1px solid #DCE3EC; padding: 12px; border-radius: 6px; background: #EAF3FA; }
            .card-label { font-size: 11px; color: #5A6B7F; font-weight: bold; text-transform: uppercase; }
            .card-value { font-size: 18px; font-weight: bold; color: #173B57; margin-top: 5px; }
            .footer-meta { font-size: 10px; color: #5A6B7F; text-align: right; margin-top: 30px; border-top: 1px solid #DCE3EC; pt: 5px; }
          </style>
        </head>
        <body>
          <h1>MONTHLY BUSINESS PERFORMANCE REPORT</h1>
          <div class="subtitle">${escapeHtml(settings.shopName)} · Period: ${escapeHtml(MONTH_NAMES[monthlyReportMonth - 1])} ${monthlyReportYear}</div>
          
          <div class="shop-info">
            <strong>Shop Name:</strong> ${escapeHtml(settings.shopName)}<br/>
            <strong>Address:</strong> ${escapeHtml(settings.shopAddress)}<br/>
            <strong>GSTIN:</strong> ${escapeHtml(settings.gstin || 'N/A')} | <strong>Selected Period:</strong> ${escapeHtml(MONTH_NAMES[monthlyReportMonth - 1])} ${monthlyReportYear}
          </div>

          <div class="grid">
            <div class="card">
              <div class="card-label">Total Monthly Sales</div>
              <div class="card-value">${formatCurrency(monthlyBusinessData.totalMonthlySales, sym)}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Bill Count</div>
              <div class="card-value">${monthlyBusinessData.totalBillCount} bills</div>
            </div>
            <div class="card">
              <div class="card-label">Total Paid Invoice Value</div>
              <div class="card-value">${formatCurrency(monthlyBusinessData.totalPaidInvoiceValue, sym)}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Monthly Expenses</div>
              <div class="card-value">${formatCurrency(monthlyBusinessData.totalMonthlyExpenses, sym)}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Sales Incentives</div>
              <div class="card-value">${formatCurrency(monthlyBusinessData.totalSalesIncentives, sym)}</div>
            </div>
            <div class="card">
              <div class="card-label">Sales Representative Count</div>
              <div class="card-value">${monthlyBusinessData.salesRepresentativeCount} active reps</div>
            </div>
            <div class="card">
              <div class="card-label">Highest Sales Day</div>
              <div class="card-value">${formatLongDate(monthlyBusinessData.highestSalesDay.date)} (${formatCurrency(monthlyBusinessData.highestSalesDay.sales, sym)})</div>
            </div>
            <div class="card">
              <div class="card-label">Lowest Sales Day</div>
              <div class="card-value">${formatLongDate(monthlyBusinessData.lowestSalesDay.date)} (${formatCurrency(monthlyBusinessData.lowestSalesDay.sales, sym)})</div>
            </div>
          </div>

          <div class="footer-meta">
            Generated on: ${nowStr}
          </div>

          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  return (
    <div className="h-full flex flex-col gap-1.5">
      {/* Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {activeSubReport !== 'overview' && (
            <button
              type="button"
              onClick={() => setActiveSubReport('overview')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}
          <div>
            <h2 className="text-base font-bold text-[#173B57]">
              {activeSubReport === 'overview'
                ? 'Reports & Analytics'
                : activeSubReport === 'accounts'
                ? 'ACCOUNTS REPORT'
                : activeSubReport === 'daily'
                ? 'DAILY REPORT FILES'
                : activeSubReport === 'sales_report'
                ? 'MONTHLY SALES OVERVIEW'
                : activeSubReport === 'rep_report'
                ? 'SALES REPRESENTATIVE-WISE REPORT'
                : 'MONTHLY BUSINESS PERFORMANCE'}
            </h2>
            <p className="text-[11px] font-normal text-[#5A6B7F]">
              {activeSubReport === 'overview'
                ? 'Select a report module below to view detailed analytics and financial records.'
                : `Viewing metrics for ${formatDateDDMMYYYY(dateFrom)} to ${formatDateDDMMYYYY(dateTo)}.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSubReport === 'sales_report' ? (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={salesReportMonth}
                onChange={(e) => setSalesReportMonth(Number(e.target.value))}
                className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 font-semibold text-[#173B57]"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={idx + 1} value={idx + 1}>{m}</option>
                ))}
              </select>
              <select
                value={salesReportYear}
                onChange={(e) => setSalesReportYear(Number(e.target.value))}
                className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 font-semibold text-[#173B57]"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={downloadMonthlySalesPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1f6397]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          ) : activeSubReport === 'rep_report' ? (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={repDateFrom}
                onChange={(e) => setRepDateFrom(e.target.value)}
                className="font-mono rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-[#263445]"
              />
              <span className="text-[#5A6B7F]">to</span>
              <input
                type="date"
                value={repDateTo}
                onChange={(e) => setRepDateTo(e.target.value)}
                className="font-mono rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-[#263445]"
              />
              <button
                type="button"
                onClick={downloadRepReportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1f6397]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          ) : activeSubReport === 'monthly' ? (
            <button
              type="button"
              onClick={downloadMonthlyBusinessPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1f6397]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => onDateRangeChange(e.target.value, dateTo)}
                className="font-mono text-[#263445] focus:outline-none"
              />
              <span className="text-[#5A6B7F]">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => onDateRangeChange(dateFrom, e.target.value)}
                className="font-mono text-[#263445] focus:outline-none"
              />
            </div>
          )}

          {canExport && activeSubReport === 'overview' && (
            <button
              type="button"
              onClick={exportCSV}
              disabled={!report}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download CSV</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="flex-1 bg-white rounded-xl border border-[#DCE3EC] p-8 flex items-center justify-center text-xs text-[#5A6B7F]">
          Generating analytics...
        </div>
      ) : activeSubReport === 'overview' ? (
        /* Gross vs Returns vs Net Sales Strip + 5 Navigation Cards Dashboard */
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-1">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
            <div className="rounded-xl border border-[#DCE3EC] bg-white px-4 py-3 shadow-xs">
              <div className="text-[11px] font-semibold text-[#5A6B7F]">Gross Sales</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#173B57]">
                {formatCurrency(grossSalesVal, sym)}
              </div>
              <div className="text-[10px] text-[#5A6B7F] tabular-nums">{totalBillsCount} bills</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 px-4 py-3 shadow-xs">
              <div className="text-[11px] font-semibold text-amber-800">Product Returns</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-amber-800">
                -{formatCurrency(productReturnsVal, sym)}
              </div>
              <div className="text-[10px] text-amber-700 tabular-nums">
                Adj: {formatCurrency(report.adjustedReturnsAmount ?? 0, sym)} · Sep:{' '}
                {formatCurrency(report.separateReturnsAmount ?? 0, sym)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 px-4 py-3 shadow-xs">
              <div className="text-[11px] font-semibold text-rose-800">Cash Refunds (No Product)</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-rose-700">
                -{formatCurrency(cashRefundsVal, sym)}
              </div>
              <div className="text-[10px] text-rose-700">Zero stock impact</div>
            </div>
            <div className="rounded-xl border border-[#2878B5]/40 bg-[#EAF3FA]/60 px-4 py-3 shadow-xs">
              <div className="text-[11px] font-semibold text-[#173B57]">Net Sales Revenue</div>
              <div className="mt-1 text-lg font-extrabold tabular-nums text-[#2878B5]">
                {formatCurrency(totalSalesVal, sym)}
              </div>
              <div className="text-[10px] text-[#5A6B7F]">Gross minus all returns/refunds</div>
            </div>
          </div>

          {/* Interconnected Store Values: Inventory Valuation, Stock Alerts, Supplier Payables & Basket Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => canInventory && onNavigate?.('inventory')}
              disabled={!canInventory || !onNavigate}
              className="text-left rounded-xl border border-[#DCE3EC] bg-white px-4 py-2.5 shadow-xs hover:border-[#2878B5] transition-colors disabled:cursor-default"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#5A6B7F]">
                <span>Live Stock Retail Value</span>
                <Package className="h-3.5 w-3.5 text-[#2878B5]" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.inventoryValuation.totalRetailValue, sym)}
              </div>
              <div className="text-[10px] text-[#5A6B7F] tabular-nums">
                {report.inventoryValuation.totalSkus} SKUs · {report.inventoryValuation.totalUnits} units in stock
              </div>
            </button>

            <button
              type="button"
              onClick={() => canInventory && onOpenLowStockInventory?.()}
              disabled={!canInventory || !onOpenLowStockInventory}
              className="text-left rounded-xl border border-orange-200 bg-orange-50/40 px-4 py-2.5 shadow-xs hover:border-orange-400 transition-colors disabled:cursor-default"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-orange-800">
                <span>Stock Alerts</span>
                <AlertTriangle className="h-3.5 w-3.5 text-orange-600" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-orange-700">
                {report.inventoryValuation.lowStockCount} Low / {report.inventoryValuation.outOfStockCount} Out
              </div>
              <div className="text-[10px] text-orange-700">
                Click to inspect low-stock garments
              </div>
            </button>

            <button
              type="button"
              onClick={() => canInvoices && onNavigate?.('invoices')}
              disabled={!canInvoices || !onNavigate}
              className="text-left rounded-xl border border-[#DCE3EC] bg-white px-4 py-2.5 shadow-xs hover:border-[#2878B5] transition-colors disabled:cursor-default"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#5A6B7F]">
                <span>Supplier Payables Pending</span>
                <Receipt className="h-3.5 w-3.5 text-[#2878B5]" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.payablesSummary.pendingAmount, sym)}
              </div>
              <div className="text-[10px] text-[#5A6B7F] tabular-nums">
                Paid: {formatCurrency(report.payablesSummary.paidAmount, sym)} ({report.payablesSummary.totalInvoices} invoices)
              </div>
            </button>

            <button
              type="button"
              onClick={() => canSales && onOpenSalesForDate(dateTo)}
              disabled={!canSales}
              className="text-left rounded-xl border border-[#DCE3EC] bg-white px-4 py-2.5 shadow-xs hover:border-[#2878B5] transition-colors disabled:cursor-default"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#5A6B7F]">
                <span>Average Bill &amp; Items Sold</span>
                <TrendingUp className="h-3.5 w-3.5 text-[#2878B5]" />
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.averageBillValue, sym)}
              </div>
              <div className="text-[10px] text-[#5A6B7F] tabular-nums">
                {report.totalItemsSold} net units sold · Open {formatDateDDMMYYYY(dateTo)} sales
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            {
              key: 'accounts' as SubReportType,
              title: 'Accounts Report',
              desc: 'Cash reconciliation, opening/closing balance, sales rep summary, and denomination calculator.',
              icon: Calculator,
              color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            },
            {
              key: 'daily' as SubReportType,
              title: 'Daily Report',
              desc: 'Day-by-day account files, daily accounts history, view, PDF export, and editing.',
              icon: Calendar,
              color: 'bg-blue-50 text-blue-700 border-blue-200',
            },
            {
              key: 'sales_report' as SubReportType,
              title: 'Sales Report',
              desc: 'Monthly sales overview with payment split (Cash, UPI, Card), expenses, and net sales.',
              icon: TrendingUp,
              color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
            },
            {
              key: 'rep_report' as SubReportType,
              title: 'Sales Representative-Wise Report',
              desc: 'Cashier billing performance, revenue totals, incentive percentages, and summary.',
              icon: Users,
              color: 'bg-amber-50 text-amber-700 border-amber-200',
            },
            {
              key: 'monthly' as SubReportType,
              title: 'Monthly Report',
              desc: 'Aggregated monthly business performance, paid invoices, highest/lowest sales days, and summaries.',
              icon: BarChart3,
              color: 'bg-purple-50 text-purple-700 border-purple-200',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveSubReport(card.key)}
                className="group flex flex-col justify-between text-left rounded-xl border border-[#DCE3EC] bg-white p-5 shadow-sm hover:border-[#2878B5] hover:shadow-md transition-all cursor-pointer"
              >
                <div>
                  <div className={`inline-flex h-12 w-12 items-center justify-center rounded-xl border mb-3 ${card.color}`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-bold text-[#173B57] group-hover:text-[#2878B5] transition-colors">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-[#5A6B7F] leading-snug">{card.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#EEF2F6] flex items-center justify-between text-xs font-semibold text-[#2878B5]">
                  <span>Open Report</span>
                  <span className="group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </button>
            );
          })}
          </div>
        </div>
      ) : activeSubReport === 'accounts' ? (
        /* Accounts Report Page */
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto">
          <div className="text-center py-1">
            <h1 className="text-lg font-extrabold tracking-tight text-[#173B57]">ACCOUNTS REPORT</h1>
            <p className="text-xs text-[#5A6B7F]">
              Financial reconciliation &amp; cash denomination audit for {formatLongDate(dateFrom)}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
            <div className="lg:col-span-7 flex flex-col gap-2">
              <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-3">
                <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider border-b border-[#EEF2F6] pb-1.5">
                  Accounts Summary
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Opening Balance ({sym})</label>
                    <input
                      type="number"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 font-semibold text-[#173B57]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Gross Sales ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-3 py-1.5 font-semibold text-[#173B57] tabular-nums">
                      {formatCurrency(grossSalesVal, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Product Returns / Cash Refunds ({sym})</label>
                    <div className="w-full rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-1.5 font-semibold text-rose-700 tabular-nums">
                      -{formatCurrency(productReturnsVal + cashRefundsVal, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Net Sales ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-3 py-1.5 font-bold text-[#173B57] tabular-nums">
                      {formatCurrency(totalSalesVal, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Net Cash Sales ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-3 py-1.5 font-bold text-[#173B57]">
                      {formatCurrency(totalCashSales, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Net UPI Sales ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-3 py-1.5 font-bold text-[#173B57]">
                      {formatCurrency(totalUpiSales, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Net Card Sales ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-3 py-1.5 font-bold text-[#173B57]">
                      {formatCurrency(totalCardSales, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Expenses ({sym})</label>
                    <input
                      type="number"
                      value={expenses}
                      onChange={(e) => setExpenses(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 font-semibold text-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">In-Hand Cash (Calculated) ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-3 py-1.5 font-bold text-[#2878B5]">
                      {formatCurrency(inHandCashTotal, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Closing Balance ({sym})</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-3 py-1.5 font-bold text-[#173B57]">
                      {formatCurrency(closingBalance, sym)}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Total Number of Bills</label>
                    <div className="w-full rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-3 py-1.5 font-bold text-[#263445]">
                      {totalBillsCount} bills
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-[#5A6B7F]">Difference Amount ({sym})</label>
                    <div className={`w-full rounded-lg border px-3 py-1.5 font-bold ${differenceAmount === 0 ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                      {formatCurrency(differenceAmount, sym)} ({differenceAmount > 0 ? 'Excess' : differenceAmount < 0 ? 'Shortage' : 'Balanced'})
                    </div>
                  </div>
                </div>
              </div>

              {/* Sales Representative-Wise Summary Table */}
              <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-2">
                <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                  Sales Representative Performance
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] font-semibold text-[#173B57]">
                        <th className="py-2 px-3 w-12">#</th>
                        <th className="py-2 px-3">Sales Representative Name</th>
                        <th className="py-2 px-3 text-center">Total Bills</th>
                        <th className="py-2 px-3 text-right">Total Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6]">
                      {report.salesByRep.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-[#5A6B7F]">No sales records for this date.</td>
                        </tr>
                      ) : (
                        report.salesByRep.map((rep, idx) => (
                          <tr key={idx} className="hover:bg-[#F5F7FA]">
                            <td className="py-2 px-3 text-[#5A6B7F]">{idx + 1}</td>
                            <td className="py-2 px-3 font-medium text-[#263445]">{rep.salesRepName}</td>
                            <td className="py-2 px-3 text-center tabular-nums">{rep.billsCount}</td>
                            <td className="py-2 px-3 text-right font-semibold tabular-nums text-[#173B57]">
                              {formatCurrency(rep.totalRevenue, sym)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right Section: In-Hand Cash Denomination Calculator */}
            <div className="lg:col-span-5 flex flex-col gap-2">
              <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-1.5">
                  <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                    In-Hand Cash Calculator
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDenomCounts({ 500: '', 200: '', 100: '', 50: '', 20: '', 10: '', 5: '', 2: '', 1: '' })
                    }
                    className="text-[11px] text-[#2878B5] hover:underline font-semibold"
                  >
                    Reset Counts
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold text-[#5A6B7F] px-1">
                    <span className="col-span-3">Denom</span>
                    <span className="col-span-4 text-center">Count</span>
                    <span className="col-span-5 text-right">Total ({sym})</span>
                  </div>

                  {DENOMINATIONS.map((val) => {
                    const count = Number(denomCounts[val]) || 0;
                    const lineTotal = val * count;
                    return (
                      <div key={val} className="grid grid-cols-12 gap-2 items-center text-xs">
                        <div className="col-span-3 font-mono font-bold text-[#173B57]">
                          ₹{val}
                        </div>
                        <div className="col-span-4">
                          <input
                            type="number"
                            min={0}
                            value={denomCounts[val]}
                            onChange={(e) =>
                              setDenomCounts((prev) => ({ ...prev, [val]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-center font-semibold text-[#263445]"
                          />
                        </div>
                        <div className="col-span-5 text-right font-mono font-semibold text-[#173B57] tabular-nums">
                          {formatCurrency(lineTotal, sym)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[#EEF2F6] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#173B57]">Overall In-Hand Cash:</span>
                  <span className="text-base font-extrabold text-[#2878B5] tabular-nums">
                    {formatCurrency(inHandCashTotal, sym)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                {accountsSavedMsg && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-700">
                    {accountsSavedMsg}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleSaveActiveAccounts}
                    disabled={accountsSaving}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173B57] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#102b40] transition-colors shadow-xs disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    <span>{accountsSaving ? 'Saving...' : 'Save Entry'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={downloadAccountsPdf}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors shadow-xs"
                  >
                    <FileText className="h-4 w-4" />
                    <span>Download PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={sendWhatsAppReport}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-green-700 transition-colors shadow-xs"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>WhatsApp</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : activeSubReport === 'daily' ? (
        /* Daily Report Files Page */
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
              <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                Daily Accounts History (Descending Chronological Order)
              </h3>
              <span className="text-xs text-[#5A6B7F]">
                Showing date range: {formatDateDDMMYYYY(dateFrom)} to {formatDateDDMMYYYY(dateTo)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] font-semibold text-[#173B57]">
                    <th className="py-2.5 px-3 w-12">#</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Total Sales Value</th>
                    <th className="py-2.5 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {(() => {
                    const datesList: string[] = [];
                    let curr = dateTo;
                    while (curr >= dateFrom && datesList.length < 100) {
                      datesList.push(curr);
                      curr = shiftLocalDaysISO(-1, curr);
                    }
                    const salesMap = new Map<string, number>();
                    if (report && report.dailySales) {
                      for (const ds of report.dailySales) {
                        salesMap.set(ds.date, ds.revenue);
                      }
                    }

                    return datesList.map((dtStr, idx) => {
                      const salesVal = salesMap.get(dtStr) || 0;
                      const isCurrentOrPrev = dtStr === todayISO || dtStr === shiftLocalDaysISO(-1, todayISO);
                      return (
                        <tr key={dtStr} className="hover:bg-[#F5F7FA]">
                          <td className="py-2.5 px-3 text-[#5A6B7F]">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-medium text-[#173B57]">{formatLongDate(dtStr)}</td>
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[#173B57]">
                            {canSales ? (
                              <button
                                type="button"
                                onClick={() => onOpenSalesForDate(dtStr)}
                                className="hover:text-[#2878B5] hover:underline"
                                title="Open Sales History for this date"
                              >
                                {formatCurrency(salesVal, sym)}
                              </button>
                            ) : (
                              formatCurrency(salesVal, sym)
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDateRangeChange(dtStr, dtStr);
                                setActiveSubReport('accounts');
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#EAF3FA] px-2 py-1 text-[11px] font-semibold text-[#2878B5] hover:bg-[#d8eaf8]"
                              title="View Accounts"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadDailyPdf(dtStr)}
                              className="inline-flex items-center gap-1 rounded bg-[#EAF3FA] px-2 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                              title="Download PDF"
                            >
                              <FileText className="h-3 w-3" />
                              <span>PDF</span>
                            </button>
                            {isCurrentOrPrev && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalDate(dtStr);
                                  const ov = dailyAccounts[dtStr];
                                  setEditOpening(ov ? String(ov.openingBalance) : '0');
                                  setEditExpenses(ov ? String(ov.expenses) : '0');
                                  setEditDenoms(ov ? { ...emptyDenoms(), ...(ov.denoms || {}) } : emptyDenoms());
                                }}
                                className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
                                title="Edit daily account entry (Current or Previous date only)"
                              >
                                <Edit2 className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeSubReport === 'sales_report' ? (
        /* Monthly Sales Overview Page */
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
              <div>
                <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                  Monthly Sales Overview ({MONTH_NAMES[salesReportMonth - 1]} {salesReportYear})
                </h3>
                <p className="text-[11px] text-[#5A6B7F]">Day-by-day ascending chronological sales breakdown with payment modes and fixed monthly totals.</p>
              </div>
              <button
                type="button"
                onClick={downloadMonthlySalesPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF Report</span>
              </button>
            </div>

            <div className="overflow-x-auto max-h-[calc(100vh-280px)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#EAF3FA] z-10">
                  <tr className="border-b border-[#DCE3EC] font-semibold text-[#173B57]">
                    <th className="py-2.5 px-3 w-12">#</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Total Sales</th>
                    <th className="py-2.5 px-3 text-right">Cash</th>
                    <th className="py-2.5 px-3 text-right">UPI</th>
                    <th className="py-2.5 px-3 text-right">Card</th>
                    <th className="py-2.5 px-3 text-right">Expenses</th>
                    <th className="py-2.5 px-3 text-right">Net Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {monthlySalesDays.map((row, idx) => (
                    <tr key={row.dateISO} className="hover:bg-[#F5F7FA]">
                      <td className="py-2.5 px-3 text-[#5A6B7F]">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-medium text-[#173B57]">{row.dayNum} {MONTH_NAMES[salesReportMonth - 1]} {salesReportYear}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[#173B57]">{formatCurrency(row.totalSales, sym)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#5A6B7F]">{formatCurrency(row.cash, sym)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#5A6B7F]">{formatCurrency(row.upi, sym)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#5A6B7F]">{formatCurrency(row.card, sym)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-red-600">{formatCurrency(row.expenses, sym)}</td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[#173B57]">{formatCurrency(row.net, sym)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Fixed non-scrollable Overall Total Footer */}
            <div className="bg-[#EAF3FA] rounded-lg border border-[#DCE3EC] p-3 flex flex-wrap items-center justify-between text-xs font-bold text-[#173B57]">
              <span>Overall Total ({MONTH_NAMES[salesReportMonth - 1]} {salesReportYear}):</span>
              <div className="flex flex-wrap gap-4 text-right">
                <span>Sales: {formatCurrency(monthlySalesTotals.totalSales, sym)}</span>
                <span>Cash: {formatCurrency(monthlySalesTotals.cash, sym)}</span>
                <span>UPI: {formatCurrency(monthlySalesTotals.upi, sym)}</span>
                <span>Card: {formatCurrency(monthlySalesTotals.card, sym)}</span>
                <span>Expenses: {formatCurrency(monthlySalesTotals.expenses, sym)}</span>
                <span className="text-[#2878B5]">Net: {formatCurrency(monthlySalesTotals.net, sym)}</span>
              </div>
            </div>
          </div>
        </div>
      ) : activeSubReport === 'rep_report' ? (
        /* Sales Representative-Wise Report Page */
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
              <div>
                <h3 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                  Sales Representative Performance &amp; Incentives
                </h3>
                <p className="text-[11px] text-[#5A6B7F]">Configure incentive percentages and view total sales revenue and incentive values.</p>
              </div>
              <button
                type="button"
                onClick={downloadRepReportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] font-semibold text-[#173B57]">
                    <th className="py-2.5 px-3 w-12">#</th>
                    <th className="py-2.5 px-3">Sales Rep ID</th>
                    <th className="py-2.5 px-3">Sales Representative Name</th>
                    <th className="py-2.5 px-3 text-center">Total Bill Count</th>
                    <th className="py-2.5 px-3 text-right">Total Sales Amount</th>
                    <th className="py-2.5 px-3 text-right">Incentive %</th>
                    <th className="py-2.5 px-3 text-right">Incentive Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {repPerformanceRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#5A6B7F]">No sales representative records found for this period.</td>
                    </tr>
                  ) : (
                    repPerformanceRows.map((row) => (
                      <tr key={row.repId} className="hover:bg-[#F5F7FA]">
                        <td className="py-2.5 px-3 text-[#5A6B7F]">{row.serial}</td>
                        <td className="py-2.5 px-3 font-mono text-[#5A6B7F]">{row.repId}</td>
                        <td className="py-2.5 px-3 font-bold text-[#173B57]">{row.repName}</td>
                        <td className="py-2.5 px-3 text-center tabular-nums">{row.billsCount}</td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[#173B57]">{formatCurrency(row.totalRevenue, sym)}</td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            value={row.percentage}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              setRepIncentives((prev) => ({ ...prev, [row.repName]: val }));
                            }}
                            className="w-16 rounded border border-[#DCE3EC] bg-white px-2 py-0.5 text-right font-semibold text-[#173B57]"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold tabular-nums text-[#2878B5]">{formatCurrency(row.incentiveValue, sym)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Overall Incentive Summary */}
            <div className="bg-[#EAF3FA] rounded-lg border border-[#DCE3EC] p-3 flex items-center justify-between text-xs font-bold text-[#173B57]">
              <span>Overall Incentive Summary (All Reps):</span>
              <span className="text-sm font-extrabold text-[#2878B5]">{formatCurrency(totalRepIncentives, sym)}</span>
            </div>
          </div>
        </div>
      ) : activeSubReport === 'monthly' ? (
        /* Monthly Report Page (Monthly Business Performance) */
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto">
          {/* Compact horizontal navigation bar titled MONTHS */}
          <div className="bg-white rounded-xl border border-[#DCE3EC] p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#173B57] uppercase tracking-wider shrink-0">MONTHS:</span>
              <select
                value={monthlyReportYear}
                onChange={(e) => setMonthlyReportYear(Number(e.target.value))}
                className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-bold text-[#173B57]"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {MONTH_NAMES.map((mName, idx) => {
                const mNum = idx + 1;
                const isSelected = monthlyReportMonth === mNum;
                return (
                  <button
                    key={mNum}
                    type="button"
                    onClick={() => setMonthlyReportMonth(mNum)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isSelected
                        ? 'bg-[#2878B5] text-white shadow-xs'
                        : 'bg-[#F5F7FA] text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57]'
                    }`}
                  >
                    {mName.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Business Summary Cards */}
          <div className="bg-white rounded-xl border border-[#DCE3EC] p-4 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#173B57]">
                  Monthly Business Performance ({MONTH_NAMES[monthlyReportMonth - 1]} {monthlyReportYear})
                </h3>
                <p className="text-xs text-[#5A6B7F]">Consolidated summary metrics automatically calculated from bills, invoices, and accounts records.</p>
              </div>
              <button
                type="button"
                onClick={downloadMonthlyBusinessPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#DCE3EC] bg-[#EAF3FA]/60 p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Total Monthly Sales</span>
                <div className="text-xl font-extrabold text-[#173B57] tabular-nums">
                  {formatCurrency(monthlyBusinessData.totalMonthlySales, sym)}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Total Bill Count</span>
                <div className="text-xl font-extrabold text-[#2878B5] tabular-nums">
                  {monthlyBusinessData.totalBillCount} bills
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Total Paid Invoice Value</span>
                <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
                  {formatCurrency(monthlyBusinessData.totalPaidInvoiceValue, sym)}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Total Monthly Expenses</span>
                <div className="text-xl font-extrabold text-red-600 tabular-nums">
                  {formatCurrency(monthlyBusinessData.totalMonthlyExpenses, sym)}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Total Sales Incentives</span>
                <div className="text-xl font-extrabold text-[#173B57] tabular-nums">
                  {formatCurrency(monthlyBusinessData.totalSalesIncentives, sym)}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Sales Representative Count</span>
                <div className="text-xl font-extrabold text-[#2878B5] tabular-nums">
                  {monthlyBusinessData.salesRepresentativeCount} active reps
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Highest Sales Day</span>
                <div className="text-sm font-bold text-[#173B57]">
                  {formatLongDate(monthlyBusinessData.highestSalesDay.date)}
                </div>
                <div className="text-xs font-semibold text-[#2878B5] tabular-nums">
                  {formatCurrency(monthlyBusinessData.highestSalesDay.sales, sym)} ({monthlyBusinessData.highestSalesDay.bills} bills)
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 space-y-1">
                <span className="text-[11px] font-bold text-[#5A6B7F] uppercase tracking-wider">Lowest Sales Day</span>
                <div className="text-sm font-bold text-[#173B57]">
                  {formatLongDate(monthlyBusinessData.lowestSalesDay.date)}
                </div>
                <div className="text-xs font-semibold text-amber-700 tabular-nums">
                  {formatCurrency(monthlyBusinessData.lowestSalesDay.sales, sym)} ({monthlyBusinessData.lowestSalesDay.bills} bills)
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Edit Daily Account Modal (Current or Previous date only) */}
      {modalDate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
              <h3 className="text-sm font-bold text-[#173B57]">
                Edit Daily Accounts for {formatLongDate(modalDate)}
              </h3>
              <button
                type="button"
                onClick={() => setModalDate(null)}
                className="text-xs font-semibold text-[#5A6B7F] hover:text-[#173B57]"
              >
                ✕ Close
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="block font-medium text-[#5A6B7F]">Opening Balance ({sym})</label>
                <input
                  type="number"
                  value={editOpening}
                  onChange={(e) => setEditOpening(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 font-semibold text-[#173B57]"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-[#5A6B7F]">Expenses ({sym})</label>
                <input
                  type="number"
                  value={editExpenses}
                  onChange={(e) => setEditExpenses(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 font-semibold text-red-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EEF2F6]">
              <button
                type="button"
                onClick={() => setModalDate(null)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-xs font-semibold text-[#5A6B7F] hover:bg-[#F5F7FA]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={modalSaving}
                onClick={async () => {
                  if (!modalDate) return;
                  const opNum = Number(editOpening) || 0;
                  const expNum = Number(editExpenses) || 0;
                  setModalSaving(true);
                  setError('');
                  try {
                    await saveDailyAccountRecord(modalDate, opNum, expNum, editDenoms);
                    setModalDate(null);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to save daily account entry.');
                  } finally {
                    setModalSaving(false);
                  }
                }}
                className="rounded-lg bg-[#2878B5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-50"
              >
                {modalSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
