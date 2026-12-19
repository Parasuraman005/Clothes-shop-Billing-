import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Edit3,
  Eye,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatTimeFromISO,
  parseDDMMYYYYToISO,
} from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type { AuthUser, Bill, PaymentMode, ReturnBill, StoreSettings } from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ThermalReceiptModal, ThermalReturnReceiptModal } from '../components/ThermalReceipt.tsx';

interface SalesHistoryPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  todayISO: string;
  selectedDate: string;
  showAllDates: boolean;
  onSelectDate: (isoDate: string) => void;
  onToggleShowAllDates: (showAll: boolean) => void;
  onOpenReportsForDate: (isoDate: string) => void;
  onSalesChanged: () => void;
}

export function SalesHistoryPage({
  token,
  user,
  settings,
  todayISO,
  selectedDate,
  showAllDates,
  onSelectDate,
  onToggleShowAllDates,
  onOpenReportsForDate,
  onSalesChanged,
}: SalesHistoryPageProps) {
  const [dateInputText, setDateInputText] = useState<string>(formatDateDDMMYYYY(selectedDate));
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'regular' | 'product_return' | 'cash_refund'>('all');

  const [bills, setBills] = useState<Bill[]>([]);
  const [returnsList, setReturnsList] = useState<ReturnBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewingBill, setViewingBill] = useState<Bill | null>(null);
  const [viewingReturn, setViewingReturn] = useState<ReturnBill | null>(null);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editCustomerAddress, setEditCustomerAddress] = useState('');
  const [editPaymentMode, setEditPaymentMode] = useState<PaymentMode>('Cash');
  const [editSaving, setEditSaving] = useState(false);

  const [printingBill, setPrintingBill] = useState<Bill | null>(null);
  const [printingReturn, setPrintingReturn] = useState<ReturnBill | null>(null);
  const [deletingBill, setDeletingBill] = useState<Bill | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sym = settings.currencySymbol;
  const canEditBills = hasPermission(user, 'editBills');
  const canDeleteBills = hasPermission(user, 'deleteBills');
  const canReports = hasPermission(user, 'reports');

  useEffect(() => {
    setDateInputText(formatDateDDMMYYYY(selectedDate));
  }, [selectedDate]);

  async function loadBills() {
    setLoading(true);
    setError('');
    try {
      const dateParam = !showAllDates && selectedDate ? selectedDate : undefined;
      const [billsRes, returnsRes] = await Promise.all([
        apiService.bills.list(token, { date: dateParam }),
        apiService.returns.list(token, { date: dateParam }),
      ]);
      setBills(billsRes.bills);
      setReturnsList(returnsRes.returns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sales history.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBills();
  }, [token, selectedDate, showAllDates]);

  function handleDDMMYYYYChange(val: string) {
    setDateInputText(val);
    const parsed = parseDDMMYYYYToISO(val);
    if (parsed) {
      onToggleShowAllDates(false);
      onSelectDate(parsed);
    }
  }

  function handleCalendarPickerChange(iso: string) {
    if (!iso) return;
    onToggleShowAllDates(false);
    onSelectDate(iso);
    setDateInputText(formatDateDDMMYYYY(iso));
  }

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.customerName.toLowerCase().includes(q) ||
        b.billNumber.toLowerCase().includes(q) ||
        b.customerPhone.toLowerCase().includes(q) ||
        b.salesRepName.toLowerCase().includes(q) ||
        b.items.some(
          (it) =>
            it.productName.toLowerCase().includes(q) ||
            it.barcode.toLowerCase().includes(q)
        ) ||
        (b.linkedReturns || []).some((lr) => lr.returnBillNumber.toLowerCase().includes(q))
    );
  }, [bills, searchQuery]);

  const filteredReturns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return returnsList;
    return returnsList.filter(
      (r) =>
        r.returnBillNumber.toLowerCase().includes(q) ||
        r.originalBillNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.salesRepName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.items.some(
          (it) =>
            it.productName.toLowerCase().includes(q) ||
            it.barcode.toLowerCase().includes(q) ||
            it.productCode.toLowerCase().includes(q)
        )
    );
  }, [returnsList, searchQuery]);

  type HistoryEntry =
    | { kind: 'bill'; timestamp: string; bill: Bill }
    | { kind: 'return'; timestamp: string; returnBill: ReturnBill };

  const unifiedEntries = useMemo<HistoryEntry[]>(() => {
    const list: HistoryEntry[] = [];
    if (typeFilter === 'all' || typeFilter === 'regular') {
      for (const bill of filteredBills) {
        list.push({ kind: 'bill', timestamp: bill.billTimestamp, bill });
      }
    }
    if (typeFilter === 'all' || typeFilter === 'product_return' || typeFilter === 'cash_refund') {
      for (const ret of filteredReturns) {
        if (typeFilter === 'product_return' && ret.returnType !== 'product_return') continue;
        if (typeFilter === 'cash_refund' && ret.returnType !== 'cash_refund') continue;
        list.push({ kind: 'return', timestamp: ret.returnTimestamp, returnBill: ret });
      }
    }
    return list.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [filteredBills, filteredReturns, typeFilter]);

  const summary = useMemo(() => {
    let grossSales = 0;
    let cashTotal = 0;
    let upiTotal = 0;
    let cardTotal = 0;
    let productReturnsTotal = 0;
    let cashRefundsTotal = 0;

    for (const bill of filteredBills) {
      grossSales += bill.totalAmount;
      if (bill.paymentMode === 'Cash') cashTotal += bill.totalAmount;
      else if (bill.paymentMode === 'UPI') upiTotal += bill.totalAmount;
      else if (bill.paymentMode === 'Card') cardTotal += bill.totalAmount;
    }

    for (const ret of filteredReturns) {
      if (ret.returnType === 'cash_refund') {
        cashRefundsTotal += ret.totalReturnAmount;
      } else {
        productReturnsTotal += ret.totalReturnAmount;
      }
      if (ret.refundMode === 'Cash') cashTotal -= ret.totalReturnAmount;
      else if (ret.refundMode === 'UPI') upiTotal -= ret.totalReturnAmount;
      else if (ret.refundMode === 'Card') cardTotal -= ret.totalReturnAmount;
    }

    const netSales = Number((grossSales - productReturnsTotal - cashRefundsTotal).toFixed(2));

    return {
      grossSales,
      netSales,
      productReturnsTotal,
      cashRefundsTotal,
      billCount: filteredBills.length,
      returnCount: filteredReturns.length,
      cashTotal,
      upiTotal,
      cardTotal,
    };
  }, [filteredBills, filteredReturns]);

  function openEditBillModal(bill: Bill) {
    setEditingBill(bill);
    setEditCustomerName(bill.customerName);
    setEditCustomerPhone(bill.customerPhone);
    setEditCustomerAddress(bill.customerAddress);
    setEditPaymentMode(bill.paymentMode);
    setError('');
  }

  async function handleSaveBillEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingBill) return;
    setEditSaving(true);
    try {
      await apiService.bills.update(token, editingBill.id, {
        customerName: editCustomerName.trim() || 'Walk-in Customer',
        customerPhone: editCustomerPhone.trim(),
        customerAddress: editCustomerAddress.trim(),
        paymentMode: editPaymentMode,
      });
      setEditingBill(null);
      await loadBills();
      onSalesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bill details.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingBill) return;
    setDeleting(true);
    try {
      await apiService.bills.remove(token, deletingBill.id);
      setDeletingBill(null);
      await loadBills();
      onSalesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete transaction.');
      setDeletingBill(null);
    } finally {
      setDeleting(false);
    }
  }

  async function openBillById(billId: number) {
    const local = bills.find((b) => b.id === billId);
    if (local) {
      setViewingReturn(null);
      setViewingBill(local);
      return;
    }
    try {
      const res = await apiService.bills.get(token, billId);
      setViewingReturn(null);
      setViewingBill(res.bill);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load original bill.');
    }
  }

  async function openReturnById(returnId: number) {
    const local = returnsList.find((r) => r.id === returnId);
    if (local) {
      setViewingBill(null);
      setViewingReturn(local);
      return;
    }
    try {
      const res = await apiService.returns.get(token, returnId);
      setViewingBill(null);
      setViewingReturn(res.returnBill);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load return bill.');
    }
  }

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Sales History</h2>
          <span className="text-xs font-normal text-[#5A6B7F]">
            {showAllDates
              ? 'Showing all recorded transactions'
              : `Transactions for ${formatDateDDMMYYYY(selectedDate)}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search Bar */}
          <div className="relative min-w-[210px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5A6B7F]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer, bill no, or phone..."
              className="w-full sm:w-56 rounded-lg border border-[#DCE3EC] bg-white pl-8 pr-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
            />
          </div>

          {/* Date Selection (DD/MM/YYYY + Calendar Picker) */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1">
            <Calendar className="h-3.5 w-3.5 text-[#2878B5] shrink-0" />
            <input
              type="text"
              value={dateInputText}
              onChange={(e) => handleDDMMYYYYChange(e.target.value)}
              placeholder="DD/MM/YYYY"
              aria-label="Date in DD/MM/YYYY format"
              className="w-20 text-xs font-mono tabular-nums text-[#263445] focus:outline-none"
            />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleCalendarPickerChange(e.target.value)}
              aria-label="Pick date from calendar"
              className="w-4 text-xs text-[#5A6B7F] cursor-pointer focus:outline-none"
            />
          </div>

          {(selectedDate !== todayISO || showAllDates) && (
            <button
              type="button"
              onClick={() => {
                onToggleShowAllDates(false);
                onSelectDate(todayISO);
              }}
              className="rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1.5 text-xs font-semibold text-[#173B57] hover:bg-[#d8eaf8] whitespace-nowrap shrink-0"
            >
              Today
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleShowAllDates(!showAllDates)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showAllDates
                ? 'border-[#2878B5] bg-[#2878B5] text-white'
                : 'border-[#DCE3EC] bg-white text-[#173B57] hover:bg-[#EAF3FA]'
            }`}
          >
            {showAllDates ? 'Selected Date Only' : 'All Dates'}
          </button>

          {canReports && !showAllDates && (
            <button
              type="button"
              onClick={() => onOpenReportsForDate(selectedDate)}
              className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2878B5] hover:bg-[#EAF3FA] whitespace-nowrap shrink-0"
            >
              View in Reports
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Three Compact Sales Summary Cards in a Single Row */}
      <div className="shrink-0 grid grid-cols-1 md:grid-cols-3 gap-2">
        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#5A6B7F]">Net Sales</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#173B57]">
              {formatCurrency(summary.netSales, sym)}
            </div>
            {(summary.productReturnsTotal > 0 || summary.cashRefundsTotal > 0) && (
              <div className="mt-0.5 text-[11px] text-[#5A6B7F] tabular-nums">
                Gross {formatCurrency(summary.grossSales, sym)} · Returns -
                {formatCurrency(summary.productReturnsTotal + summary.cashRefundsTotal, sym)}
              </div>
            )}
          </div>
          <div className="text-[11px] text-[#5A6B7F] text-right">
            {showAllDates ? 'All dates' : formatDateDDMMYYYY(selectedDate)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#5A6B7F]">Bills &amp; Returns</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#2878B5]">
              {summary.billCount}
              {summary.returnCount > 0 && (
                <span className="ml-2 text-sm font-semibold text-amber-700">
                  / {summary.returnCount} ret
                </span>
              )}
            </div>
          </div>
          <div className="text-[11px] text-[#5A6B7F] text-right">
            <div>Completed bills</div>
            {summary.cashRefundsTotal > 0 && (
              <div className="text-rose-600 tabular-nums">
                Cash refunds: {formatCurrency(summary.cashRefundsTotal, sym)}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2.5">
          <div className="text-xs font-semibold text-[#5A6B7F] mb-1">Net Payment Summary</div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <span className="text-[#5A6B7F] block text-[11px]">Cash</span>
              <span className="tabular-nums font-semibold text-[#173B57]">
                {formatCurrency(summary.cashTotal, sym)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B7F] block text-[11px]">UPI</span>
              <span className="tabular-nums font-semibold text-[#173B57]">
                {formatCurrency(summary.upiTotal, sym)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B7F] block text-[11px]">Card</span>
              <span className="tabular-nums font-semibold text-[#173B57]">
                {formatCurrency(summary.cardTotal, sym)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Transaction Type Filter Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-[#DCE3EC] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${filteredBills.length + filteredReturns.length})` },
              { id: 'regular', label: `Regular Sales (${filteredBills.length})` },
              {
                id: 'product_return',
                label: `Product Returns (${filteredReturns.filter((r) => r.returnType === 'product_return').length})`,
              },
              {
                id: 'cash_refund',
                label: `Cash Refunds (${filteredReturns.filter((r) => r.returnType === 'cash_refund').length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                typeFilter === f.id
                  ? 'bg-[#2878B5] text-white'
                  : 'bg-[#F5F7FA] text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-[#5A6B7F]">
          Search works by Bill No, Return Bill No, Product, Customer, or Reason
        </span>
      </div>

      {/* Sales History Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                <th className="py-2 px-3">S.No</th>
                <th className="py-2 px-3">Date &amp; Time</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Bill / Return No</th>
                <th className="py-2 px-3">Customer / Reference</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3">Mode</th>
                <th className="py-2 px-3">Sales Rep</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading sales &amp; return transactions...
                  </td>
                </tr>
              ) : unifiedEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-[#5A6B7F]">
                    No transactions found for the selected date and filter.
                  </td>
                </tr>
              ) : (
                unifiedEntries.map((entry, idx) => {
                  if (entry.kind === 'bill') {
                    const bill = entry.bill;
                    const returnedAmt = bill.returnedAmount || 0;
                    const netAmt = bill.netAmount !== undefined ? bill.netAmount : bill.totalAmount - returnedAmt;
                    return (
                      <tr key={`bill-${bill.id}`} className="hover:bg-[#F5F7FA]/80">
                        <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">{idx + 1}</td>
                        <td className="py-2 px-3 tabular-nums text-[#263445] whitespace-nowrap">
                          <span>{formatDateDDMMYYYY(bill.billDate)}</span>
                          <span className="ml-1.5 text-[11px] text-[#5A6B7F]">
                            {formatTimeFromISO(bill.billTimestamp)}
                          </span>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Regular Sale
                          </span>
                          {returnedAmt > 0 && (
                            <span className="ml-1 inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Adjusted
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                          <div>{bill.billNumber}</div>
                          {bill.linkedReturns && bill.linkedReturns.length > 0 && (
                            <div className="text-[10px] font-normal text-amber-700">
                              Returns: {bill.linkedReturns.map((lr) => lr.returnBillNumber).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-medium text-[#263445]">{bill.customerName}</span>
                          {bill.customerPhone && (
                            <span className="ml-2 text-[11px] font-mono text-[#5A6B7F]">
                              {bill.customerPhone}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          <div className="font-semibold text-[#173B57]">
                            {formatCurrency(netAmt, sym)}
                          </div>
                          {returnedAmt > 0 && (
                            <div className="text-[10px] text-[#5A6B7F]">
                              Gross {formatCurrency(bill.totalAmount, sym)} · Ret -{formatCurrency(returnedAmt, sym)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#2878B5]">{bill.paymentMode}</td>
                        <td className="py-2 px-3 text-[#263445]">{bill.salesRepName}</td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingBill(bill)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View</span>
                            </button>
                            {canEditBills && (
                              <button
                                type="button"
                                onClick={() => openEditBillModal(bill)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPrintingBill(bill)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                            >
                              <Printer className="h-3 w-3" />
                              <span>Print</span>
                            </button>
                            {canDeleteBills && (
                              <button
                                type="button"
                                onClick={() => setDeletingBill(bill)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const ret = entry.returnBill;
                  const isCashRefund = ret.returnType === 'cash_refund';
                  return (
                    <tr key={`ret-${ret.id}`} className="bg-amber-50/25 hover:bg-amber-50/60">
                      <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">{idx + 1}</td>
                      <td className="py-2 px-3 tabular-nums text-[#263445] whitespace-nowrap">
                        <span>{formatDateDDMMYYYY(ret.returnDate)}</span>
                        <span className="ml-1.5 text-[11px] text-[#5A6B7F]">
                          {formatTimeFromISO(ret.returnTimestamp)}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                            isCashRefund
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>{isCashRefund ? 'Cash Refund (No Product)' : 'Product Return'}</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                        <div>{ret.returnBillNumber}</div>
                        {ret.originalBillNumber && (
                          <div className="text-[10px] font-normal text-[#5A6B7F]">
                            {ret.originalBillId ? (
                              <button
                                type="button"
                                onClick={() => void openBillById(ret.originalBillId!)}
                                className="text-[#2878B5] hover:underline font-medium"
                                title="Open original bill details"
                              >
                                Orig: {ret.originalBillNumber}
                              </button>
                            ) : (
                              <>Orig: {ret.originalBillNumber}</>
                            )}
                            {!isCashRefund && (
                              <span className="ml-1">
                                ({ret.adjustOriginalBill ? 'Adjusted' : 'Separate'})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-[#263445]">
                          {ret.customerName}
                          {ret.customerPhone && (
                            <span className="ml-2 text-[11px] font-mono text-[#5A6B7F]">
                              {ret.customerPhone}
                            </span>
                          )}
                        </div>
                        {ret.reason && (
                          <div className="text-[11px] text-[#5A6B7F] truncate max-w-[260px]">
                            {ret.reason}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold text-rose-700">
                        -{formatCurrency(ret.totalReturnAmount, sym)}
                      </td>
                      <td className="py-2 px-3 font-semibold text-rose-700">{ret.refundMode}</td>
                      <td className="py-2 px-3 text-[#263445]">{ret.salesRepName}</td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingReturn(ret)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintingReturn(ret)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Reprint</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Bill Modal */}
      {viewingBill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#173B57]">Bill {viewingBill.billNumber}</h3>
                <p className="text-xs text-[#5A6B7F]">
                  {formatDateDDMMYYYY(viewingBill.billDate)} · {formatTimeFromISO(viewingBill.billTimestamp)} · Sales Rep: {viewingBill.salesRepName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#EAF3FA] border border-[#C7DFF2] p-3.5 text-xs">
                <div>
                  <span className="text-[#5A6B7F] block">Customer</span>
                  <strong className="text-[#173B57]">{viewingBill.customerName}</strong>
                </div>
                <div>
                  <span className="text-[#5A6B7F] block">Phone</span>
                  <strong className="text-[#173B57] font-mono">{viewingBill.customerPhone || '—'}</strong>
                </div>
                <div>
                  <span className="text-[#5A6B7F] block">Payment Mode</span>
                  <strong className="text-[#2878B5]">{viewingBill.paymentMode}</strong>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#DCE3EC] text-xs font-semibold text-[#173B57]">
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {viewingBill.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5">
                        <div className="font-medium text-[#263445]">{item.productName}</div>
                        <div className="text-xs text-[#5A6B7F]">
                          {item.barcode} · {item.size} / {item.colour}
                          {item.returnedQty && item.returnedQty > 0 ? (
                            <span className="ml-2 font-semibold text-amber-700">
                              (Returned: {item.returnedQty})
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatCurrency(item.rate, sym)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{item.quantity}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-[#173B57]">
                        {formatCurrency(item.amount, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-[#DCE3EC] pt-3 flex flex-col items-end gap-1 text-xs tabular-nums">
                <div className="text-[#5A6B7F]">Subtotal: {formatCurrency(viewingBill.subtotal, sym)}</div>
                {viewingBill.discountAmount > 0 && (
                  <div className="text-[#5A6B7F]">
                    Discount: -{formatCurrency(viewingBill.discountAmount, sym)}
                  </div>
                )}
                {viewingBill.taxAmount > 0 && (
                  <div className="text-[#5A6B7F]">Tax: {formatCurrency(viewingBill.taxAmount, sym)}</div>
                )}
                <div className="text-sm font-semibold text-[#173B57] pt-1">
                  Gross Bill Total: {formatCurrency(viewingBill.totalAmount, sym)}
                </div>
                {(viewingBill.returnedAmount || 0) > 0 && (
                  <>
                    <div className="text-rose-700 font-medium">
                      Adjusted Returns: -{formatCurrency(viewingBill.returnedAmount || 0, sym)}
                    </div>
                    <div className="text-base font-bold text-[#173B57]">
                      Net Bill Amount: {formatCurrency(viewingBill.netAmount ?? viewingBill.totalAmount, sym)}
                    </div>
                  </>
                )}
              </div>

              {viewingBill.linkedReturns && viewingBill.linkedReturns.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs space-y-1">
                  <div className="font-semibold text-amber-900">Linked Return Transactions</div>
                  {viewingBill.linkedReturns.map((lr) => (
                    <div key={lr.id} className="flex items-center justify-between text-amber-800">
                      <button
                        type="button"
                        onClick={() => void openReturnById(lr.id)}
                        className="font-mono text-left hover:underline font-semibold"
                      >
                        {lr.returnBillNumber} ({formatDateDDMMYYYY(lr.returnDate)} ·{' '}
                        {lr.adjustOriginalBill ? 'Adjusted on Bill' : 'Separate Refund'})
                      </button>
                      <span className="font-semibold tabular-nums">
                        -{formatCurrency(lr.totalReturnAmount, sym)} ({lr.refundMode})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end gap-2">
              {canReports && (
                <button
                  type="button"
                  onClick={() => {
                    const billDate = viewingBill.billDate;
                    setViewingBill(null);
                    onOpenReportsForDate(billDate);
                  }}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                >
                  View Date in Reports
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = viewingBill;
                  setViewingBill(null);
                  setPrintingBill(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397]"
              >
                <Printer className="h-4 w-4" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Return Bill Modal */}
      {viewingReturn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#173B57]">
                  {viewingReturn.returnType === 'cash_refund' ? 'Cash Refund' : 'Return Bill'}{' '}
                  {viewingReturn.returnBillNumber}
                </h3>
                <p className="text-xs text-[#5A6B7F]">
                  {formatDateDDMMYYYY(viewingReturn.returnDate)} ·{' '}
                  {formatTimeFromISO(viewingReturn.returnTimestamp)} · Authorized Rep:{' '}
                  {viewingReturn.salesRepName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReturn(null)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#EAF3FA] border border-[#C7DFF2] p-3.5 text-xs">
                <div>
                  <span className="text-[#5A6B7F] block">Customer</span>
                  <strong className="text-[#173B57]">{viewingReturn.customerName}</strong>
                </div>
                <div>
                  <span className="text-[#5A6B7F] block">Original Bill No</span>
                  {viewingReturn.originalBillId ? (
                    <button
                      type="button"
                      onClick={() => void openBillById(viewingReturn.originalBillId!)}
                      className="font-bold text-[#2878B5] font-mono hover:underline"
                    >
                      {viewingReturn.originalBillNumber || `#${viewingReturn.originalBillId}`}
                    </button>
                  ) : (
                    <strong className="text-[#173B57] font-mono">
                      {viewingReturn.originalBillNumber || 'Standalone'}
                    </strong>
                  )}
                </div>
                <div>
                  <span className="text-[#5A6B7F] block">Refund Method</span>
                  <strong className="text-rose-700">{viewingReturn.refundMode}</strong>
                </div>
              </div>

              {viewingReturn.returnType === 'cash_refund' ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-xs space-y-1">
                  <div className="font-bold text-rose-800">Direct Cash Refund Without Product Return</div>
                  <div className="text-[#5A6B7F]">Inventory quantities were not modified.</div>
                  <div className="pt-1 text-[#263445]">
                    <strong>Reason / Reference:</strong> {viewingReturn.reason}
                  </div>
                </div>
              ) : (
                <>
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] text-xs font-semibold text-[#173B57]">
                        <th className="py-2">Returned Product</th>
                        <th className="py-2">Orig. Bill</th>
                        <th className="py-2 text-right">Rate</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6]">
                      {viewingReturn.items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="py-2.5">
                            <div className="font-medium text-[#263445]">{item.productName}</div>
                            <div className="text-xs text-[#5A6B7F]">
                              {item.barcode}
                              {item.size || item.colour
                                ? ` · ${[item.size, item.colour].filter(Boolean).join(' / ')}`
                                : ''}
                            </div>
                          </td>
                          <td className="py-2.5 font-mono text-xs text-[#2878B5]">
                            {item.originalBillId ? (
                              <button
                                type="button"
                                onClick={() => void openBillById(item.originalBillId)}
                                className="hover:underline font-semibold"
                              >
                                {item.originalBillNumber}
                              </button>
                            ) : (
                              item.originalBillNumber
                            )}
                          </td>
                          <td className="py-2.5 text-right tabular-nums">
                            {formatCurrency(item.rate, sym)}
                          </td>
                          <td className="py-2.5 text-right tabular-nums">{item.quantity}</td>
                          <td className="py-2.5 text-right tabular-nums font-semibold text-rose-700">
                            {formatCurrency(item.amount, sym)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {viewingReturn.reason && (
                    <div className="text-xs text-[#5A6B7F]">
                      <strong>Reason:</strong> {viewingReturn.reason}
                    </div>
                  )}
                </>
              )}

              <div className="border-t border-[#DCE3EC] pt-3 flex items-center justify-between text-xs">
                <span className="text-[#5A6B7F]">
                  {viewingReturn.returnType === 'product_return'
                    ? viewingReturn.adjustOriginalBill
                      ? 'Scenario A: Adjusted against original bill net sales'
                      : 'Scenario B: Separate refund (original bill unchanged)'
                    : 'Standalone cash refund'}
                </span>
                <div className="text-base font-bold text-rose-700 tabular-nums">
                  Total Refund: {formatCurrency(viewingReturn.totalReturnAmount, sym)}
                </div>
              </div>
            </div>

            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewingReturn;
                  setViewingReturn(null);
                  setPrintingReturn(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397]"
              >
                <Printer className="h-4 w-4" />
                <span>Reprint Return Bill</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingReturn(null)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Bill Modal */}
      {editingBill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-5 py-3.5">
              <h3 className="text-base font-bold text-[#173B57]">Edit Bill · {editingBill.billNumber}</h3>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                className="rounded-lg p-1 text-[#5A6B7F] hover:bg-[#EAF3FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBillEdit} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">Customer Name</label>
                <input
                  type="text"
                  value={editCustomerName}
                  onChange={(e) => setEditCustomerName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editCustomerPhone}
                  onChange={(e) => setEditCustomerPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">Address</label>
                <input
                  type="text"
                  value={editCustomerAddress}
                  onChange={(e) => setEditCustomerAddress(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">Payment Mode</label>
                <select
                  value={editPaymentMode}
                  onChange={(e) => setEditPaymentMode(e.target.value as PaymentMode)}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE3EC]">
                <button
                  type="button"
                  onClick={() => setEditingBill(null)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-1.5 text-xs font-medium text-[#263445]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Thermal Receipt Reprint Modal */}
      <ThermalReceiptModal
        bill={printingBill}
        settings={settings}
        onClose={() => setPrintingBill(null)}
      />

      {/* Return Bill Thermal Receipt Reprint Modal */}
      <ThermalReturnReceiptModal
        returnBill={printingReturn}
        settings={settings}
        onClose={() => setPrintingReturn(null)}
      />

      {/* Delete Bill Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingBill)}
        title="Delete Sales Bill"
        message={
          deletingBill
            ? `Delete bill ${deletingBill.billNumber} (${formatCurrency(deletingBill.totalAmount, sym)})? This will restore all sold item quantities back into inventory and update sales totals.`
            : ''
        }
        confirmLabel="Delete & Restore Stock"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingBill(null)}
      />
    </div>
  );
}
