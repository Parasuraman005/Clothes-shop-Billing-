import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import type { AuthUser, Product, StoreSettings } from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';

interface InventoryPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  onInventoryChanged: () => void;
}

interface ProductFormState {
  barcode: string;
  name: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  purchasePrice: string;
  sellingPrice: string;
  availableQty: string;
  minStockLevel: string;
}

const EMPTY_FORM: ProductFormState = {
  barcode: '',
  name: '',
  category: 'Shirts',
  size: 'M',
  colour: '',
  brand: '',
  purchasePrice: '',
  sellingPrice: '',
  availableQty: '10',
  minStockLevel: '5',
};

const CLOTHING_CATEGORIES = [
  'Shirts',
  'T-Shirts',
  'Trousers & Denim',
  'Outerwear',
  'Knitwear',
  'Dresses',
  'Ethnic Wear',
  'Accessories',
];

export function InventoryPage({ token, user, settings, onInventoryChanged }: InventoryPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [error, setError] = useState('');

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sym = settings.currencySymbol;
  const canAdd = hasPermission(user, 'addProducts');
  const canEdit = hasPermission(user, 'editProducts');
  const canDelete = hasPermission(user, 'deleteProducts');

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
    loadProducts();
  }, [token]);

  const categories = useMemo(() => {
    const set = new Set<string>(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.barcode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.colour.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, categoryFilter]);

  function openAddModal() {
    setEditingProduct(null);
    setForm({
      ...EMPTY_FORM,
      minStockLevel: String(settings.lowStockThreshold || 5),
    });
    setFormError('');
    setFormOpen(true);
  }

  function openEditModal(product: Product) {
    setEditingProduct(product);
    setForm({
      barcode: product.barcode,
      name: product.name,
      category: product.category,
      size: product.size,
      colour: product.colour,
      brand: product.brand,
      purchasePrice: String(product.purchasePrice),
      sellingPrice: String(product.sellingPrice),
      availableQty: String(product.availableQty),
      minStockLevel: String(product.minStockLevel),
    });
    setFormError('');
    setFormOpen(true);
  }

  function generateRandomBarcode() {
    const randomPart = Math.floor(100000000 + Math.random() * 900000000);
    setForm((prev) => ({ ...prev, barcode: `890${randomPart}` }));
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!form.barcode.trim() || !form.name.trim() || !form.category.trim() || !form.size.trim() || !form.colour.trim()) {
      setFormError('Barcode, Product Name, Category, Size, and Colour are required.');
      return;
    }

    const purchasePrice = Number(form.purchasePrice);
    const sellingPrice = Number(form.sellingPrice);
    const availableQty = Number(form.availableQty);
    const minStockLevel = Number(form.minStockLevel);

    if (!Number.isFinite(purchasePrice) || purchasePrice < 0 || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setFormError('Enter valid non-negative purchase and selling prices.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        barcode: form.barcode.trim(),
        name: form.name.trim(),
        category: form.category.trim(),
        size: form.size.trim(),
        colour: form.colour.trim(),
        brand: form.brand.trim(),
        purchasePrice,
        sellingPrice,
        availableQty: Math.max(0, Math.round(availableQty || 0)),
        minStockLevel: Math.max(0, Math.round(minStockLevel || 5)),
      };

      if (editingProduct) {
        await apiService.products.update(token, editingProduct.id, payload);
      } else {
        await apiService.products.create(token, payload);
      }
      setFormOpen(false);
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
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

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">Inventory Section</h2>
          <span className="hidden md:inline text-xs font-normal text-[#5A6B7F]">
            Manage garment SKUs, pricing, sizing, colour variants, and live stock
          </span>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Product</span>
          </button>
        )}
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
            placeholder="Search by barcode, product name, size, colour, or category..."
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
                <th className="py-2 px-3">Barcode</th>
                <th className="py-2 px-3">Product Name</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Size</th>
                <th className="py-2 px-3">Colour</th>
                <th className="py-2 px-3 text-right">Purchase Price</th>
                <th className="py-2 px-3 text-right">Selling Price</th>
                <th className="py-2 px-3 text-right">Available Qty</th>
                <th className="py-2 px-3">Stock Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-xs text-[#5A6B7F]">
                    Loading inventory...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-xs text-[#5A6B7F]">
                    No matching products found. Click &ldquo;Add Product&rdquo; to register new clothing stock.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product, idx) => (
                  <tr key={product.id} className="hover:bg-[#F5F7FA]/80">
                    <td className="py-2 px-3 tabular-nums text-[#5A6B7F]">
                      {idx + 1}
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
                      {formatCurrency(product.sellingPrice, sym)}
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
                            onClick={() => openEditModal(product)}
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

      {/* Add / Edit Product Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4">
              <h3 className="text-lg font-bold text-[#173B57]">
                {editingProduct ? 'Edit Product Details' : 'Add New Clothing Product'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Barcode</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.barcode}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      placeholder="e.g. 890100100115"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={generateRandomBarcode}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-3 py-2 text-xs font-medium text-[#173B57] hover:bg-[#d8eaf8] shrink-0"
                      title="Generate barcode"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Product Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Slim Fit Linen Shirt"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  >
                    {CLOTHING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Brand</label>
                  <input
                    type="text"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="e.g. ThreadLine Studio"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Size</label>
                  <input
                    type="text"
                    value={form.size}
                    onChange={(e) => setForm({ ...form, size: e.target.value })}
                    placeholder="e.g. S, M, L, XL, 32"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">Colour</label>
                  <input
                    type="text"
                    value={form.colour}
                    onChange={(e) => setForm({ ...form, colour: e.target.value })}
                    placeholder="e.g. Midnight Navy"
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">
                    Purchase Price ({sym})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.purchasePrice}
                    onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">
                    Selling Price ({sym})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.sellingPrice}
                    onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">
                    Available Quantity
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.availableQty}
                    onChange={(e) => setForm({ ...form, availableQty: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263445] mb-1">
                    Low Stock Alert Threshold
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.minStockLevel}
                    onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-sm tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#DCE3EC] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]/60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#2878B5] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                <p className="text-xs font-mono text-[#5A6B7F]">{viewingProduct.barcode}</p>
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
                <div className="text-xs text-[#5A6B7F]">Purchase Price</div>
                <div className="tabular-nums font-medium text-[#263445]">
                  {formatCurrency(viewingProduct.purchasePrice, sym)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5A6B7F]">Selling Price</div>
                <div className="tabular-nums font-bold text-[#173B57]">
                  {formatCurrency(viewingProduct.sellingPrice, sym)}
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
            </div>
            <div className="border-t border-[#DCE3EC] bg-[#F5F7FA] px-6 py-3.5 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingProduct(null)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]"
              >
                Close
              </button>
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
