import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Edit3,
  Eye,
  Printer,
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
import type { AuthUser, Bill, PaymentMode, StoreSettings } from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ThermalReceiptModal } from '../components/ThermalReceipt.tsx';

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

  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewingBill, setViewingBill] = useState<Bill | null>(null);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editCustomerAddress, setEditCustomerAddress] = useState('');
  const [editPaymentMode, setEditPaymentMode] = useState<PaymentMode>('Cash');
  const [editSaving, setEditSaving] = useState(false);

  const [printingBill, setPrintingBill] = useState<Bill | null>(null);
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
      const res = await apiService.bills.list(token, {
        date: !showAllDates && selectedDate ? selectedDate : undefined,
      });
      setBills(res.bills);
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
        b.salesRepName.toLowerCase().includes(q)
    );
  }, [bills, searchQuery]);

  const summary = useMemo(() => {
    let totalSales = 0;
    let cashTotal = 0;
    let upiTotal = 0;
    let cardTotal = 0;

    for (const bill of filteredBills) {
      totalSales += bill.totalAmount;
      if (bill.paymentMode === 'Cash') cashTotal += bill.totalAmount;
      else if (bill.paymentMode === 'UPI') upiTotal += bill.totalAmount;
      else if (bill.paymentMode === 'Card') cardTotal += bill.totalAmount;
    }

    return {
      totalSales,
      billCount: filteredBills.length,
      cashTotal,
      upiTotal,
      cardTotal,
    };
  }, [filteredBills]);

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
        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#5A6B7F]">Total Sales</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#173B57]">
              {formatCurrency(summary.totalSales, sym)}
            </div>
          </div>
          <div className="text-[11px] text-[#5A6B7F] text-right">
            {showAllDates ? 'All dates' : formatDateDDMMYYYY(selectedDate)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#5A6B7F]">Number of Bills</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#2878B5]">
              {summary.billCount}
            </div>
          </div>
          <div className="text-[11px] text-[#5A6B7F]">Completed receipts</div>
        </div>

        <div className="bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2.5">
          <div className="text-xs font-semibold text-[#5A6B7F] mb-1">Payment Summary</div>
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

      {/* Sales History Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                <th className="py-2 px-3">S.No</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Bill Number</th>
                <th className="py-2 px-3">Customer Name</th>
                <th className="py-2 px-3 text-right">Total Amount</th>
                <th className="py-2 px-3">Payment Mode</th>
                <th className="py-2 px-3">Sales Representative</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading sales transactions...
                  </td>
                </tr>
              ) : filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#5A6B7F]">
                    No bills found for the selected date and filter.
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill, idx) => (
                  <tr key={bill.id} className="hover:bg-[#F5F7FA]/80">
                    <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">{idx + 1}</td>
                    <td className="py-2 px-3 tabular-nums text-[#263445] whitespace-nowrap">
                      <span>{formatDateDDMMYYYY(bill.billDate)}</span>
                      <span className="ml-1.5 text-[11px] text-[#5A6B7F]">
                        {formatTimeFromISO(bill.billTimestamp)}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                      {bill.billNumber}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-[#263445]">{bill.customerName}</span>
                      {bill.customerPhone && (
                        <span className="ml-2 text-[11px] font-mono text-[#5A6B7F]">
                          {bill.customerPhone}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                      {formatCurrency(bill.totalAmount, sym)}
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
                ))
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
                <div className="text-base font-bold text-[#173B57] pt-1">
                  Total Amount: {formatCurrency(viewingBill.totalAmount, sym)}
                </div>
              </div>
            </div>

            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end gap-2">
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
