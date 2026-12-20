import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  CreditCard,
  Eye,
  EyeOff,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiService, generateIdempotencyKey } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY } from '../lib/format.ts';
import type {
  AuthUser,
  PaymentMode,
  ReturnBill,
  ReturnEligibleBillItem,
  ReturnType,
  SalesRepOption,
  StoreSettings,
} from '../types.ts';

interface ReturnCartRow {
  eligible: ReturnEligibleBillItem;
  quantity: number;
}

interface ReturnSaleModalProps {
  open: boolean;
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  salesReps: SalesRepOption[];
  onClose: () => void;
  onSuccess: (returnBill: ReturnBill) => void;
}

export function ReturnSaleModal({
  open,
  token,
  user,
  settings,
  salesReps,
  onClose,
  onSuccess,
}: ReturnSaleModalProps) {
  const [returnType, setReturnType] = useState<ReturnType>('product_return');
  const [searchQuery, setSearchQuery] = useState('');
  const [eligibleResults, setEligibleResults] = useState<ReturnEligibleBillItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [returnCart, setReturnCart] = useState<ReturnCartRow[]>([]);
  const [adjustOriginalBill, setAdjustOriginalBill] = useState(true);
  const [refundMode, setRefundMode] = useState<PaymentMode>('Cash');
  const [reason, setReason] = useState('');

  // Direct Cash Refund (No Product Return)
  const [manualRefundAmount, setManualRefundAmount] = useState('');
  const [refOriginalBillNumber, setRefOriginalBillNumber] = useState('');
  const [refCustomerName, setRefCustomerName] = useState('');
  const [refCustomerPhone, setRefCustomerPhone] = useState('');

  // Sales Rep Authorization
  const [selectedRepKey, setSelectedRepKey] = useState<string>(`user:${user.id}`);
  const [repPassword, setRepPassword] = useState('');
  const [showRepPassword, setShowRepPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const sym = settings.currencySymbol;

  useEffect(() => {
    if (!open) return;
    setReturnType('product_return');
    setSearchQuery('');
    setEligibleResults([]);
    setSuggestionsOpen(false);
    setReturnCart([]);
    setAdjustOriginalBill(true);
    setRefundMode('Cash');
    setReason('');
    setManualRefundAmount('');
    setRefOriginalBillNumber('');
    setRefCustomerName('');
    setRefCustomerPhone('');
    setRepPassword('');
    setShowRepPassword(false);
    setError('');
    idempotencyKeyRef.current = generateIdempotencyKey('ret');

    if (salesReps.length > 0) {
      const currentMatch = salesReps.find((r) => r.key === `user:${user.id}`);
      setSelectedRepKey(currentMatch ? currentMatch.key : salesReps[0].key);
    } else {
      setSelectedRepKey('auto');
    }

    setTimeout(() => searchInputRef.current?.focus(), 60);
  }, [open, salesReps, user.id]);

  // Search previously billed eligible items
  useEffect(() => {
    if (!open || returnType !== 'product_return') return;

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiService.returns.searchEligible(token, searchQuery.trim());
        if (!cancelled) {
          setEligibleResults(res.items);
        }
      } catch {
        if (!cancelled) {
          setEligibleResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, returnType, searchQuery, token]);

  const totalProductReturnValue = useMemo(
    () =>
      Number(
        returnCart.reduce((acc, row) => acc + row.eligible.rate * row.quantity, 0).toFixed(2)
      ),
    [returnCart]
  );

  const totalReturnValue =
    returnType === 'cash_refund'
      ? Number((Number(manualRefundAmount) || 0).toFixed(2))
      : totalProductReturnValue;

  if (!open) return null;

  function addEligibleItemToCart(item: ReturnEligibleBillItem) {
    setError('');
    if (item.remainingQty <= 0) {
      setError(`"${item.productName}" on ${item.billNumber} has no remaining returnable quantity.`);
      return;
    }

    const exists = returnCart.some((r) => r.eligible.billItemId === item.billItemId);
    if (exists) {
      setError(
        `"${item.productName}" (${item.billNumber}) is already in the Return Cart. Adjust quantity directly in the cart.`
      );
      setSuggestionsOpen(false);
      return;
    }

    setReturnCart((prev) => [...prev, { eligible: item, quantity: 1 }]);
    setSearchQuery('');
    setSuggestionsOpen(false);
    searchInputRef.current?.focus();
  }

  function handleSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      if (!q) return;

      const exactMatches = eligibleResults.filter(
        (it) =>
          it.barcode.toLowerCase() === q ||
          it.productCode.toLowerCase() === q ||
          String(it.productId ?? '') === q
      );

      if (exactMatches.length === 1) {
        addEligibleItemToCart(exactMatches[0]);
        return;
      }
      if (eligibleResults.length === 1) {
        addEligibleItemToCart(eligibleResults[0]);
      }
    }
  }

  function updateCartQuantity(billItemId: number, nextQty: number) {
    setError('');
    const row = returnCart.find((r) => r.eligible.billItemId === billItemId);
    if (!row) return;
    if (!Number.isFinite(nextQty) || nextQty < 1) return;
    if (nextQty > row.eligible.remainingQty) {
      setError(
        `Cannot exceed remaining billed quantity (${row.eligible.remainingQty}) for "${row.eligible.productName}" on ${row.eligible.billNumber}.`
      );
      return;
    }
    setReturnCart((prev) =>
      prev.map((r) =>
        r.eligible.billItemId === billItemId ? { ...r, quantity: Math.floor(nextQty) } : r
      )
    );
  }

  function removeCartItem(billItemId: number) {
    setError('');
    setReturnCart((prev) => prev.filter((r) => r.eligible.billItemId !== billItemId));
  }

  function handleSwitchMode(nextMode: ReturnType) {
    setError('');
    if (nextMode === 'cash_refund' && returnCart.length > 0) {
      setError(
        'Remove items from the Return Cart before switching to Cash Refund Without Product Return.'
      );
      return;
    }
    setReturnType(nextMode);
    if (nextMode === 'cash_refund') {
      setRefundMode('Cash');
    }
  }

  async function handleSaveReturn() {
    if (saving) return;
    setError('');

    if (returnType === 'product_return') {
      if (returnCart.length === 0) {
        setError('Add at least one previously billed product to the Return Cart.');
        return;
      }
    } else {
      const amt = Number(manualRefundAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError('Enter a valid cash refund amount greater than 0.');
        return;
      }
      if (reason.trim().length < 3) {
        setError('Please enter a refund reason or reference (minimum 3 characters).');
        return;
      }
    }

    if (!repPassword) {
      setError('Enter the authorized sales representative password to complete this return.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('ret');
    }

    setSaving(true);
    try {
      const res = await apiService.returns.create(
        token,
        {
          returnType,
          adjustOriginalBill: returnType === 'product_return' ? adjustOriginalBill : false,
          refundMode: returnType === 'cash_refund' ? 'Cash' : refundMode,
          reason: reason.trim(),
          manualRefundAmount:
            returnType === 'cash_refund' ? Number(manualRefundAmount) : undefined,
          originalBillNumber:
            returnType === 'cash_refund' ? refOriginalBillNumber.trim() : undefined,
          customerName: returnType === 'cash_refund' ? refCustomerName.trim() : undefined,
          customerPhone: returnType === 'cash_refund' ? refCustomerPhone.trim() : undefined,
          salesRepKey: selectedRepKey === 'auto' ? null : selectedRepKey,
          salesRepId: null,
          salesRepPassword: repPassword,
          items:
            returnType === 'product_return'
              ? returnCart.map((row) => ({
                  originalBillItemId: row.eligible.billItemId,
                  quantity: row.quantity,
                }))
              : [],
        },
        idempotencyKeyRef.current
      );

      idempotencyKeyRef.current = null;
      onSuccess(res.returnBill);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save return transaction.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/55 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="return-sale-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[#DCE3EC] bg-[#F5F7FA] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#2878B5]/10 text-[#2878B5] flex items-center justify-center shrink-0">
              <RotateCcw className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 id="return-sale-modal-title" className="text-base font-bold text-[#173B57] truncate">
                Return Sale &amp; Refund Processing
              </h3>
              <p className="text-[11px] text-[#5A6B7F] truncate">
                Return previously billed items at original selling rate or issue a direct cash refund
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57] transition-colors"
            aria-label="Close Return Sale modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 px-5 pt-3 pb-2 border-b border-[#EEF2F6] bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] p-0.5">
            <button
              type="button"
              onClick={() => handleSwitchMode('product_return')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                returnType === 'product_return'
                  ? 'bg-[#2878B5] text-white shadow-xs'
                  : 'text-[#5A6B7F] hover:text-[#173B57]'
              }`}
            >
              Product Return (Billed Items)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('cash_refund')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                returnType === 'cash_refund'
                  ? 'bg-[#2878B5] text-white shadow-xs'
                  : 'text-[#5A6B7F] hover:text-[#173B57]'
              }`}
            >
              Cash Refund (No Product Return)
            </button>
          </div>
          <span className="text-[11px] text-[#5A6B7F]">
            {returnType === 'product_return'
              ? 'Returned quantities are automatically restored to inventory.'
              : 'No inventory stock changes are made for direct cash refunds.'}
          </span>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {returnType === 'product_return' ? (
            <>
              {/* Product Search Field (Previously Billed Products Only) */}
              <div className="relative">
                <label
                  htmlFor="return-product-search"
                  className="block text-xs font-semibold text-[#173B57] mb-1"
                >
                  Search Previously Billed Product (Barcode, Product ID, Product Name, or Bill No)
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                  <input
                    ref={searchInputRef}
                    id="return-product-search"
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSuggestionsOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSuggestionsOpen(true);
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Scan barcode, enter Product ID (e.g. PRD-001), product name, or BILL-..."
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-9 pr-9 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                      aria-label="Clear return search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {suggestionsOpen && (
                  <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white shadow-lg divide-y divide-[#EEF2F6]">
                    {searching ? (
                      <div className="px-4 py-2.5 text-xs text-[#5A6B7F]">
                        Checking billed sales records...
                      </div>
                    ) : eligibleResults.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-[#5A6B7F]">
                        No eligible previously billed products found matching &ldquo;{searchQuery}&rdquo;.
                      </div>
                    ) : (
                      eligibleResults.map((item) => {
                        const alreadyInCart = returnCart.some(
                          (r) => r.eligible.billItemId === item.billItemId
                        );
                        return (
                          <button
                            key={item.billItemId}
                            type="button"
                            disabled={alreadyInCart}
                            onClick={() => addEligibleItemToCart(item)}
                            className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-4 transition-colors ${
                              alreadyInCart
                                ? 'bg-[#F5F7FA] opacity-55 cursor-not-allowed'
                                : 'hover:bg-[#EAF3FA]/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-[#173B57]">
                                  {item.productName}
                                </span>
                                <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#2878B5]">
                                  {item.billNumber}
                                </span>
                                <span className="text-[10px] text-[#5A6B7F]">
                                  {formatDateDDMMYYYY(item.billDate)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#5A6B7F] flex flex-wrap items-center gap-2">
                                <span className="font-mono">{item.barcode}</span>
                                {item.productCode && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono">{item.productCode}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span>Customer: {item.customerName}</span>
                                <span>·</span>
                                <span className="font-medium text-green-700">
                                  Eligible: {item.remainingQty} of {item.billedQty}
                                </span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-bold text-[#173B57] font-mono tabular-nums">
                                {formatCurrency(item.rate, sym)}
                              </div>
                              <div className="text-[10px] text-[#5A6B7F]">Billed Rate</div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Return Product Cart Table */}
              <div className="rounded-xl border border-[#DCE3EC] overflow-hidden">
                <div className="bg-[#EAF3FA] px-4 py-2 flex items-center justify-between border-b border-[#DCE3EC]">
                  <span className="text-xs font-semibold text-[#173B57]">Return Product Cart</span>
                  <span className="text-[11px] text-[#5A6B7F] tabular-nums">
                    {returnCart.length} item{returnCart.length === 1 ? '' : 's'} selected
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] bg-[#F5F7FA] text-[11px] font-semibold text-[#173B57]">
                        <th className="py-2 px-3 w-12">S.No</th>
                        <th className="py-2 px-3">Product Name</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                        <th className="py-2 px-3 text-center w-36">Quantity</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-2 w-10 text-center">
                          <span className="sr-only">Remove</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6] text-xs">
                      {returnCart.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[#5A6B7F]">
                            Search and select a previously billed product above to add it to the Return Cart.
                          </td>
                        </tr>
                      ) : (
                        returnCart.map((row, idx) => {
                          const lineAmount = row.eligible.rate * row.quantity;
                          return (
                            <tr key={row.eligible.billItemId} className="hover:bg-[#F5F7FA]/60">
                              <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">{idx + 1}</td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-[#263445]">
                                    {row.eligible.productName}
                                  </span>
                                  <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#2878B5]">
                                    Orig: {row.eligible.billNumber}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#5A6B7F]">
                                  <span className="font-mono">{row.eligible.barcode}</span> ·{' '}
                                  {[row.eligible.size, row.eligible.colour]
                                    .filter(Boolean)
                                    .join(' / ')}{' '}
                                  · Max Eligible: {row.eligible.remainingQty} (Billed{' '}
                                  {row.eligible.billedQty})
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-[#263445]">
                                {formatCurrency(row.eligible.rate, sym)}
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      row.quantity > 1
                                        ? updateCartQuantity(
                                            row.eligible.billItemId,
                                            row.quantity - 1
                                          )
                                        : removeCartItem(row.eligible.billItemId)
                                    }
                                    className="h-6 w-6 rounded-lg border border-[#DCE3EC] bg-white flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA]"
                                    aria-label="Decrease return quantity"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    max={row.eligible.remainingQty}
                                    value={row.quantity}
                                    onChange={(e) =>
                                      updateCartQuantity(
                                        row.eligible.billItemId,
                                        Number(e.target.value)
                                      )
                                    }
                                    className="w-12 text-center rounded-lg border border-[#DCE3EC] py-0.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                                    aria-label={`Return quantity for ${row.eligible.productName}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCartQuantity(
                                        row.eligible.billItemId,
                                        row.quantity + 1
                                      )
                                    }
                                    disabled={row.quantity >= row.eligible.remainingQty}
                                    className="h-6 w-6 rounded-lg border border-[#DCE3EC] bg-white flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA] disabled:opacity-40"
                                    aria-label="Increase return quantity"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                                {formatCurrency(lineAmount, sym)}
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeCartItem(row.eligible.billItemId)}
                                  className="rounded-lg p-1 text-[#5A6B7F] hover:bg-red-50 hover:text-red-600 transition-colors"
                                  aria-label={`Remove ${row.eligible.productName}`}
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

              {/* Scenario A vs Scenario B Adjustment */}
              <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/70 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#173B57]">
                  Return Amount Adjustment Scenario
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAdjustOriginalBill(true)}
                    className={`rounded-lg border p-3 text-left transition-all ${
                      adjustOriginalBill
                        ? 'border-[#2878B5] bg-white ring-2 ring-[#2878B5]/15'
                        : 'border-[#DCE3EC] bg-white/60 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#173B57]">
                      Scenario A · Adjust Against Original Bill
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5A6B7F]">
                      Deducts return amount from the original bill&apos;s net sales and links this Return Bill directly to it.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustOriginalBill(false)}
                    className={`rounded-lg border p-3 text-left transition-all ${
                      !adjustOriginalBill
                        ? 'border-[#2878B5] bg-white ring-2 ring-[#2878B5]/15'
                        : 'border-[#DCE3EC] bg-white/60 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#173B57]">
                      Scenario B · Separate Refund Transaction
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5A6B7F]">
                      Keeps original bill value unchanged and logs this return as a separate refund in Sales History &amp; Reports.
                    </div>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Direct Cash Refund Without Product Return */
            <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/60 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-[#173B57]">
                    Cash Refund Without Product Return
                  </h4>
                  <p className="text-xs text-[#5A6B7F]">
                    Issue a standalone cash refund with a required reason. Inventory quantities will not be modified.
                  </p>
                </div>
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
                  Cash Only · No Stock Change
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cash-refund-amount"
                    className="block text-xs font-semibold text-[#263445] mb-1"
                  >
                    Refund Amount ({sym}) *
                  </label>
                  <input
                    id="cash-refund-amount"
                    type="number"
                    min={1}
                    step="0.01"
                    value={manualRefundAmount}
                    onChange={(e) => setManualRefundAmount(e.target.value)}
                    placeholder="Enter cash refund amount"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cash-refund-orig-bill"
                    className="block text-xs font-semibold text-[#263445] mb-1"
                  >
                    Original Bill No (Optional Reference)
                  </label>
                  <input
                    id="cash-refund-orig-bill"
                    type="text"
                    value={refOriginalBillNumber}
                    onChange={(e) => setRefOriginalBillNumber(e.target.value)}
                    placeholder="e.g. BILL-20261217-0001"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cash-refund-customer"
                    className="block text-xs font-semibold text-[#263445] mb-1"
                  >
                    Customer Name (Optional)
                  </label>
                  <input
                    id="cash-refund-customer"
                    type="text"
                    value={refCustomerName}
                    onChange={(e) => setRefCustomerName(e.target.value)}
                    placeholder="Walk-in Customer"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cash-refund-phone"
                    className="block text-xs font-semibold text-[#263445] mb-1"
                  >
                    Customer Phone (Optional)
                  </label>
                  <input
                    id="cash-refund-phone"
                    type="tel"
                    value={refCustomerPhone}
                    onChange={(e) => setRefCustomerPhone(e.target.value)}
                    placeholder="10-digit phone number"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Refund Mode, Reason & Sales Rep Authorization */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              {returnType === 'product_return' && (
                <div>
                  <div className="text-xs font-semibold text-[#263445] mb-1.5">Refund Mode</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { mode: 'Cash', icon: Banknote },
                        { mode: 'UPI', icon: Smartphone },
                        { mode: 'Card', icon: CreditCard },
                      ] as const
                    ).map(({ mode, icon: Icon }) => {
                      const active = refundMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setRefundMode(mode)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-2 text-xs font-semibold transition-all ${
                            active
                              ? 'border-[#2878B5] bg-[#2878B5] text-white shadow-xs'
                              : 'border-[#DCE3EC] bg-white text-[#263445] hover:border-[#2878B5] hover:bg-[#EAF3FA]/50'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{mode}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="return-reason" className="block text-xs font-semibold text-[#263445] mb-1">
                  {returnType === 'cash_refund'
                    ? 'Refund Reason / Reference *'
                    : 'Return Reason / Remarks (Optional)'}
                </label>
                <input
                  id="return-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    returnType === 'cash_refund'
                      ? 'Required: e.g. Alteration adjustment, overcharge correction'
                      : 'e.g. Size exchange, customer return, garment defect'
                  }
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="return-rep-select" className="block text-xs font-semibold text-[#263445] mb-1">
                  Authorized Sales Representative
                </label>
                <div className="relative">
                  <UserCheck className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                  <select
                    id="return-rep-select"
                    value={selectedRepKey}
                    onChange={(e) => setSelectedRepKey(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-9 pr-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  >
                    {salesReps.map((rep) => (
                      <option key={rep.key} value={rep.key}>
                        {rep.code} · {rep.repName} ({rep.fullName})
                      </option>
                    ))}
                    <option value="auto">Verify by password only</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="return-rep-password"
                  className="block text-xs font-semibold text-[#263445] mb-1"
                >
                  Sales Representative Password *
                </label>
                <div className="relative">
                  <input
                    id="return-rep-password"
                    type={showRepPassword ? 'text' : 'password'}
                    value={repPassword}
                    onChange={(e) => setRepPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveReturn();
                      }
                    }}
                    placeholder="Enter sales rep password to authorize"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-3.5 pr-10 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRepPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#5A6B7F] hover:text-[#173B57]"
                    aria-label={showRepPassword ? 'Hide password' : 'Show password'}
                  >
                    {showRepPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Summary & Save Return Footer */}
        <div className="shrink-0 border-t border-[#DCE3EC] bg-[#173B57] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] text-[#EAF3FA]/80">Total Return Value</div>
            <div className="text-2xl font-bold tabular-nums tracking-tight">
              {formatCurrency(totalReturnValue, sym)}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveReturn}
              disabled={saving || totalReturnValue <= 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2878B5] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{saving ? 'Saving Return...' : 'Save Return'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
