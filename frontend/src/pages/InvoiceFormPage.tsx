import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, getTodayISO } from '../lib/format.ts';
import type {
  GstRateOption,
  Product,
  SalesRepOption,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';

interface InvoiceFormPageProps {
  token: string;
  settings: StoreSettings;
  defaultDate?: string;
  products: Product[];
  existingInvoices: SupplierInvoice[];
  onSaved: () => void;
  onCancel: () => void;
}

interface DraftInvoiceLine {
  productId: number | null;
  productCode: string;
  barcode: string;
  productName: string;
  unitCost: number;
  quantity: number;
  sellingRate: number;
  gstRate: GstRateOption;
}

const GST_OPTIONS: Array<{ value: GstRateOption; label: string }> = [
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '6', label: '6%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '24', label: '24%' },
  { value: 'Exempted', label: 'Exempted' },
];

function gstPercent(gstRate: GstRateOption): number {
  if (gstRate === 'Exempted') return 0;
  const n = Number(gstRate);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function calcLineTotal(line: DraftInvoiceLine): number {
  const qty = Math.max(0, Number(line.quantity) || 0);
  const cost = Math.max(0, Number(line.unitCost) || 0);
  const pct = gstPercent(line.gstRate);
  return Number((qty * cost * (1 + pct / 100)).toFixed(2));
}

export function InvoiceFormPage({
  token,
  settings,
  defaultDate,
  products,
  existingInvoices,
  onSaved,
  onCancel,
}: InvoiceFormPageProps) {
  const sym = settings.currencySymbol;

  // Section A: Supplier Invoice Details
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(defaultDate || getTodayISO());
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [totalBillValue, setTotalBillValue] = useState('');
  const [billType, setBillType] = useState<'paid' | 'pending'>('pending');
  const [notes, setNotes] = useState('');
  const [updateStock, setUpdateStock] = useState(true);

  // Section B: Product Entry & Search
  const [productSearch, setProductSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [lines, setLines] = useState<DraftInvoiceLine[]>([]);
  const [error, setError] = useState('');

  // Section D1: Sales Representative Auth Modal
  const [salesReps, setSalesReps] = useState<SalesRepOption[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [repIdInput, setRepIdInput] = useState('');
  const [repPassword, setRepPassword] = useState('');
  const [showRepPassword, setShowRepPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [saving, setSaving] = useState(false);

  // Section D2: GRN Confirmation Modal
  const [createdInvoice, setCreatedInvoice] = useState<SupplierInvoice | null>(null);
  const [grnCopied, setGrnCopied] = useState(false);

  useEffect(() => {
    apiService.salesReps
      .listAuthorized(token)
      .then((res) => {
        setSalesReps(res.salesReps);
        if (res.salesReps.length === 1) {
          setRepIdInput(res.salesReps[0].code);
        }
      })
      .catch(() => {
        // Fallback: manual entry still supported
      });
  }, [token]);

  const duplicateInvoiceNumber = useMemo(() => {
    const trimmed = invoiceNumber.trim().toLowerCase();
    if (!trimmed) return false;
    return existingInvoices.some((inv) => inv.invoiceNumber.trim().toLowerCase() === trimmed);
  }, [invoiceNumber, existingInvoices]);

  const matchingProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, productSearch]);

  function handleSelectProductSuggestion(product: Product) {
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.productId === product.id);
      if (existingIdx >= 0) {
        return prev.map((l, i) =>
          i === existingIdx ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          productCode: product.productCode,
          barcode: product.barcode,
          productName: product.name,
          unitCost: product.purchasePrice,
          quantity: 1,
          sellingRate: product.sellingPrice,
          gstRate: product.gstRate || '5',
        },
      ];
    });
    setProductSearch('');
    setSearchFocused(false);
    setError('');
  }

  function handleAddManualRow() {
    setLines((prev) => [
      ...prev,
      {
        productId: null,
        productCode: 'CUSTOM',
        barcode: '',
        productName: '',
        unitCost: 0,
        quantity: 1,
        sellingRate: 0,
        gstRate: '5',
      },
    ]);
  }

  function updateLine(idx: number, patch: Partial<DraftInvoiceLine>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  // Section C: Summary Calculations
  const summary = useMemo(() => {
    const totalProductsAdded = lines.length;
    const totalQuantity = lines.reduce((sum, l) => sum + Math.max(0, Number(l.quantity) || 0), 0);
    const calculatedValue = Number(
      lines.reduce((sum, l) => sum + calcLineTotal(l), 0).toFixed(2)
    );
    const enteredVal = totalBillValue.trim() !== '' ? Number(totalBillValue) : 0;
    const enteredValid = Number.isFinite(enteredVal) && enteredVal >= 0;
    const difference = enteredValid ? Number((enteredVal - calculatedValue).toFixed(2)) : 0;
    const hasDiscrepancy = totalBillValue.trim() !== '' && Math.abs(difference) > 0.05;
    return {
      totalProductsAdded,
      totalQuantity,
      calculatedValue,
      enteredVal: enteredValid ? enteredVal : 0,
      difference,
      hasDiscrepancy,
    };
  }, [lines, totalBillValue]);

  function handleValidateAndOpenAuth() {
    setError('');

    if (!supplierName.trim()) {
      setError('Supplier Name is required.');
      return;
    }
    if (!invoiceDate) {
      setError('Invoice Date is required.');
      return;
    }
    if (!invoiceNumber.trim()) {
      setError('Invoice Number is required.');
      return;
    }
    if (duplicateInvoiceNumber) {
      setError(`Invoice Number "${invoiceNumber.trim()}" already exists. Enter a unique invoice number.`);
      return;
    }
    if (lines.length === 0) {
      setError('Add at least one product to the invoice product table before saving.');
      return;
    }
    const invalidRow = lines.find((l) => !l.productName.trim() || l.quantity <= 0 || l.unitCost < 0);
    if (invalidRow) {
      setError('Every product row must have a Product Name, positive Quantity, and non-negative Purchase Rate.');
      return;
    }
    const entered = Number(totalBillValue);
    if (!totalBillValue.trim() || !Number.isFinite(entered) || entered <= 0) {
      setError('Enter the Supplier Invoice Total Bill Value to verify before saving.');
      return;
    }
    if (summary.hasDiscrepancy) {
      setError(
        `Bill value discrepancy of ${formatCurrency(Math.abs(summary.difference), sym)} detected. Please ensure the Entered Total Bill Value matches the Calculated Invoice Product Value (${formatCurrency(summary.calculatedValue, sym)}) before saving.`
      );
      return;
    }

    setAuthError('');
    setRepPassword('');
    setShowRepPassword(false);
    setAuthModalOpen(true);
  }

  async function handleConfirmRepAndSave(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (!repIdInput.trim()) {
      setAuthError('Enter or select an authorized Sales Representative ID.');
      return;
    }
    if (!repPassword) {
      setAuthError('Enter the Sales Representative password.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiService.invoices.create(token, {
        invoiceDate,
        invoiceNumber: invoiceNumber.trim(),
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim(),
        enteredTotalValue: summary.enteredVal,
        paymentStatus: billType,
        paidAmount: billType === 'paid' ? summary.calculatedValue : 0,
        notes: notes.trim(),
        updateStock,
        salesRepKey: repIdInput.trim(),
        salesRepPassword: repPassword,
        items: lines.map((l) => ({
          productId: l.productId,
          barcode: l.barcode.trim(),
          productName: l.productName.trim(),
          quantity: Math.max(1, Math.round(Number(l.quantity) || 1)),
          unitCost: Math.max(0, Number(l.unitCost) || 0),
          sellingRate: Math.max(0, Number(l.sellingRate) || 0),
          gstRate: l.gstRate,
        })),
      });
      setAuthModalOpen(false);
      setCreatedInvoice(res.invoice);
      setGrnCopied(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authorization or invoice save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyGrn() {
    if (!createdInvoice) return;
    try {
      await navigator.clipboard.writeText(createdInvoice.grnNumber);
      setGrnCopied(true);
      setTimeout(() => setGrnCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly in sandboxed frames
      setGrnCopied(true);
    }
  }

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Invoices</span>
          </button>
          <h2 className="text-base font-bold text-[#173B57]">Add New Supplier Invoice</h2>
        </div>
        <span className="text-[11px] font-medium text-[#5A6B7F]">
          GRN will be auto-generated upon Sales Rep authorization
        </span>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
        {/* A. Supplier Invoice Details */}
        <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
            A. Supplier Invoice Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Supplier Name *
              </label>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Arvind Textiles Pvt Ltd"
                className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Invoice Date *
              </label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Invoice Number *
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="e.g. INV-2026-104"
                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono text-[#263445] focus:outline-none ${
                  duplicateInvoiceNumber
                    ? 'border-red-400 focus:border-red-500'
                    : 'border-[#DCE3EC] focus:border-[#2878B5]'
                }`}
                required
              />
              {duplicateInvoiceNumber && (
                <p className="mt-0.5 text-[10px] font-semibold text-red-600">
                  Duplicate invoice number!
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Total Bill Value ({sym}) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={totalBillValue}
                onChange={(e) => setTotalBillValue(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[#173B57] focus:border-[#2878B5] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Bill Type *
              </label>
              <div className="grid grid-cols-2 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setBillType('paid')}
                  className={`rounded-md py-1 transition-colors ${
                    billType === 'paid'
                      ? 'bg-green-600 text-white shadow-xs'
                      : 'text-[#5A6B7F] hover:text-[#173B57]'
                  }`}
                >
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => setBillType('pending')}
                  className={`rounded-md py-1 transition-colors ${
                    billType === 'pending'
                      ? 'bg-[#2878B5] text-white shadow-xs'
                      : 'text-[#5A6B7F] hover:text-[#173B57]'
                  }`}
                >
                  Pending
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-0.5">
            <div className="sm:col-span-3">
              <input
                type="text"
                value={supplierPhone}
                onChange={(e) => setSupplierPhone(e.target.value)}
                placeholder="Supplier phone (optional)"
                className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes: transport, docket, or payment terms (optional)"
                className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
              />
            </div>
            <label className="sm:col-span-4 flex items-center gap-2 text-xs text-[#263445] cursor-pointer justify-end">
              <input
                type="checkbox"
                checked={updateStock}
                onChange={(e) => setUpdateStock(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#DCE3EC] text-[#2878B5]"
              />
              <span>Auto-sync inventory stock, rates &amp; GST</span>
            </label>
          </div>
        </div>

        {/* B. Invoice Product Entry Table */}
        <div className="flex-1 min-h-[220px] bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] flex flex-col overflow-hidden">
          <div className="shrink-0 border-b border-[#DCE3EC] px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#F5F7FA]/60">
            <div className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
              B. Invoice Product Entry
            </div>

            <div className="flex items-center gap-2 flex-1 max-w-xl justify-end">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5A6B7F]" />
                <input
                  type="text"
                  value={productSearch}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search product by Name, Barcode, or Product ID (e.g. PRD-001)..."
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-8 pr-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />

                {searchFocused && productSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-[#DCE3EC] bg-white shadow-xl max-h-60 overflow-y-auto divide-y divide-[#EEF2F6]">
                    {matchingProducts.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-[#5A6B7F]">
                        No matching inventory products found.
                      </div>
                    ) : (
                      matchingProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => handleSelectProductSuggestion(p)}
                          className="w-full px-3 py-2 text-left hover:bg-[#EAF3FA] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#173B57] truncate">
                              {p.name}{' '}
                              <span className="font-normal text-[#5A6B7F]">
                                ({p.size} · {p.colour})
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[#5A6B7F]">
                              {p.productCode} · {p.barcode}
                            </div>
                          </div>
                          <div className="text-right shrink-0 text-xs tabular-nums">
                            <div className="font-semibold text-[#2878B5]">
                              Cost: {formatCurrency(p.purchasePrice, sym)}
                            </div>
                            <div className="text-[10px] text-[#5A6B7F]">
                              Sell: {formatCurrency(p.sellingPrice, sym)} · Qty: {p.availableQty}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleAddManualRow}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA] shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-[#2878B5]" />
                <span>Manual Row</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                  <th className="py-2 px-2.5 w-12">S.No</th>
                  <th className="py-2 px-2.5 w-36">Barcode</th>
                  <th className="py-2 px-2.5">Product Name</th>
                  <th className="py-2 px-2.5 w-28 text-right">Purchase Rate</th>
                  <th className="py-2 px-2.5 w-24 text-right">Quantity</th>
                  <th className="py-2 px-2.5 w-28 text-right">Selling Rate</th>
                  <th className="py-2 px-2.5 w-28">GST</th>
                  <th className="py-2 px-2.5 w-28 text-right">Total</th>
                  <th className="py-2 px-2 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-xs">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-[#5A6B7F]">
                      Use the search bar above to add products by Name, Barcode, or Product ID.
                    </td>
                  </tr>
                ) : (
                  lines.map((line, idx) => {
                    const lineTotal = calcLineTotal(line);
                    return (
                      <tr key={idx} className="hover:bg-[#F5F7FA]/70">
                        <td className="py-1.5 px-2.5 tabular-nums font-medium text-[#5A6B7F]">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={line.barcode}
                            onChange={(e) => updateLine(idx, { barcode: e.target.value })}
                            placeholder="Barcode"
                            className="w-full rounded-md border border-[#DCE3EC] px-2 py-1 text-xs font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={line.productName}
                            onChange={(e) => updateLine(idx, { productName: e.target.value })}
                            placeholder="Product Name"
                            className="w-full rounded-md border border-[#DCE3EC] px-2 py-1 text-xs font-medium text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitCost}
                            onChange={(e) =>
                              updateLine(idx, { unitCost: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-full rounded-md border border-[#DCE3EC] px-2 py-1 text-xs text-right tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(idx, {
                                quantity: Math.max(1, Math.round(Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full rounded-md border border-[#DCE3EC] px-2 py-1 text-xs text-right tabular-nums font-semibold text-[#173B57] focus:border-[#2878B5] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.sellingRate}
                            onChange={(e) =>
                              updateLine(idx, { sellingRate: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-full rounded-md border border-[#DCE3EC] px-2 py-1 text-xs text-right tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <select
                            value={line.gstRate}
                            onChange={(e) =>
                              updateLine(idx, { gstRate: e.target.value as GstRateOption })
                            }
                            className="w-full rounded-md border border-[#DCE3EC] bg-white px-2 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                          >
                            {GST_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold text-[#173B57]">
                          {formatCurrency(lineTotal, sym)}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLine(idx)}
                            className="rounded-md p-1 text-[#5A6B7F] hover:bg-red-50 hover:text-red-600"
                            aria-label="Remove product row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* C. Invoice Summary + D. Save / Cancel */}
        <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-1">
            <div className="rounded-lg bg-[#F5F7FA] border border-[#DCE3EC] px-3 py-1.5">
              <div className="text-[10px] font-semibold text-[#5A6B7F] uppercase">Products Added</div>
              <div className="text-sm font-bold tabular-nums text-[#173B57]">
                {summary.totalProductsAdded}
              </div>
            </div>
            <div className="rounded-lg bg-[#F5F7FA] border border-[#DCE3EC] px-3 py-1.5">
              <div className="text-[10px] font-semibold text-[#5A6B7F] uppercase">Total Quantity</div>
              <div className="text-sm font-bold tabular-nums text-[#173B57]">
                {summary.totalQuantity} units
              </div>
            </div>
            <div className="rounded-lg bg-[#EAF3FA] border border-[#C7DFF2] px-3 py-1.5">
              <div className="text-[10px] font-semibold text-[#173B57] uppercase">
                Calculated Product Value
              </div>
              <div className="text-sm font-bold tabular-nums text-[#173B57]">
                {formatCurrency(summary.calculatedValue, sym)}
              </div>
            </div>
            <div className="rounded-lg bg-[#F5F7FA] border border-[#DCE3EC] px-3 py-1.5">
              <div className="text-[10px] font-semibold text-[#5A6B7F] uppercase">
                Supplier Bill Value
              </div>
              <div className="text-sm font-bold tabular-nums text-[#173B57]">
                {formatCurrency(summary.enteredVal, sym)}
              </div>
            </div>
            <div
              className={`rounded-lg border px-3 py-1.5 ${
                totalBillValue.trim() === ''
                  ? 'bg-[#F5F7FA] border-[#DCE3EC] text-[#5A6B7F]'
                  : summary.hasDiscrepancy
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-green-50 border-green-300 text-green-700'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase flex items-center gap-1">
                {summary.hasDiscrepancy && <AlertTriangle className="h-3 w-3" />}
                {!summary.hasDiscrepancy && totalBillValue.trim() !== '' && (
                  <CheckCircle2 className="h-3 w-3" />
                )}
                <span>Difference</span>
              </div>
              <div className="text-sm font-extrabold tabular-nums">
                {totalBillValue.trim() === ''
                  ? '—'
                  : formatCurrency(summary.difference, sym)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-xs font-semibold text-[#263445] hover:bg-[#EAF3FA]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleValidateAndOpenAuth}
              className="rounded-lg bg-[#2878B5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1f6397] shadow-xs"
            >
              Save
            </button>
          </div>
        </div>
      </div>

      {/* Sales Representative Authentication Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#2878B5]" />
                <h3 className="text-sm font-bold text-[#173B57]">
                  Sales Representative Authorization
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1 text-[#5A6B7F] hover:bg-[#EAF3FA] font-bold text-xs"
                aria-label="Close authorization dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRepAndSave} className="p-5 space-y-3.5">
              <div className="rounded-lg bg-[#EAF3FA] border border-[#C7DFF2] px-3 py-2 text-xs text-[#173B57]">
                Confirming invoice <strong>{invoiceNumber.trim()}</strong> ({lines.length} items,{' '}
                <strong>{formatCurrency(summary.calculatedValue, sym)}</strong>) and generating GRN.
              </div>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {authError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">
                  Sales Representative ID *
                </label>
                <input
                  type="text"
                  list="authorized-sales-rep-ids"
                  value={repIdInput}
                  onChange={(e) => setRepIdInput(e.target.value)}
                  placeholder="Enter ID (e.g. REP-001 or USR-001)"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  required
                  autoFocus
                />
                <datalist id="authorized-sales-rep-ids">
                  {salesReps.map((rep) => (
                    <option key={rep.key} value={rep.code}>
                      {rep.repName} ({rep.fullName})
                    </option>
                  ))}
                </datalist>
                {salesReps.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {salesReps.map((rep) => (
                      <button
                        key={rep.key}
                        type="button"
                        onClick={() => setRepIdInput(rep.code)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          repIdInput.trim().toUpperCase() === rep.code.toUpperCase()
                            ? 'border-[#2878B5] bg-[#2878B5] text-white'
                            : 'border-[#DCE3EC] bg-[#F5F7FA] text-[#173B57] hover:bg-[#EAF3FA]'
                        }`}
                      >
                        {rep.code} · {rep.repName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">
                  Password *
                </label>
                <div className="relative">
                  <input
                    type={showRepPassword ? 'text' : 'password'}
                    value={repPassword}
                    onChange={(e) => setRepPassword(e.target.value)}
                    placeholder="Enter sales rep password"
                    className="w-full rounded-lg border border-[#DCE3EC] pl-3 pr-9 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowRepPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                    aria-label={showRepPassword ? 'Hide password' : 'Show password'}
                  >
                    {showRepPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#DCE3EC] pt-3">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-1.5 text-xs font-semibold text-[#263445] hover:bg-[#EAF3FA]"
                >
                  X
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2878B5] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {saving ? 'Authorizing...' : 'Enter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GRN Confirmation Modal */}
      {createdInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="bg-[#173B57] px-5 py-4 text-white flex items-center gap-2.5">
              <FileCheck2 className="h-5 w-5 text-[#7CC4FA]" />
              <div>
                <h3 className="text-sm font-bold">Supplier Invoice &amp; GRN Saved</h3>
                <p className="text-[11px] text-[#CBE2F6]">
                  Inventory stock and rates have been updated.
                </p>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-[#C7DFF2] bg-[#EAF3FA] p-4 text-center space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6B7F]">
                  Generated GRN Number
                </div>
                <div className="text-2xl font-extrabold font-mono text-[#173B57] tracking-wide">
                  {createdInvoice.grnNumber}
                </div>
                <button
                  type="button"
                  onClick={handleCopyGrn}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2878B5]/30 bg-white px-3 py-1 text-xs font-semibold text-[#2878B5] hover:bg-[#2878B5] hover:text-white transition-colors"
                >
                  {grnCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy GRN</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs rounded-xl border border-[#DCE3EC] bg-[#F5F7FA] p-3">
                <div>
                  <span className="text-[#5A6B7F]">Invoice Number:</span>
                  <div className="font-mono font-semibold text-[#173B57]">
                    {createdInvoice.invoiceNumber}
                  </div>
                </div>
                <div>
                  <span className="text-[#5A6B7F]">Invoice Date:</span>
                  <div className="font-semibold text-[#173B57]">
                    {formatDateDDMMYYYY(createdInvoice.invoiceDate)}
                  </div>
                </div>
                <div>
                  <span className="text-[#5A6B7F]">Supplier:</span>
                  <div className="font-semibold text-[#263445] truncate">
                    {createdInvoice.supplierName}
                  </div>
                </div>
                <div>
                  <span className="text-[#5A6B7F]">Authorized By:</span>
                  <div className="font-semibold text-[#263445]">
                    {createdInvoice.authorizedRepName || '—'}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onSaved}
                  className="rounded-lg bg-[#2878B5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1f6397]"
                >
                  Done &amp; View Invoices
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
