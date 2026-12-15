import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, shiftLocalDaysISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type { AuthUser, ReportsData, StoreSettings } from '../types.ts';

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
}

export function ReportsPage({
  token,
  user,
  settings,
  todayISO,
  selectedDate,
  dateFrom,
  dateTo,
  onDateRangeChange,
  onOpenSalesForDate,
}: ReportsPageProps) {
  const [report, setReport] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const sym = settings.currencySymbol;
  const canExport = hasPermission(user, 'exportReports');
  const canSales = hasPermission(user, 'sales');

  async function loadReport() {
    setLoading(true);
    setError('');
    try {
      const res = await apiService.reports.get(token, dateFrom, dateTo);
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [token, dateFrom, dateTo]);

  function applyPreset(days: number) {
    const start = shiftLocalDaysISO(-(days - 1), todayISO);
    onDateRangeChange(start, todayISO);
  }

  function exportCSV() {
    if (!report) return;
    const rows: string[] = [
      'Section,Label,Count,Amount',
      `Summary,Total Revenue,${report.totalBills},${report.totalRevenue.toFixed(2)}`,
      `Summary,Average Bill Value,${report.totalBills},${report.averageBillValue.toFixed(2)}`,
      `Payment,Cash,,${report.paymentBreakdown.Cash.toFixed(2)}`,
      `Payment,UPI,,${report.paymentBreakdown.UPI.toFixed(2)}`,
      `Payment,Card,,${report.paymentBreakdown.Card.toFixed(2)}`,
      ...report.salesByRep.map(
        (r) => `Sales Rep,"${r.salesRepName}",${r.billsCount},${r.totalRevenue.toFixed(2)}`
      ),
      ...report.topProducts.map(
        (p) => `Top Product,"${p.productName} (${p.barcode})",${p.qtySold},${p.revenue.toFixed(2)}`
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

  const maxDailyRevenue = report
    ? Math.max(1, ...report.dailySales.map((d) => d.revenue))
    : 1;

  return (
    <div className="h-full flex flex-col gap-1.5">
      {/* Header & Controls */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#173B57]">Store Reports & Analytics</h2>
          <p className="text-[11px] font-normal text-[#5A6B7F]">
            Sales trends, payment mode split, representative performance, and stock valuation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#EAF3FA] p-0.5">
            {([
              { days: 1, label: 'Today' },
              { days: 7, label: '7 Days' },
              { days: 30, label: '30 Days' },
            ] as const).map((preset) => {
              const expectedFrom = shiftLocalDaysISO(-(preset.days - 1), todayISO);
              const isPresetActive = dateFrom === expectedFrom && dateTo === todayISO;
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => applyPreset(preset.days)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                    isPresetActive
                      ? 'bg-[#2878B5] text-white shadow-xs'
                      : 'text-[#173B57] hover:bg-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            {selectedDate && selectedDate !== todayISO && (
              <button
                type="button"
                onClick={() => onDateRangeChange(selectedDate, selectedDate)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                  dateFrom === selectedDate && dateTo === selectedDate
                    ? 'bg-[#2878B5] text-white shadow-xs'
                    : 'text-[#2878B5] hover:bg-white'
                }`}
                title="Match active Sales History / Invoice filter date"
              >
                {formatDateDDMMYYYY(selectedDate)}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateRangeChange(e.target.value, dateTo)}
              className="font-mono text-[#263445] focus:outline-none"
              aria-label="Start date"
            />
            <span className="text-[#5A6B7F]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateRangeChange(dateFrom, e.target.value)}
              className="font-mono text-[#263445] focus:outline-none"
              aria-label="End date"
            />
          </div>

          {canExport && (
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
      ) : (
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-y-auto">
          {/* KPI Strip */}
          <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-[#5A6B7F]">Total Period Revenue</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.totalRevenue, sym)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A6B7F]">
                {formatDateDDMMYYYY(report.dateFrom)} – {formatDateDDMMYYYY(report.dateTo)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-[#5A6B7F]">Total Bills & Items Sold</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#2878B5]">
                {report.totalBills} bills
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A6B7F] tabular-nums">
                {report.totalItemsSold} units · Avg {formatCurrency(report.averageBillValue, sym)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-[#5A6B7F]">Inventory Valuation (Retail)</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.inventoryValuation.totalRetailValue, sym)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A6B7F] tabular-nums">
                Cost: {formatCurrency(report.inventoryValuation.totalPurchaseValue, sym)} ·{' '}
                {report.inventoryValuation.totalUnits} units
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-[#5A6B7F]">Supplier Payables Due</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#173B57]">
                {formatCurrency(report.payablesSummary.pendingAmount, sym)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5A6B7F] tabular-nums">
                Paid: {formatCurrency(report.payablesSummary.paidAmount, sym)} across{' '}
                {report.payablesSummary.totalInvoices} invoices
              </div>
            </div>
          </div>

          {/* Daily Sales & Payment Split */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-1.5">
            <div className="lg:col-span-2 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 flex flex-col">
              <h3 className="text-xs font-bold text-[#173B57] mb-2">Daily Sales Breakdown</h3>
              {report.dailySales.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#5A6B7F]">
                  No completed sales recorded within this date range.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {report.dailySales.map((day) => {
                    const pct = Math.max(4, Math.round((day.revenue / maxDailyRevenue) * 100));
                    return canSales ? (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => onOpenSalesForDate(day.date)}
                        title={`View bills for ${formatDateDDMMYYYY(day.date)} in Sales History`}
                        className="w-full grid grid-cols-12 items-center gap-2 text-[11px] rounded-md px-1 py-0.5 hover:bg-[#EAF3FA]/70 transition-colors text-left"
                      >
                        <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-[#2878B5] underline-offset-2 hover:underline">
                          {formatDateDDMMYYYY(day.date)}
                        </div>
                        <div className="col-span-5 sm:col-span-7">
                          <div className="h-2.5 w-full rounded-full bg-[#EAF3FA] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#173B57]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="col-span-4 sm:col-span-3 text-right tabular-nums font-semibold text-[#173B57]">
                          {formatCurrency(day.revenue, sym)} ({day.bills})
                        </div>
                      </button>
                    ) : (
                      <div key={day.date} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                        <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-[#5A6B7F]">
                          {formatDateDDMMYYYY(day.date)}
                        </div>
                        <div className="col-span-5 sm:col-span-7">
                          <div className="h-2.5 w-full rounded-full bg-[#EAF3FA] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#173B57]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="col-span-4 sm:col-span-3 text-right tabular-nums font-semibold text-[#173B57]">
                          {formatCurrency(day.revenue, sym)} ({day.bills})
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-[#173B57] mb-2">Payment Mode Totals</h3>
                <div className="space-y-2 text-xs">
                  {(['Cash', 'UPI', 'Card'] as const).map((mode) => {
                    const val = report.paymentBreakdown[mode] || 0;
                    const pct =
                      report.totalRevenue > 0 ? Math.round((val / report.totalRevenue) * 100) : 0;
                    return (
                      <div key={mode}>
                        <div className="flex justify-between text-[11px] mb-0.5">
                          <span className="font-medium text-[#263445]">{mode}</span>
                          <span className="tabular-nums font-semibold text-[#173B57]">
                            {formatCurrency(val, sym)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#EAF3FA] overflow-hidden">
                          <div className="h-full bg-[#2878B5] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#DCE3EC] pt-2.5">
                <h3 className="text-xs font-bold text-[#173B57] mb-1.5">Stock Health</h3>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded-lg bg-[#F5F7FA] px-2.5 py-1.5">
                    <div className="text-[#5A6B7F]">Total SKUs</div>
                    <div className="tabular-nums font-bold text-[#173B57]">
                      {report.inventoryValuation.totalSkus}
                    </div>
                  </div>
                  <div className="rounded-lg bg-orange-50 px-2.5 py-1.5">
                    <div className="text-orange-600">Low Stock</div>
                    <div className="tabular-nums font-bold text-orange-600">
                      {report.inventoryValuation.lowStockCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-red-50 px-2.5 py-1.5">
                    <div className="text-red-600">Out of Stock</div>
                    <div className="tabular-nums font-bold text-red-600">
                      {report.inventoryValuation.outOfStockCount}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Rep Performance & Top Products */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-1.5">
            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] flex flex-col min-h-0 overflow-hidden">
              <div className="shrink-0 border-b border-[#DCE3EC] px-3.5 py-2">
                <h3 className="text-xs font-bold text-[#173B57]">Sales Representative Performance</h3>
              </div>
              <div className="flex-1 overflow-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-[#EAF3FA] border-b border-[#DCE3EC] text-[11px] font-semibold text-[#173B57]">
                      <th className="py-2 px-3">Representative</th>
                      <th className="py-2 px-3 text-right">Bills</th>
                      <th className="py-2 px-3 text-right">Total Sales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {report.salesByRep.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-xs text-[#5A6B7F]">
                          No representative sales in this period.
                        </td>
                      </tr>
                    ) : (
                      report.salesByRep.map((rep) => (
                        <tr key={rep.salesRepName} className="hover:bg-[#F5F7FA]/80">
                          <td className="py-1.5 px-3 font-medium text-[#263445]">{rep.salesRepName}</td>
                          <td className="py-1.5 px-3 text-right tabular-nums text-[#5A6B7F]">
                            {rep.billsCount}
                          </td>
                          <td className="py-1.5 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                            {formatCurrency(rep.totalRevenue, sym)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] flex flex-col min-h-0 overflow-hidden">
              <div className="shrink-0 border-b border-[#DCE3EC] px-3.5 py-2">
                <h3 className="text-xs font-bold text-[#173B57]">Top Selling Clothing Items</h3>
              </div>
              <div className="flex-1 overflow-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-[#EAF3FA] border-b border-[#DCE3EC] text-[11px] font-semibold text-[#173B57]">
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Units Sold</th>
                      <th className="py-2 px-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {report.topProducts.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-xs text-[#5A6B7F]">
                          No item sales recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      report.topProducts.map((item) => (
                        <tr key={`${item.barcode}-${item.productName}`} className="hover:bg-[#F5F7FA]/80">
                          <td className="py-1.5 px-3">
                            <span className="font-medium text-[#263445]">{item.productName}</span>
                            <span className="ml-2 text-[11px] font-mono text-[#5A6B7F]">{item.barcode}</span>
                          </td>
                          <td className="py-1.5 px-3 text-right tabular-nums text-[#263445]">
                            {item.qtySold}
                          </td>
                          <td className="py-1.5 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                            {formatCurrency(item.revenue, sym)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
