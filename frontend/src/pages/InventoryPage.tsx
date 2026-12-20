import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency, formatDateDDMMYYYY, formatTimeFromISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import { usePrintQueue } from '../lib/printQueue.tsx';
import type { AuthUser, Product, StoreSettings } from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ProductFormPage } from './ProductFormPage.tsx';

interface InventoryPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  initialLowStock?: boolean;
  onNavigateToBarcodes?: (productId?: number) => void;
  onInventoryChanged: () => void;
}

export function InventoryPage({
  token,
  user,
  settings,
  initialLowStock = false,
  onNavigateToBarcodes,
  onInventoryChanged,
}: InventoryPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [lowStockFilter, setLowStockFilter] = useState(initialLowStock);
  const [error, setError] = useState('');

  // In-place subView navigation for Add / Edit Product page
  const [subView, setSubView] = useState<'list' | 'create' | 'edit'>('list');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sym = settings.currencySymbol;
  const canAdd = hasPermission(user, 'addProducts');
  const canEdit = hasPermission(user, 'editProducts');
  const canDelete = hasPermission(user, 'deleteProducts');
  const canPrintBarcodes = hasPermission(user, 'printBarcodes');
  const { enqueueLabelPrint } = usePrintQueue();
  const [labelNotice, setLabelNotice] = useState('');

  async function loadProducts() {
    setLoading(true);
    try {
      const res = await apiService.products.list(token);
      setProducts(res.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLowStockFilter(initialLowStock);
  }, [initialLowStock]);

  useEffect(() => {
    loadProducts();
  }, [token]);

  useEffect(() => {
    const onShortcut = (ev: Event) => {
      const actionId = (ev as CustomEvent<{ actionId?: string }>).detail?.actionId;
      if (actionId === 'inventory_add_product' && canAdd) {
        setEditingProduct(null);
        setSubView('create');
      }
    };
    window.addEventListener('threadline:shortcut', onShortcut);
    return () => window.removeEventListener('threadline:shortcut', onShortcut);
  }, [canAdd]);

  const categories = useMemo(() => {
    const set = new Set<string>(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const threshold = settings.lowStockThreshold ?? 5;
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (lowStockFilter && p.availableQty > threshold) return false;
      if (!q) return true;
      return (
        p.productCode.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.colour.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, categoryFilter, lowStockFilter, settings.lowStockThreshold]);

  function openAddPage() {
    setEditingProduct(null);
    setSubView('create');
  }

  function openEditPage(product: Product) {
    setEditingProduct(product);
    setSubView('edit');
  }

  async function handleConfirmDelete() {
    if (!deletingProduct) return;
    setDeleting(true);
    try {
      await apiService.products.remove(token, deletingProduct.id);
      setDeletingProduct(null);
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product.');
      setDeletingProduct(null);
    } finally {
      setDeleting(false);
    }
  }

  function renderStockStatus(product: Product) {
    const threshold = product.minStockLevel || settings.lowStockThreshold;
    if (product.availableQty <= 0) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Out of Stock</span>
        </span>
      );
    }
    if (product.availableQty <= threshold) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Low Stock</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>In Stock</span>
      </span>
    );
  }

  if (subView !== 'list') {
    return (
      <ProductFormPage
        token={token}
        settings={settings}
        editingProduct={subView === 'edit' ? editingProduct : null}
        existingProducts={products}
        onSaved={async () => {
          setSubView('list');
          setEditingProduct(null);
          await loadProducts();
          onInventoryChanged();
        }}
        onCancel={() => {
          setSubView('list');
          setEditingProduct(null);
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Inventory Section</h2>
          <span className="hidden md:inline text-xs font-normal text-[#5A6B7F]">
            Manage garment SKUs, pricing, sizing, colour variants, and live stock
          </span>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setLowStockFilter((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              lowStockFilter
                ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                : 'bg-white border-[#DCE3EC] text-[#5A6B7F] hover:bg-[#EAF3FA]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{lowStockFilter ? 'Low Stock Only (Active)' : 'Filter Low Stock'}</span>
          </button>

          {onNavigateToBarcodes && (
            <button
              type="button"
              onClick={() => onNavigateToBarcodes()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA] transition-colors"
            >
              <span>Barcode Studio</span>
            </button>
          )}

          {canAdd && (
            <button
              type="button"
              onClick={openAddPage}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Search and Category Filter */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6B7F]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by product ID, barcode, product name, size, colour, or category..."
            className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-9 pr-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto bg-[#EAF3FA] p-1 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#2878B5] text-white shadow-xs'
                  : 'text-[#173B57] hover:bg-white/70'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                <th className="py-2 px-3">S.No</th>
                <th className="py-2 px-3">Product ID</th>
                <th className="py-2 px-3">Barcode</th>
                <th className="py-2 px-3">Product Name</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Size</th>
                <th className="py-2 px-3">Colour</th>
                <th className="py-2 px-3 text-right">Purchase</th>
                <th className="py-2 px-3 text-right">Selling / Offer</th>
                <th className="py-2 px-3">GST</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3">Stock Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading inventory...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-xs text-[#5A6B7F]">
                    No matching products found. Click &ldquo;Add Product&rdquo; to register new clothing stock.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product, idx) => (
                  <tr key={product.id} className="hover:bg-[#F5F7FA]/80">
                    <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#2878B5] whitespace-nowrap">
                      {product.productCode}
                    </td>
                    <td className="py-2 px-3 font-mono text-[#5A6B7F] whitespace-nowrap">
                      {product.barcode}
                    </td>
                    <td className="py-2 px-3 text-[#263445]">
                      <div className="font-medium">{product.name}</div>
                      {product.brand && <div className="text-[11px] text-[#5A6B7F]">{product.brand}</div>}
                    </td>
                    <td className="py-2 px-3 text-[#5A6B7F]">{product.category}</td>
                    <td className="py-2 px-3 text-[#263445] font-medium">{product.size}</td>
                    <td className="py-2 px-3 text-[#5A6B7F]">{product.colour}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-[#5A6B7F]">
                      {formatCurrency(product.purchasePrice, sym)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#173B57]">
                      {product.offerRate !== null && product.offerRate > 0 ? (
                        <div>
                          <span className="text-green-700">{formatCurrency(product.offerRate, sym)}</span>
                          <span className="ml-1 text-[10px] line-through text-[#5A6B7F] font-normal">
                            {formatCurrency(product.sellingPrice, sym)}
                          </span>
                        </div>
                      ) : (
                        formatCurrency(product.sellingPrice, sym)
                      )}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-[#5A6B7F]">
                      {product.gstRate === 'Exempted'
                        ? 'Exempted'
                        : `${product.gstRate}% (${product.gstInclusive ? 'Incl.' : 'Excl.'})`}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#263445]">
                      {product.availableQty}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{renderStockStatus(product)}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingProduct(product)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditPage(product)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingProduct(product)}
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

      {/* View Product Modal */}
      {viewingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#173B57]">{viewingProduct.name}</h3>
                <p className="text-xs font-mono text-[#5A6B7F]">
                  {viewingProduct.productCode} · {viewingProduct.barcode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingProduct(null)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
                aria-label="Close product view"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-[#5A6B7F]">Category</div>
                <div className="font-medium text-[#263445]">{viewingProduct.category}</div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Brand</div>
                <div className="font-medium text-[#263445]">{viewingProduct.brand || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Size</div>
                <div className="font-medium text-[#263445]">{viewingProduct.size}</div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Colour</div>
                <div className="font-medium text-[#263445]">{viewingProduct.colour}</div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Purchase Rate</div>
                <div className="tabular-nums font-medium text-[#263445]">
                  {formatCurrency(viewingProduct.purchasePrice, sym)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Selling Rate</div>
                <div className="tabular-nums font-bold text-[#173B57]">
                  {formatCurrency(viewingProduct.sellingPrice, sym)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Offer Rate</div>
                <div className="tabular-nums font-semibold text-green-700">
                  {viewingProduct.offerRate !== null && viewingProduct.offerRate > 0
                    ? formatCurrency(viewingProduct.offerRate, sym)
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">GST</div>
                <div className="font-medium text-[#263445]">
                  {viewingProduct.gstRate === 'Exempted'
                    ? 'Exempted'
                    : `${viewingProduct.gstRate}% (${viewingProduct.gstInclusive ? 'Included in Rate' : 'Calculated Separately'})`}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Available Quantity</div>
                <div className="tabular-nums font-semibold text-[#263445]">
                  {viewingProduct.availableQty} units
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Status</div>
                <div className="mt-0.5">{renderStockStatus(viewingProduct)}</div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Created Date</div>
                <div className="font-mono text-xs font-medium text-[#263445]">
                  {formatDateDDMMYYYY(viewingProduct.createdAt)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Last Updated</div>
                <div className="font-mono text-xs font-medium text-[#263445]">
                  {formatDateDDMMYYYY(viewingProduct.updatedAt)} · {formatTimeFromISO(viewingProduct.updatedAt)}
                </div>
              </div>
            </div>
            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex items-center justify-between gap-2">
              <div className="text-xs text-[#2878B5] font-medium truncate">
                {labelNotice}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canPrintBarcodes && (
                  <button
                    type="button"
                    onClick={async () => {
                      const copies = settings.printerConfig?.labelPrinter?.copiesPerLabel ?? 1;
                      const job = await enqueueLabelPrint(
                        [
                          {
                            barcode: viewingProduct.barcode,
                            name: viewingProduct.name,
                            size: viewingProduct.size,
                            colour: viewingProduct.colour,
                            price: viewingProduct.sellingPrice,
                            copies,
                          },
                        ],
                        settings,
                        {
                          title: `Label: ${viewingProduct.name}`,
                          allowBrowserFallback: false,
                        }
                      );
                      setLabelNotice(
                        job.status === 'completed'
                          ? `Sent ${copies} label(s) to ${job.printerName}.`
                          : job.errorMessage || 'Hardware printer unavailable; use Barcode Studio for browser print.'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2878B5] bg-[#EAF3FA] px-3.5 py-2 text-xs font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Print Label</span>
                  </button>
                )}
                {canPrintBarcodes && onNavigateToBarcodes && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = viewingProduct.id;
                      setLabelNotice('');
                      setViewingProduct(null);
                      onNavigateToBarcodes(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <span>Open in Barcode Studio</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLabelNotice('');
                    setViewingProduct(null);
                  }}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingProduct)}
        title="Delete Product"
        message={
          deletingProduct
            ? `Are you sure you want to remove "${deletingProduct.name}" (${deletingProduct.barcode}) from inventory?`
            : ''
        }
        confirmLabel="Delete Product"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingProduct(null)}
      />
    </div>
  );
}
