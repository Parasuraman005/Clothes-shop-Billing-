import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, formatTimeFromISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type {
  AuthUser,
  InvoicePaymentStatus,
  Product,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { InvoiceFormPage } from './InvoiceFormPage.tsx';

interface InvoicesPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  todayISO: string;
  selectedDate: string;
  dateFilter: string | null;
  onDateFilterChange: (isoDate: string | null) => void;
  onSelectDate: (isoDate: string) => void;
  onOpenReportsForDate: (isoDate: string) => void;
  onInvoicesChanged: () => void;
}

export function InvoicesPage({
  token,
  user,
  settings,
  todayISO,
  selectedDate,
  dateFilter,
  onDateFilterChange,
  onSelectDate,
  onOpenReportsForDate,
  onInvoicesChanged,
}: InvoicesPageProps) {
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Dedicated Add New Invoice sub-view
  const [subView, setSubView] = useState<'list' | 'create'>('list');

  // View, Pay, Delete modals
  const [viewingInvoice, setViewingInvoice] = useState<SupplierInvoice | null>(null);
  const [copiedGrn, setCopiedGrn] = useState(false);
  const [payingInvoice, setPayingInvoice] = useState<SupplierInvoice | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<SupplierInvoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sym = settings.currencySymbol;
  const canAdd = hasPermission(user, 'addInvoices');
  const canEdit = hasPermission(user, 'editInvoices');
  const canDelete = hasPermission(user, 'deleteInvoices');
  const canReports = hasPermission(user, 'reports');

  const filteredInvoices = useMemo(() => {
    if (!dateFilter) return invoices;
    return invoices.filter((inv) => inv.invoiceDate === dateFilter);
  }, [invoices, dateFilter]);

  async function loadData() {
    setLoading(true);
    try {
      const [invRes, prodRes] = await Promise.all([
        apiService.invoices.list(token),
        apiService.products.list(token),
      ]);
      setInvoices(invRes.invoices);
      setProducts(prodRes.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoices.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token]);

  async function handleCopyGrn(grn: string) {
    try {
      await navigator.clipboard.writeText(grn);
      setCopiedGrn(true);
      setTimeout(() => setCopiedGrn(false), 2000);
    } catch {
      setCopiedGrn(true);
    }
  }

  function openPayModal(inv: SupplierInvoice) {
    const remaining = Math.max(0, Number((inv.totalValue - inv.paidAmount).toFixed(2)));
    setPayingInvoice(inv);
    setPayAmountInput(String(remaining));
    setError('');
  }

  async function handleConfirmPayment(e: FormEvent) {
    e.preventDefault();
    if (!payingInvoice) return;
    const amt = Number(payAmountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid positive payment amount.');
      return;
    }

    setPaySubmitting(true);
    try {
      await apiService.invoices.pay(token, payingInvoice.id, amt);
      setPayingInvoice(null);
      await loadData();
      onInvoicesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setPaySubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingInvoice) return;
    setDeleting(true);
    try {
      await apiService.invoices.remove(token, deletingInvoice.id);
      setDeletingInvoice(null);
      await loadData();
      onInvoicesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete invoice.');
      setDeletingInvoice(null);
    } finally {
      setDeleting(false);
    }
  }

  function renderStatus(status: InvoicePaymentStatus) {
    if (status === 'paid') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Paid</span>
        </span>
      );
    }
    if (status === 'partial') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600">
          <Clock className="h-3.5 w-3.5" />
          <span>Partial</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
        <Clock className="h-3.5 w-3.5" />
        <span>Pending</span>
      </span>
    );
  }

  if (subView === 'create') {
    return (
      <InvoiceFormPage
        token={token}
        settings={settings}
        defaultDate={dateFilter || selectedDate || todayISO}
        products={products}
        existingInvoices={invoices}
        onSaved={async () => {
          setSubView('list');
          await loadData();
          onInvoicesChanged();
        }}
        onCancel={() => setSubView('list')}
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Invoice Details</h2>
          <span className="hidden md:inline text-xs font-normal text-[#5A6B7F]">
            {dateFilter
              ? `Filtered to ${formatDateDDMMYYYY(dateFilter)}`
              : 'Track supplier purchase invoices, inward stock entries, GRN numbers, and payables'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs">
            <Calendar className="h-3.5 w-3.5 text-[#2878B5] shrink-0" />
            <input
              type="date"
              value={dateFilter || ''}
              onChange={(e) => {
                const val = e.target.value || null;
                onDateFilterChange(val);
                if (val) onSelectDate(val);
              }}
              aria-label="Filter invoices by date"
              className="font-mono text-[#263445] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => onDateFilterChange(dateFilter === selectedDate ? null : selectedDate)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              dateFilter === selectedDate
                ? 'border-[#2878B5] bg-[#2878B5] text-white'
                : 'border-[#DCE3EC] bg-white text-[#173B57] hover:bg-[#EAF3FA]'
            }`}
            title="Filter by active working date"
          >
            {dateFilter === selectedDate
              ? `Showing ${formatDateDDMMYYYY(selectedDate)}`
              : `Filter ${formatDateDDMMYYYY(selectedDate)}`}
          </button>
          {dateFilter && (
            <button
              type="button"
              onClick={() => onDateFilterChange(null)}
              className="rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1.5 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
            >
              All Dates
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => setSubView('create')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add New Invoice</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Invoice Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                <th className="py-2 px-3">S.No</th>
                <th className="py-2 px-3">GRN Number</th>
                <th className="py-2 px-3">Invoice Date</th>
                <th className="py-2 px-3">Invoice Number</th>
                <th className="py-2 px-3">Supplier Name</th>
                <th className="py-2 px-3 text-right">Total Value</th>
                <th className="py-2 px-3">Payment Status</th>
                <th className="py-2 px-3">Authorized By</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading supplier invoices...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-[#5A6B7F]">
                    {dateFilter
                      ? `No supplier invoices recorded for ${formatDateDDMMYYYY(dateFilter)}.`
                      : 'No supplier invoices recorded yet. Click “Add New Invoice” to enter one.'}
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv, idx) => {
                  const unpaid = inv.paymentStatus === 'pending' || inv.paymentStatus === 'partial';
                  return (
                    <tr key={inv.id} className="hover:bg-[#F5F7FA]/80">
                      <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#2878B5] whitespace-nowrap">
                        {inv.grnNumber}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-[#263445] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectDate(inv.invoiceDate);
                            onDateFilterChange(inv.invoiceDate);
                          }}
                          title="Filter and sync active date to this invoice date"
                          className="hover:text-[#2878B5] hover:underline"
                        >
                          {formatDateDDMMYYYY(inv.invoiceDate)}
                        </button>
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-[#263445]">{inv.supplierName}</div>
                        {inv.supplierPhone && (
                          <div className="text-[11px] text-[#5A6B7F]">{inv.supplierPhone}</div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                        <div>{formatCurrency(inv.totalValue, sym)}</div>
                        {inv.paymentStatus === 'partial' && (
                          <div className="text-[11px] font-normal text-[#5A6B7F]">
                            Paid: {formatCurrency(inv.paidAmount, sym)}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">{renderStatus(inv.paymentStatus)}</td>
                      <td className="py-2 px-3 text-[#5A6B7F] whitespace-nowrap">
                        {inv.authorizedRepName || inv.createdBy}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setCopiedGrn(false);
                              setViewingInvoice(inv);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          {unpaid && canEdit && (
                            <button
                              type="button"
                              onClick={() => openPayModal(inv)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#2878B5] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1f6397]"
                            >
                              <CreditCard className="h-3 w-3" />
                              <span>Pay</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingInvoice(inv)}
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Invoice Modal */}
      {viewingInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-lg font-bold text-[#173B57]">
                    Invoice {viewingInvoice.invoiceNumber}
                  </h3>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EAF3FA] border border-[#C7DFF2] px-2 py-0.5 text-xs font-mono font-bold text-[#173B57]">
                    {viewingInvoice.grnNumber}
                    <button
                      type="button"
                      onClick={() => handleCopyGrn(viewingInvoice.grnNumber)}
                      className="text-[#2878B5] hover:text-[#173B57]"
                      title="Copy GRN Number"
                    >
                      {copiedGrn ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </span>
                </div>
                <p className="text-xs text-[#5A6B7F]">
                  {viewingInvoice.supplierName} · {formatDateDDMMYYYY(viewingInvoice.invoiceDate)}
                  {viewingInvoice.createdAt
                    ? ` · Logged ${formatDateDDMMYYYY(viewingInvoice.createdAt)} ${formatTimeFromISO(viewingInvoice.createdAt)}`
                    : ''}
                  {viewingInvoice.authorizedRepName
                    ? ` · Authorized by ${viewingInvoice.authorizedRepName}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingInvoice(null)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="max-h-72 overflow-y-auto border border-[#DCE3EC] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#EAF3FA] text-[#173B57] font-semibold">
                    <tr className="border-b border-[#DCE3EC]">
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Purchase Rate</th>
                      <th className="py-2 px-3 text-right">Selling Rate</th>
                      <th className="py-2 px-3">GST</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {viewingInvoice.items.map((item, i) => (
                      <tr key={i}>
                        <td className="py-2 px-3">
                          <div className="font-medium text-[#263445]">{item.productName}</div>
                          {item.barcode && <div className="text-[11px] font-mono text-[#5A6B7F]">{item.barcode}</div>}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">{item.quantity}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatCurrency(item.unitCost, sym)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-[#5A6B7F]">
                          {item.sellingRate > 0 ? formatCurrency(item.sellingRate, sym) : '—'}
                        </td>
                        <td className="py-2 px-3 text-[#5A6B7F]">
                          {item.gstRate === 'Exempted' ? 'Exempted' : `${item.gstRate}%`}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                          {formatCurrency(item.lineTotal, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-[#DCE3EC] pt-3 flex flex-wrap justify-between gap-4 text-sm">
                <div>
                  <span className="text-[#5A6B7F]">Status: </span>
                  {renderStatus(viewingInvoice.paymentStatus)}
                  {viewingInvoice.notes && (
                    <p className="mt-1 text-xs text-[#5A6B7F]">Note: {viewingInvoice.notes}</p>
                  )}
                </div>
                <div className="text-right space-y-1 tabular-nums">
                  <div className="text-[#173B57]">
                    Total: <strong>{formatCurrency(viewingInvoice.totalValue, sym)}</strong>
                  </div>
                  <div className="text-xs text-[#5A6B7F]">
                    Paid: {formatCurrency(viewingInvoice.paidAmount, sym)} · Balance:{' '}
                    {formatCurrency(Math.max(0, viewingInvoice.totalValue - viewingInvoice.paidAmount), sym)}
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end gap-2">
              {canReports && (
                <button
                  type="button"
                  onClick={() => {
                    const invDate = viewingInvoice.invoiceDate;
                    setViewingInvoice(null);
                    onOpenReportsForDate(invDate);
                  }}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#2878B5] hover:bg-[#EAF3FA]"
                >
                  View Date in Reports
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingInvoice(null)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pay Invoice Modal */}
      {payingInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <h3 className="text-base font-bold text-[#173B57]">
                Record Payment · {payingInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPayment} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#EAF3FA] border border-[#C7DFF2] p-4 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#5A6B7F]">Supplier:</span>
                  <strong className="text-[#173B57]">{payingInvoice.supplierName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6B7F]">Total Value:</span>
                  <span className="tabular-nums text-[#263445]">{formatCurrency(payingInvoice.totalValue, sym)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6B7F]">Balance Due:</span>
                  <strong className="tabular-nums text-red-600">
                    {formatCurrency(Math.max(0, payingInvoice.totalValue - payingInvoice.paidAmount), sym)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">
                  Payment Amount ({sym})
                </label>
                <input
                  type="number"
                  min={0.01}
                  max={Math.max(0, payingInvoice.totalValue - payingInvoice.paidAmount)}
                  step="0.01"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3.5 py-2.5 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingInvoice(null)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySubmitting}
                  className="rounded-lg bg-[#2878B5] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {paySubmitting ? 'Recording...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Invoice Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingInvoice)}
        title="Delete Supplier Invoice"
        message={
          deletingInvoice
            ? `Delete supplier invoice ${deletingInvoice.invoiceNumber} (${deletingInvoice.supplierName})? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Invoice"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingInvoice(null)}
      />
    </div>
  );
}
