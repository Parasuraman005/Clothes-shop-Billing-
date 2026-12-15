import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Minus,
  Plus,
  Printer,
  Search,
  Smartphone,
  Trash2,
  UserCheck,
  UserSearch,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type {
  AuthUser,
  Bill,
  Customer,
  PaymentMode,
  Product,
  SalesRepOption,
  StoreSettings,
} from '../types.ts';
import { ThermalReceiptModal } from '../components/ThermalReceipt.tsx';

export type BillingTabId = 1 | 2 | 3 | 4 | 5;

export interface CartRow {
  product: Product;
  quantity: number;
}

export interface BillingTabDraft {
  cart: CartRow[];
  discountAmount: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  paymentMode: PaymentMode;
}

function createEmptyTabDraft(): BillingTabDraft {
  return {
    cart: [],
    discountAmount: '0',
    customerId: null,
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    paymentMode: 'Cash',
  };
}

export function createInitialBillingTabs(): Record<BillingTabId, BillingTabDraft> {
  return {
    1: createEmptyTabDraft(),
    2: createEmptyTabDraft(),
    3: createEmptyTabDraft(),
    4: createEmptyTabDraft(),
    5: createEmptyTabDraft(),
  };
}

interface BillingPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  todayISO: string;
  tabs: Record<BillingTabId, BillingTabDraft>;
  activeTabId: BillingTabId;
  onSelectTab: (tabId: BillingTabId) => void;
  onUpdateTab: (tabId: BillingTabId, updater: (prev: BillingTabDraft) => BillingTabDraft) => void;
  onBillCompleted: (billDate: string) => void;
  onViewSalesDate: (billDate: string) => void;
}

const TAB_IDS: BillingTabId[] = [1, 2, 3, 4, 5];

function getEffectiveRate(product: Product): number {
  return product.offerRate !== null && product.offerRate > 0
    ? product.offerRate
    : product.sellingPrice;
}

export function BillingPage({
  token,
  user,
  settings,
  todayISO,
  tabs,
  activeTabId,
  onSelectTab,
  onUpdateTab,
  onBillCompleted,
  onViewSalesDate,
}: BillingPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [salesReps, setSalesReps] = useState<SalesRepOption[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Product Search
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Customer Smart Search
  const [customerSuggestions, setCustomerSuggestions] = useState<Customer[]>([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [searchingCustomers, setSearchingCustomers] = useState(false);

  // Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedRepKey, setSelectedRepKey] = useState<string>(`user:${user.id}`);
  const [repPassword, setRepPassword] = useState('');
  const [showRepPassword, setShowRepPassword] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [modalError, setModalError] = useState('');

  // Inline Alerts & Receipt
  const [bannerError, setBannerError] = useState('');
  const [completedBill, setCompletedBill] = useState<Bill | null>(null);

  const currentTab = tabs[activeTabId];
  const { cart, discountAmount, customerId, customerName, customerPhone, customerAddress, paymentMode } =
    currentTab;

  const sym = settings.currencySymbol;
  const canCreateBills = hasPermission(user, 'createBills');
  const canApplyDiscounts = hasPermission(user, 'applyDiscounts');

  function patchCurrentTab(updater: (prev: BillingTabDraft) => BillingTabDraft) {
    onUpdateTab(activeTabId, updater);
  }

  async function loadBillingData() {
    setLoadingCatalog(true);
    try {
      const [prodRes, repRes] = await Promise.all([
        apiService.products.list(token),
        apiService.salesReps.listAuthorized(token),
      ]);
      setProducts(prodRes.products);
      setSalesReps(repRes.salesReps);
      if (repRes.salesReps.length > 0) {
        const currentMatch = repRes.salesReps.find((r) => r.key === `user:${user.id}`);
        setSelectedRepKey(currentMatch ? currentMatch.key : repRes.salesReps[0].key);
      } else {
        setSelectedRepKey('auto');
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load product catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  }

  useEffect(() => {
    loadBillingData();
  }, [token]);

  const shortcutHandlersRef = useRef({
    focusSearch: () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    },
    processPayment: () => {
      if (canCreateBills && !paymentModalOpen) {
        openPaymentModal();
      }
    },
    clearCart: () => {
      clearTabCart(activeTabId);
    },
  });

  shortcutHandlersRef.current = {
    focusSearch: () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    },
    processPayment: () => {
      if (canCreateBills && !paymentModalOpen) {
        openPaymentModal();
      }
    },
    clearCart: () => {
      clearTabCart(activeTabId);
    },
  };

  useEffect(() => {
    const onShortcut = (ev: Event) => {
      const actionId = (ev as CustomEvent<{ actionId?: string }>).detail?.actionId;
      if (actionId === 'billing_focus_search') {
        shortcutHandlersRef.current.focusSearch();
      } else if (actionId === 'billing_process_payment') {
        shortcutHandlersRef.current.processPayment();
      } else if (actionId === 'billing_clear_cart') {
        shortcutHandlersRef.current.clearCart();
      }
    };
    window.addEventListener('threadline:shortcut', onShortcut);
    return () => window.removeEventListener('threadline:shortcut', onShortcut);
  }, []);

  // Customer smart search: trigger at >= 3 chars or >= 4 digits, max 3 suggestions
  useEffect(() => {
    const trimmed = customerName.trim();
    const digitCount = (trimmed.match(/\d/g) || []).length;
    const shouldSearch = customerDropdownOpen && (trimmed.length >= 3 || digitCount >= 4);

    if (!shouldSearch) {
      setCustomerSuggestions([]);
      setSearchingCustomers(false);
      return;
    }

    let cancelled = false;
    setSearchingCustomers(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiService.customers.search(token, trimmed);
        if (!cancelled) {
          setCustomerSuggestions(res.customers.slice(0, 3));
        }
      } catch {
        if (!cancelled) {
          setCustomerSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingCustomers(false);
        }
      }
    }, 160);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerName, customerDropdownOpen, token]);

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => {
        const rateStr = getEffectiveRate(p).toString();
        const regStr = p.sellingPrice.toString();
        return (
          p.barcode.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          rateStr.includes(q) ||
          regStr.includes(q)
        );
      })
      .slice(0, 10);
  }, [products, searchQuery]);

  function addProductToBill(product: Product) {
    setBannerError('');
    if (product.availableQty <= 0) {
      setBannerError(`"${product.name}" is currently out of stock.`);
      return;
    }

    patchCurrentTab((prev) => {
      const existingIdx = prev.cart.findIndex((row) => row.product.id === product.id);
      if (existingIdx >= 0) {
        const currentQty = prev.cart[existingIdx].quantity;
        if (currentQty + 1 > product.availableQty) {
          setBannerError(
            `Only ${product.availableQty} unit(s) available in stock for "${product.name}".`
          );
          return prev;
        }
        const updated = [...prev.cart];
        updated[existingIdx] = { ...updated[existingIdx], quantity: currentQty + 1 };
        return { ...prev, cart: updated };
      }
      return { ...prev, cart: [...prev.cart, { product, quantity: 1 }] };
    });

    setSearchQuery('');
    setSuggestionsOpen(false);
    searchInputRef.current?.focus();
  }

  function handleSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      if (!q) return;
      const exactBarcode = products.find(
        (p) => p.barcode.toLowerCase() === q || p.productCode.toLowerCase() === q
      );
      if (exactBarcode) {
        addProductToBill(exactBarcode);
        return;
      }
      if (filteredSuggestions.length === 1) {
        addProductToBill(filteredSuggestions[0]);
      }
    }
  }

  function updateRowQuantity(productId: number, nextQty: number) {
    setBannerError('');
    const row = cart.find((r) => r.product.id === productId);
    if (!row) return;
    if (!Number.isFinite(nextQty) || nextQty < 1) {
      return;
    }
    if (nextQty > row.product.availableQty) {
      setBannerError(
        `Maximum available stock for "${row.product.name}" is ${row.product.availableQty}.`
      );
      return;
    }
    patchCurrentTab((prev) => ({
      ...prev,
      cart: prev.cart.map((r) => (r.product.id === productId ? { ...r, quantity: Math.floor(nextQty) } : r)),
    }));
  }

  function removeRow(productId: number) {
    patchCurrentTab((prev) => ({
      ...prev,
      cart: prev.cart.filter((r) => r.product.id !== productId),
    }));
  }

  function clearTabCart(tabId: BillingTabId) {
    onUpdateTab(tabId, () => createEmptyTabDraft());
    setBannerError('');
    setCustomerDropdownOpen(false);
  }

  function handleSelectCustomer(cust: Customer) {
    patchCurrentTab((prev) => ({
      ...prev,
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      customerAddress: cust.address,
    }));
    setCustomerDropdownOpen(false);
    setCustomerSuggestions([]);
  }

  const totalItems = cart.length;
  const totalQuantity = useMemo(() => cart.reduce((acc, row) => acc + row.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((acc, row) => acc + getEffectiveRate(row.product) * row.quantity, 0),
    [cart]
  );
  const parsedDiscount = Math.max(0, Math.min(subtotal, Number(discountAmount) || 0));
  const taxableBase = Math.max(0, subtotal - parsedDiscount);
  const taxAmount = Number(((taxableBase * settings.taxRate) / 100).toFixed(2));
  const grandTotal = Number((taxableBase + taxAmount).toFixed(2));

  function openPaymentModal() {
    setBannerError('');
    setModalError('');
    if (cart.length === 0) {
      setBannerError('Add at least one garment to the bill before processing payment.');
      return;
    }
    setRepPassword('');
    setShowRepPassword(false);
    setPaymentModalOpen(true);
  }

  async function handleConfirmAndPrint() {
    setModalError('');
    if (!repPassword) {
      setModalError('Enter the sales representative password to authorize this bill.');
      return;
    }

    setProcessing(true);
    try {
      const res = await apiService.bills.create(token, {
        customerId,
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        paymentMode,
        discountAmount: canApplyDiscounts ? parsedDiscount : 0,
        salesRepKey: selectedRepKey === 'auto' ? null : selectedRepKey,
        salesRepId: null,
        salesRepPassword: repPassword,
        items: cart.map((row) => ({
          productId: row.product.id,
          quantity: row.quantity,
        })),
      });

      setPaymentModalOpen(false);
      setCompletedBill(res.bill);
      clearTabCart(activeTabId);
      await loadBillingData();
      onBillCompleted(res.bill.billDate);
      if (settings.printerConfig?.billingPrinter?.autoPrintOnCheckout) {
        window.setTimeout(() => {
          window.print();
        }, 250);
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Transaction failed.');
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="bg-white rounded-xl border border-[#DCE3EC] px-4 py-1.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Point of Sale Billing</h2>
          <span className="text-xs font-mono font-semibold text-[#2878B5]">
            {formatDateDDMMYYYY(todayISO)}
          </span>
          <span className="hidden sm:inline text-xs text-[#5A6B7F]">
            Active Cart Tab #{activeTabId} · Scan barcode or search by product name, ID, or rate
          </span>
        </div>
        {(cart.length > 0 || customerName || customerPhone || customerAddress) && (
          <button
            type="button"
            onClick={() => clearTabCart(activeTabId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Cart #{activeTabId}</span>
          </button>
        )}
      </div>

      {bannerError && (
        <div
          role="alert"
          className="shrink-0 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700"
        >
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError('')} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Split POS Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2">
        {/* Left 8 Columns: Search + Billing Table */}
        <div className="lg:col-span-8 flex flex-col gap-2 min-h-0">
          {/* Product Search Bar */}
          <div className="relative shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
              <input
                ref={searchInputRef}
                id="pos-product-search"
                type="text"
                value={searchQuery}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSuggestionsOpen(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={
                  loadingCatalog
                    ? 'Loading product catalog...'
                    : 'Scan barcode (e.g. 890100100101), product ID, name, or rate...'
                }
                aria-label="Search product by barcode, ID, name, or rate"
                className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-9 pr-9 py-1.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {suggestionsOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-2.5 right-2.5 top-[calc(100%-4px)] z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white shadow-xl divide-y divide-[#EAF3FA]">
                {filteredSuggestions.length === 0 ? (
                  <div className="px-4 py-2.5 text-xs text-[#5A6B7F]">
                    No products matching &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  filteredSuggestions.map((p) => {
                    const outOfStock = p.availableQty <= 0;
                    const unitRate = getEffectiveRate(p);
                    const hasOffer = p.offerRate !== null && p.offerRate > 0 && p.offerRate < p.sellingPrice;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProductToBill(p)}
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-4 transition-colors ${
                          outOfStock ? 'opacity-50 cursor-not-allowed bg-[#F5F7FA]' : 'hover:bg-[#EAF3FA]/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#263445] truncate">
                            {p.name}{' '}
                            <span className="font-mono text-[10px] text-[#5A6B7F]">({p.productCode})</span>
                          </div>
                          <div className="text-[11px] text-[#5A6B7F] flex items-center gap-2">
                            <span className="font-mono">{p.barcode}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Size {p.size} / {p.colour}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={outOfStock ? 'text-red-600 font-medium' : 'text-green-600 font-medium'}>
                              {outOfStock ? 'Out of stock' : `${p.availableQty} in stock`}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-[#173B57] font-mono tabular-nums">
                            {formatCurrency(unitRate, sym)}
                          </div>
                          {hasOffer && (
                            <div className="text-[10px] text-[#5A6B7F] line-through tabular-nums">
                              {formatCurrency(p.sellingPrice, sym)}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Billing Table */}
          <div className="flex-1 min-h-0 flex flex-col bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                    <th className="py-2 px-3 w-12">S.No</th>
                    <th className="py-2 px-3">Barcode</th>
                    <th className="py-2 px-3">Item Name</th>
                    <th className="py-2 px-3 text-right">Rate</th>
                    <th className="py-2 px-3 text-center w-32">Quantity</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-2 w-10 text-center">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
                  {cart.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-xs text-[#5A6B7F]">
                        Cart #{activeTabId} is empty. Scan a barcode or search above to start billing.
                      </td>
                    </tr>
                  ) : (
                    cart.map((row, idx) => {
                      const unitRate = getEffectiveRate(row.product);
                      const lineAmount = unitRate * row.quantity;
                      return (
                        <tr key={row.product.id} className="hover:bg-[#F5F7FA]/80">
                          <td className="py-2 px-3 text-[#5A6B7F] tabular-nums">{idx + 1}</td>
                          <td className="py-2 px-3 font-mono text-[#5A6B7F]">{row.product.barcode}</td>
                          <td className="py-2 px-3">
                            <div className="font-medium text-[#263445]">{row.product.name}</div>
                            <div className="text-[11px] text-[#5A6B7F]">
                              {row.product.size} · {row.product.colour} · Avail: {row.product.availableQty}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-[#263445]">
                            {formatCurrency(unitRate, sym)}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  row.quantity > 1
                                    ? updateRowQuantity(row.product.id, row.quantity - 1)
                                    : removeRow(row.product.id)
                                }
                                className="h-6 w-6 rounded-lg border border-[#DCE3EC] bg-white flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA]"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={row.product.availableQty}
                                value={row.quantity}
                                onChange={(e) => updateRowQuantity(row.product.id, Number(e.target.value))}
                                className="w-11 text-center rounded-lg border border-[#DCE3EC] py-0.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                                aria-label={`Quantity for ${row.product.name}`}
                              />
                              <button
                                type="button"
                                onClick={() => updateRowQuantity(row.product.id, row.quantity + 1)}
                                className="h-6 w-6 rounded-lg border border-[#DCE3EC] bg-white flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA]"
                                aria-label="Increase quantity"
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
                              onClick={() => removeRow(row.product.id)}
                              className="rounded-lg p-1 text-[#5A6B7F] hover:bg-red-50 hover:text-red-600 transition-colors"
                              aria-label={`Remove ${row.product.name}`}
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

            {/* Bottom Summary Bar of Table */}
            <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-5">
                <div>
                  <span className="text-[#5A6B7F]">Total Number of Items: </span>
                  <strong className="tabular-nums text-[#173B57]">{totalItems}</strong>
                </div>
                <div>
                  <span className="text-[#5A6B7F]">Total Quantity: </span>
                  <strong className="tabular-nums text-[#173B57]">{totalQuantity}</strong>
                </div>
              </div>
              <div className="text-[#5A6B7F] tabular-nums">
                Subtotal: <strong className="text-[#173B57]">{formatCurrency(subtotal, sym)}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Smart Customer Search + Compact Bill Summary + 5 Cart Tabs */}
        <div className="lg:col-span-4 flex flex-col gap-2 min-h-0">
          {/* Customer Information with Smart Search */}
          <div className="relative shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#173B57]">Customer Information</h3>
              {customerId && (
                <span className="text-[11px] font-mono font-semibold text-[#2878B5]">
                  ID: CUST-{String(customerId).padStart(3, '0')}
                </span>
              )}
            </div>

            <div className="relative">
              <label htmlFor="cust-name" className="block text-[11px] font-medium text-[#263445] mb-0.5">
                Customer Name / Smart Search
              </label>
              <div className="relative">
                <UserSearch className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5A6B7F]" />
                <input
                  id="cust-name"
                  type="text"
                  value={customerName}
                  onFocus={() => setCustomerDropdownOpen(true)}
                  onBlur={() => {
                    // Delay closing so suggestion click registers cleanly
                    setTimeout(() => setCustomerDropdownOpen(false), 180);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    patchCurrentTab((prev) => ({
                      ...prev,
                      customerId: null,
                      customerName: val,
                    }));
                    setCustomerDropdownOpen(true);
                  }}
                  placeholder="Type name, phone, or ID (min 3 chars / 4 digits)..."
                  className="w-full rounded-lg border border-[#DCE3EC] pl-8 pr-7 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
                {customerName && (
                  <button
                    type="button"
                    onClick={() =>
                      patchCurrentTab((prev) => ({
                        ...prev,
                        customerId: null,
                        customerName: '',
                        customerPhone: '',
                        customerAddress: '',
                      }))
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                    aria-label="Clear customer info"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Max 3 Customer Suggestions Dropdown */}
              {customerDropdownOpen &&
                (customerName.trim().length >= 3 || (customerName.match(/\d/g) || []).length >= 4) &&
                (searchingCustomers || customerSuggestions.length > 0) && (
                  <div className="absolute left-0 right-0 top-[calc(100%+2px)] z-30 rounded-xl border border-[#DCE3EC] bg-white shadow-xl divide-y divide-[#EAF3FA] overflow-hidden">
                    {searchingCustomers && customerSuggestions.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-[#5A6B7F]">Searching customers...</div>
                    ) : (
                      customerSuggestions.slice(0, 3).map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectCustomer(cust);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[#EAF3FA]/70 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#173B57] truncate">
                              {cust.name}
                            </span>
                            <span className="text-[10px] font-mono text-[#2878B5] shrink-0">
                              {cust.customerCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5A6B7F] truncate">
                            {cust.phone || 'No phone'}
                            {cust.address ? ` · ${cust.address}` : ''}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cust-phone" className="block text-[11px] font-medium text-[#263445] mb-0.5">
                  Phone Number
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) =>
                    patchCurrentTab((prev) => ({ ...prev, customerPhone: e.target.value }))
                  }
                  placeholder="10-digit mobile"
                  className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cust-address" className="block text-[11px] font-medium text-[#263445] mb-0.5">
                  Address
                </label>
                <input
                  id="cust-address"
                  type="text"
                  value={customerAddress}
                  onChange={(e) =>
                    patchCurrentTab((prev) => ({ ...prev, customerAddress: e.target.value }))
                  }
                  placeholder="Optional address"
                  className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Optimized Compact Navy Blue Bill Summary Panel */}
          <div className="shrink-0 flex flex-col justify-between bg-[#173B57] text-white rounded-xl shadow-[0_2px_8px_rgba(23,59,87,0.16)] px-3.5 py-3 gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <h3 className="text-xs font-bold text-[#EAF3FA]">Bill Summary</h3>
              <span className="text-[11px] text-[#EAF3FA]/75 tabular-nums">
                {totalItems} item{totalItems === 1 ? '' : 's'} · {totalQuantity} qty
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] text-[#EAF3FA]/85 items-center">
              <div>
                <div className="text-[#EAF3FA]/65">Subtotal</div>
                <div className="font-semibold text-white tabular-nums">{formatCurrency(subtotal, sym)}</div>
              </div>
              <div>
                <label htmlFor="bill-discount" className="block text-[#EAF3FA]/65">
                  Discount ({sym})
                </label>
                <input
                  id="bill-discount"
                  type="number"
                  min={0}
                  max={subtotal}
                  step="1"
                  disabled={!canApplyDiscounts}
                  title={canApplyDiscounts ? 'Discount amount' : 'Discount permission not granted'}
                  value={canApplyDiscounts ? discountAmount : '0'}
                  onChange={(e) =>
                    patchCurrentTab((prev) => ({ ...prev, discountAmount: e.target.value }))
                  }
                  className="mt-0.5 w-full rounded-lg border border-white/20 bg-white/10 px-2 py-0.5 text-xs tabular-nums text-white focus:border-[#EAF3FA] focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed"
                />
              </div>
              <div className="text-right">
                <div className="text-[#EAF3FA]/65">Tax ({settings.taxRate}%)</div>
                <div className="font-semibold text-white tabular-nums">{formatCurrency(taxAmount, sym)}</div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/15 pt-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#EAF3FA]/75 font-semibold">
                  Total Amount
                </div>
                <div className="text-3xl font-extrabold tabular-nums tracking-tight text-white leading-tight">
                  {formatCurrency(grandTotal, sym)}
                </div>
              </div>

              <button
                type="button"
                onClick={openPaymentModal}
                disabled={cart.length === 0 || !canCreateBills}
                title={canCreateBills ? 'Process Payment' : 'Create Bills permission required'}
                className="rounded-lg bg-[#2878B5] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-45 disabled:cursor-not-allowed shadow-sm shrink-0"
              >
                {canCreateBills ? 'Process' : 'Read-Only'}
              </button>
            </div>
          </div>

          {/* 5 Independent Billing Cart Tabs (1, 2, 3, 4, 5) */}
          <div className="flex-1 min-h-0 flex flex-col justify-between bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3 gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#173B57]">Active Billing Carts</span>
              <span className="text-[11px] text-[#5A6B7F]">
                Switch tabs to hold up to 5 bills simultaneously
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5" role="tablist" aria-label="Billing cart tabs">
              {TAB_IDS.map((tabId) => {
                const tab = tabs[tabId];
                const isActive = tabId === activeTabId;
                const itemCount = tab.cart.reduce((sum, r) => sum + r.quantity, 0);
                const hasData = itemCount > 0 || tab.customerName.trim().length > 0;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      onSelectTab(tabId);
                      setBannerError('');
                      setCustomerDropdownOpen(false);
                    }}
                    className={`relative flex flex-col items-center justify-center rounded-lg border py-2 px-1 transition-all ${
                      isActive
                        ? 'border-[#2878B5] bg-[#2878B5] text-white shadow-sm ring-2 ring-[#2878B5]/25'
                        : hasData
                          ? 'border-[#2878B5]/40 bg-[#EAF3FA] text-[#173B57] hover:bg-[#d8eaf8]'
                          : 'border-[#DCE3EC] bg-[#F5F7FA] text-[#263445] hover:bg-[#EAF3FA]/60'
                    }`}
                  >
                    <span className="text-sm font-bold leading-none">{tabId}</span>
                    <span
                      className={`mt-1 text-[10px] tabular-nums leading-none ${
                        isActive ? 'text-[#EAF3FA]' : 'text-[#5A6B7F]'
                      }`}
                    >
                      {itemCount > 0 ? `${itemCount} qty` : tab.customerName.trim() ? 'Draft' : 'Empty'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#5A6B7F] border-t border-[#EEF2F6] pt-1.5">
              <span className="truncate">
                Tab #{activeTabId}:{' '}
                <strong className="text-[#173B57]">
                  {customerName.trim() || (cart.length > 0 ? 'Walk-in Customer' : 'Empty Cart')}
                </strong>
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearTabCart(activeTabId)}
                  className="text-red-600 hover:underline font-medium shrink-0 ml-2"
                >
                  Clear Tab #{activeTabId}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Centered Payment Processing Modal */}
      {paymentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <h3 id="payment-modal-title" className="text-lg font-bold text-[#173B57]">
                Complete Payment & Print (Tab #{activeTabId})
              </h3>
              <button
                type="button"
                onClick={() => !processing && setPaymentModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57]"
                aria-label="Close payment modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-xl bg-[#EAF3FA] border border-[#C7DFF2] p-4 text-center">
                <div className="text-xs font-medium text-[#173B57]">Total Bill Amount</div>
                <div className="mt-1 text-3xl font-bold tabular-nums text-[#173B57]">
                  {formatCurrency(grandTotal, sym)}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#263445] mb-2">Payment Mode</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { mode: 'Cash', icon: Banknote },
                      { mode: 'UPI', icon: Smartphone },
                      { mode: 'Card', icon: CreditCard },
                    ] as const
                  ).map(({ mode, icon: Icon }) => {
                    const active = paymentMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          patchCurrentTab((prev) => ({ ...prev, paymentMode: mode }))
                        }
                        className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border py-3 px-2 text-xs font-semibold transition-all ${
                          active
                            ? 'border-[#2878B5] bg-[#2878B5] text-white shadow-xs'
                            : 'border-[#DCE3EC] bg-white text-[#263445] hover:border-[#2878B5] hover:bg-[#EAF3FA]/50'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{mode}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="sales-rep-select" className="block text-xs font-semibold text-[#263445] mb-1">
                    Sales Representative
                  </label>
                  <div className="relative">
                    <UserCheck className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
                    <select
                      id="sales-rep-select"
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
                  <label htmlFor="sales-rep-password" className="block text-xs font-semibold text-[#263445] mb-1">
                    Sales Representative Password
                  </label>
                  <div className="relative">
                    <input
                      id="sales-rep-password"
                      type={showRepPassword ? 'text' : 'password'}
                      value={repPassword}
                      onChange={(e) => setRepPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmAndPrint();
                        }
                      }}
                      placeholder="Enter sales rep password"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                      autoFocus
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

              {modalError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {modalError}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  disabled={processing}
                  className="flex-1 rounded-lg border border-[#DCE3EC] bg-white px-4 py-2.5 text-sm font-semibold text-[#263445] hover:bg-[#EAF3FA]/60 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAndPrint}
                  disabled={processing}
                  className="flex-[1.4] inline-flex items-center justify-center gap-2 rounded-lg bg-[#2878B5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60"
                >
                  {processing ? (
                    <span>Validating...</span>
                  ) : (
                    <>
                      <Printer className="h-4 w-4" />
                      <span>Confirm / Print</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Thermal Receipt Print Modal after completion */}
      {completedBill && (
        <>
          <div className="fixed bottom-14 right-4 z-40 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-800 shadow-lg flex items-center gap-2.5 no-print">
            <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            <span>
              Bill {completedBill.billNumber} ({formatDateDDMMYYYY(completedBill.billDate)}) saved &amp; stock updated.
            </span>
            {hasPermission(user, 'sales') && (
              <button
                type="button"
                onClick={() => {
                  const billDate = completedBill.billDate;
                  setCompletedBill(null);
                  onViewSalesDate(billDate);
                }}
                className="rounded-md bg-white border border-green-300 px-2 py-0.5 text-[11px] font-semibold text-green-800 hover:bg-green-100"
              >
                View Sales
              </button>
            )}
          </div>
          <ThermalReceiptModal
            bill={completedBill}
            settings={settings}
            onClose={() => setCompletedBill(null)}
          />
        </>
      )}
    </div>
  );
}
