import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, getTodayISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type {
  AuthUser,
  InvoicePaymentStatus,
  Product,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';

interface InvoicesPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  onInvoicesChanged: () => void;
}

interface DraftInvoiceLine {
  productId: number | null;
  barcode: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export function InvoicesPage({ token, user, settings, onInvoicesChanged }: InvoicesPageProps) {
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Invoice modal
  const [addOpen, setAddOpen] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(getTodayISO());
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<InvoicePaymentStatus>('pending');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [updateStock, setUpdateStock] = useState(true);
  const [lines, setLines] = useState<DraftInvoiceLine[]>([
    { productId: null, barcode: '', productName: '', quantity: 10, unitCost: 0 },
  ]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // View, Pay, Delete modals
  const [viewingInvoice, setViewingInvoice] = useState<SupplierInvoice | null>(null);
  const [payingInvoice, setPayingInvoice] = useState<SupplierInvoice | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<SupplierInvoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sym = settings.currencySymbol;
  const canAdd = hasPermission(user, 'addInvoices');
  const canEdit = hasPermission(user, 'editInvoices');
  const canDelete = hasPermission(user, 'deleteInvoices');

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

  function openAddInvoiceModal() {
    setInvoiceDate(getTodayISO());
    setInvoiceNumber(`SUP-${Date.now().toString().slice(-6)}`);
    setSupplierName('');
    setSupplierPhone('');
    setPaymentStatus('pending');
    setPaidAmount('0');
    setNotes('');
    setUpdateStock(true);
    setLines([{ productId: null, barcode: '', productName: '', quantity: 10, unitCost: 0 }]);
    setFormError('');
    setAddOpen(true);
  }

  function handleSelectProductForLine(idx: number, productIdStr: string) {
    const prod = products.find((p) => p.id === Number(productIdStr));
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        if (!prod) {
          return { ...line, productId: null };
        }
        return {
          ...line,
          productId: prod.id,
          barcode: prod.barcode,
          productName: prod.name,
          unitCost: prod.purchasePrice,
        };
      })
    );
  }

  const draftTotal = lines.reduce(
    (acc, line) => acc + Math.max(0, line.quantity) * Math.max(0, line.unitCost),
    0
  );

  async function handleAddInvoiceSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    if (!invoiceNumber.trim() || !invoiceDate || !supplierName.trim()) {
      setFormError('Invoice date, invoice number, and supplier name are required.');
      return;
    }

    const validLines = lines.filter((l) => l.productName.trim() && l.quantity > 0);
    if (validLines.length === 0) {
      setFormError('Add at least one valid product line item.');
      return;
    }

    setSaving(true);
    try {
      await apiService.invoices.create(token, {
        invoiceDate,
        invoiceNumber: invoiceNumber.trim(),
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim(),
        paymentStatus,
        paidAmount: paymentStatus === 'partial' ? Number(paidAmount) || 0 : 0,
        notes: notes.trim(),
        updateStock,
        items: validLines,
      });
      setAddOpen(false);
      await loadData();
      onInvoicesChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setSaving(false);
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

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Invoice Details</h2>
          <span className="hidden md:inline text-xs font-normal text-[#5A6B7F]">
            Track supplier purchase invoices, inward stock entries, and outstanding payables
          </span>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={openAddInvoiceModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Invoice</span>
          </button>
        )}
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
                <th className="py-2 px-3">Invoice Date</th>
                <th className="py-2 px-3">Invoice Number</th>
                <th className="py-2 px-3">Supplier Name</th>
                <th className="py-2 px-3 text-right">Total Value</th>
                <th className="py-2 px-3">Payment Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading supplier invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#5A6B7F]">
                    No supplier invoices recorded yet. Click &ldquo;Add New Invoice&rdquo; to enter one.
                  </td>
                </tr>
              ) : (
                invoices.map((inv, idx) => {
                  const unpaid = inv.paymentStatus === 'pending' || inv.paymentStatus === 'partial';
                  return (
                    <tr key={inv.id} className="hover:bg-[#F5F7FA]/80">
                      <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-[#263445]">
                        {formatDateDDMMYYYY(inv.invoiceDate)}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#173B57]">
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
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(inv)}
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

      {/* Add New Invoice Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <h3 className="text-lg font-bold text-[#173B57]">Add New Supplier Invoice</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddInvoiceSubmit} className="overflow-y-auto p-6 space-y-5">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Invoice Date</label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Supplier Name</label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Arvind Textiles Pvt Ltd"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Supplier Phone</label>
                  <input
                    type="text"
                    value={supplierPhone}
                    onChange={(e) => setSupplierPhone(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#173B57]">Invoice Products</h4>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        { productId: null, barcode: '', productName: '', quantity: 5, unitCost: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2878B5] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Line Item</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {lines.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xl border border-[#DCE3EC] bg-[#F5F7FA] p-3"
                    >
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-medium text-[#5A6B7F] mb-1">
                          Link Inventory Product
                        </label>
                        <select
                          value={line.productId ? String(line.productId) : ''}
                          onChange={(e) => handleSelectProductForLine(idx, e.target.value)}
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                        >
                          <option value="">Custom / Manual Item</option>
                          {products.map((p) => (
                            <option key={p.id} value={String(p.id)}>
                              {p.name} ({p.size} · {p.barcode})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-medium text-[#5A6B7F] mb-1">
                          Item Name
                        </label>
                        <input
                          type="text"
                          value={line.productName}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, productName: e.target.value } : l))
                            )
                          }
                          placeholder="Product description"
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-[#5A6B7F] mb-1">Qty</label>
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, quantity: Math.max(1, Number(e.target.value)) } : l
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-[#5A6B7F] mb-1">
                          Unit Cost ({sym})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unitCost}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, unitCost: Math.max(0, Number(e.target.value)) } : l
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-red-50 hover:text-red-600"
                            aria-label="Remove line"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as InvoicePaymentStatus)}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  >
                    <option value="pending">Pending (Unpaid)</option>
                    <option value="partial">Partial Payment</option>
                    <option value="paid">Paid in Full</option>
                  </select>
                </div>
                {paymentStatus === 'partial' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Amount Paid ({sym})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={draftTotal}
                      step="0.01"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>
                )}
                <div className="sm:col-span-1">
                  <div className="text-xs text-[#5A6B7F]">Invoice Total Value</div>
                  <div className="text-xl font-bold tabular-nums text-[#173B57]">
                    {formatCurrency(draftTotal, sym)}
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#263445] cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateStock}
                  onChange={(e) => setUpdateStock(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DCE3EC] text-[#2878B5]"
                />
                <span>Automatically increment linked product quantities in Inventory</span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Transport, delivery docket, or payment terms..."
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#DCE3EC] pt-4">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]/60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2878B5] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {saving ? 'Saving Invoice...' : 'Save Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Invoice Modal */}
      {viewingInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#173B57]">
                  Invoice {viewingInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-[#5A6B7F]">
                  {viewingInvoice.supplierName} · {formatDateDDMMYYYY(viewingInvoice.invoiceDate)}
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
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA]/60 text-xs font-semibold text-[#173B57]">
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Unit Cost</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {viewingInvoice.items.map((item, i) => (
                    <tr key={i}>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#263445]">{item.productName}</div>
                        {item.barcode && <div className="text-xs font-mono text-[#5A6B7F]">{item.barcode}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrency(item.unitCost, sym)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                        {formatCurrency(item.lineTotal, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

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

            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end">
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
