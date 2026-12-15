import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, FolderPlus, Percent, Sparkles, Tag, X } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatCurrency } from '../lib/format.ts';
import type { GstRateOption, Product, ProductCategory, StoreSettings } from '../types.ts';

interface ProductFormPageProps {
  token: string;
  settings: StoreSettings;
  editingProduct: Product | null;
  existingProducts: Product[];
  onSaved: () => void;
  onCancel: () => void;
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

const SIZE_PRESETS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36', 'Free Size'];
const COLOUR_PRESETS = [
  'Black',
  'White',
  'Navy Blue',
  'Charcoal',
  'Sky Blue',
  'Beige',
  'Olive',
  'Grey',
  'Burgundy',
];

export function ProductFormPage({
  token,
  settings,
  editingProduct,
  existingProducts,
  onSaved,
  onCancel,
}: ProductFormPageProps) {
  const sym = settings.currencySymbol;
  const isEdit = Boolean(editingProduct);

  const [productCode, setProductCode] = useState(editingProduct?.productCode || '');
  const [barcode, setBarcode] = useState(editingProduct?.barcode || '');
  const [name, setName] = useState(editingProduct?.name || '');
  const [category, setCategory] = useState(editingProduct?.category || '');
  const [brand, setBrand] = useState(editingProduct?.brand || '');
  const [purchasePrice, setPurchasePrice] = useState(
    editingProduct ? String(editingProduct.purchasePrice) : ''
  );
  const [sellingPrice, setSellingPrice] = useState(
    editingProduct ? String(editingProduct.sellingPrice) : ''
  );
  const [offerRate, setOfferRate] = useState(
    editingProduct?.offerRate !== null && editingProduct?.offerRate !== undefined
      ? String(editingProduct.offerRate)
      : ''
  );
  const [colour, setColour] = useState(editingProduct?.colour || '');
  const [size, setSize] = useState(editingProduct?.size || 'M');
  const [availableQty, setAvailableQty] = useState(
    editingProduct ? String(editingProduct.availableQty) : '10'
  );
  const [minStockLevel, setMinStockLevel] = useState(
    editingProduct ? String(editingProduct.minStockLevel) : String(settings.lowStockThreshold || 5)
  );
  const [gstRate, setGstRate] = useState<GstRateOption>(editingProduct?.gstRate || '5');
  const [gstInclusive, setGstInclusive] = useState<boolean>(
    editingProduct ? editingProduct.gstInclusive : true
  );

  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Add Category Modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingInit(true);
      try {
        const [catRes, nextRes] = await Promise.all([
          apiService.categories.list(token),
          editingProduct ? Promise.resolve(null) : apiService.products.nextCode(token),
        ]);
        if (!active) return;
        setCategories(catRes.categories);
        if (!editingProduct && nextRes) {
          setProductCode(nextRes.nextProductCode);
        }
        if (!editingProduct && !category && catRes.categories.length > 0) {
          setCategory(catRes.categories[0].name);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load product configuration.');
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [token, editingProduct]);

  const duplicateBarcode = useMemo(() => {
    const trimmed = barcode.trim().toLowerCase();
    if (!trimmed) return false;
    return existingProducts.some(
      (p) => p.barcode.trim().toLowerCase() === trimmed && p.id !== editingProduct?.id
    );
  }, [barcode, existingProducts, editingProduct]);

  const marginSummary = useMemo(() => {
    const purchase = Number(purchasePrice);
    const selling = Number(sellingPrice);
    const offer = offerRate.trim() !== '' ? Number(offerRate) : null;
    const effective = offer !== null && Number.isFinite(offer) && offer > 0 ? offer : selling;
    if (!Number.isFinite(purchase) || !Number.isFinite(effective) || purchasePrice === '' || sellingPrice === '') {
      return { valid: false, amount: 0, percent: 0, effectiveRate: 0 };
    }
    const amount = Number((effective - purchase).toFixed(2));
    const percent = purchase > 0 ? Number(((amount / purchase) * 100).toFixed(1)) : effective > 0 ? 100 : 0;
    return { valid: true, amount, percent, effectiveRate: effective };
  }, [purchasePrice, sellingPrice, offerRate]);

  function generateUniqueBarcode() {
    const existingSet = new Set(existingProducts.map((p) => p.barcode.trim().toLowerCase()));
    let candidate = '';
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const randomPart = Math.floor(100000000 + Math.random() * 900000000);
      candidate = `890${randomPart}`;
      if (!existingSet.has(candidate.toLowerCase())) break;
    }
    setBarcode(candidate);
  }

  async function handleSaveCategory(e: FormEvent) {
    e.preventDefault();
    setCategoryError('');
    const trimmedName = newCategoryName.trim();
    if (!trimmedName) {
      setCategoryError('Category name is required.');
      return;
    }

    setSavingCategory(true);
    try {
      const res = await apiService.categories.create(token, {
        name: trimmedName,
        description: newCategoryDesc.trim(),
      });
      setCategories((prev) =>
        [...prev, res.category].sort((a, b) => a.name.localeCompare(b.name))
      );
      setCategory(res.category.name);
      setNewCategoryName('');
      setNewCategoryDesc('');
      setCategoryModalOpen(false);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (duplicateBarcode) {
      setError('This barcode is already assigned to another product. Enter or generate a unique barcode.');
      return;
    }
    if (!barcode.trim() || !name.trim() || !category.trim() || !size.trim() || !colour.trim()) {
      setError('Barcode, Product Name, Category, Size, and Colour are required.');
      return;
    }

    const purchaseVal = Number(purchasePrice);
    const sellingVal = Number(sellingPrice);
    const offerVal = offerRate.trim() !== '' ? Number(offerRate) : null;
    const qtyVal = Number(availableQty);
    const minLevelVal = Number(minStockLevel);

    if (!Number.isFinite(purchaseVal) || purchaseVal < 0 || !Number.isFinite(sellingVal) || sellingVal < 0) {
      setError('Enter valid non-negative Purchase Rate and Selling Rate.');
      return;
    }
    if (offerVal !== null && (!Number.isFinite(offerVal) || offerVal < 0)) {
      setError('Offer Rate must be a valid non-negative number.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        productCode: productCode.trim() || undefined,
        barcode: barcode.trim(),
        name: name.trim(),
        category: category.trim(),
        brand: brand.trim(),
        size: size.trim(),
        colour: colour.trim(),
        purchasePrice: purchaseVal,
        sellingPrice: sellingVal,
        offerRate: offerVal,
        gstRate,
        gstInclusive,
        availableQty: Math.max(0, Math.round(qtyVal || 0)),
        minStockLevel: Math.max(0, Math.round(minLevelVal || 5)),
      };

      if (editingProduct) {
        await apiService.products.update(token, editingProduct.id, payload);
      } else {
        await apiService.products.create(token, payload);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  }

  const categoryNames = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    if (category && !names.has(category)) names.add(category);
    return Array.from(names).sort();
  }, [categories, category]);

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Inventory</span>
          </button>
          <div>
            <h2 className="text-base font-bold text-[#173B57]">
              {isEdit ? 'Edit Product' : 'Add New Product'}
            </h2>
          </div>
        </div>
        <div className="text-xs font-mono font-semibold text-[#2878B5] bg-[#EAF3FA] border border-[#C7DFF2] rounded-lg px-2.5 py-1">
          {productCode || 'PRD-...'}
        </div>
      </div>

      {/* Form Body */}
      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {loadingInit ? (
            <div className="py-12 text-center text-xs text-[#5A6B7F]">
              Loading product form and categories...
            </div>
          ) : (
            <>
              {/* Section 1: Identity & Classification */}
              <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/60 p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#173B57] uppercase tracking-wider">
                  <Tag className="h-3.5 w-3.5 text-[#2878B5]" />
                  <span>Product Identity & Category</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Product ID
                    </label>
                    <input
                      type="text"
                      value={productCode}
                      readOnly
                      className="w-full rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/60 px-3 py-1.5 text-xs font-mono font-bold text-[#173B57] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Barcode *
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={barcode}
                        onChange={(e) => setBarcode(e.target.value)}
                        placeholder="Scan, enter, or generate"
                        className={`w-full rounded-lg border bg-white px-3 py-1.5 text-xs font-mono text-[#263445] focus:outline-none ${
                          duplicateBarcode
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-[#DCE3EC] focus:border-[#2878B5]'
                        }`}
                        required
                      />
                      <button
                        type="button"
                        onClick={generateUniqueBarcode}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1.5 text-xs font-semibold text-[#173B57] hover:bg-[#d8eaf8] shrink-0"
                        title="Generate unique barcode"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#2878B5]" />
                        <span>Generate</span>
                      </button>
                    </div>
                    {duplicateBarcode && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        Duplicate barcode detected — already used by another SKU.
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Slim Fit Linen Shirt"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Category *
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                        required
                      >
                        {categoryNames.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryError('');
                          setCategoryModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2878B5] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] shrink-0"
                        title="Add Category"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>Add Category</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Pricing, Offer, Margin & GST */}
              <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/60 p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#173B57] uppercase tracking-wider">
                  <Percent className="h-3.5 w-3.5 text-[#2878B5]" />
                  <span>Pricing, Margin & GST</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-start">
                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Purchase Rate ({sym}) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Selling Rate ({sym}) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={sellingPrice}
                      onChange={(e) => setSellingPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Offer Rate ({sym})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={offerRate}
                      onChange={(e) => setOfferRate(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Calculated Margin
                    </label>
                    <div
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums ${
                        !marginSummary.valid
                          ? 'border-[#DCE3EC] bg-white text-[#5A6B7F]'
                          : marginSummary.amount >= 0
                            ? 'border-green-200 bg-green-50 text-green-700'
                            : 'border-red-200 bg-red-50 text-red-600'
                      }`}
                    >
                      {marginSummary.valid
                        ? `${formatCurrency(marginSummary.amount, sym)} (${marginSummary.percent}%)`
                        : '—'}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      GST *
                    </label>
                    <select
                      value={gstRate}
                      onChange={(e) => setGstRate(e.target.value as GstRateOption)}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    >
                      {GST_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      GST Mode
                    </label>
                    <div className="grid grid-cols-2 rounded-lg border border-[#DCE3EC] bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setGstInclusive(true)}
                        className={`rounded-md py-1 transition-colors ${
                          gstInclusive
                            ? 'bg-[#2878B5] text-white'
                            : 'text-[#5A6B7F] hover:text-[#173B57]'
                        }`}
                      >
                        Included
                      </button>
                      <button
                        type="button"
                        onClick={() => setGstInclusive(false)}
                        className={`rounded-md py-1 transition-colors ${
                          !gstInclusive
                            ? 'bg-[#2878B5] text-white'
                            : 'text-[#5A6B7F] hover:text-[#173B57]'
                        }`}
                      >
                        Separate
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Garment Variants & Stock */}
              <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/60 p-3.5 space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  {/* Colour */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <label className="block text-xs font-semibold text-[#263445]">
                      Colour *
                    </label>
                    <input
                      type="text"
                      value={colour}
                      onChange={(e) => setColour(e.target.value)}
                      placeholder="Select preset or enter colour"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                    <div className="flex flex-wrap gap-1">
                      {COLOUR_PRESETS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColour(c)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            colour.toLowerCase() === c.toLowerCase()
                              ? 'border-[#2878B5] bg-[#2878B5] text-white'
                              : 'border-[#DCE3EC] bg-white text-[#5A6B7F] hover:bg-[#EAF3FA]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Size */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <label className="block text-xs font-semibold text-[#263445]">
                      Size *
                    </label>
                    <input
                      type="text"
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      placeholder="Select preset or enter size"
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                    <div className="flex flex-wrap gap-1">
                      {SIZE_PRESETS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSize(s)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            size.toLowerCase() === s.toLowerCase()
                              ? 'border-[#2878B5] bg-[#2878B5] text-white'
                              : 'border-[#DCE3EC] bg-white text-[#5A6B7F] hover:bg-[#EAF3FA]'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Stock & Brand */}
                  <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                    <div>
                      <label className="block text-xs font-semibold text-[#263445] mb-1">
                        Available Quantity *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={availableQty}
                        onChange={(e) => setAvailableQty(e.target.value)}
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#263445] mb-1">
                        Low Stock Alert
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={minStockLevel}
                        onChange={(e) => setMinStockLevel(e.target.value)}
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#263445] mb-1">
                        Brand / Label
                      </label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="e.g. ThreadLine Studio"
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#5A6B7F]">
            {gstRate === 'Exempted'
              ? 'GST Exempted item'
              : `GST ${gstRate}% (${gstInclusive ? 'Included in product rate' : 'Calculated separately'})`}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-1.5 text-xs font-semibold text-[#263445] hover:bg-[#EAF3FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || loadingInit || duplicateBarcode}
              className="rounded-lg bg-[#2878B5] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
            >
              {saving ? 'Saving...' : isEdit ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </div>
      </form>

      {/* Add Category Modal */}
      {categoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DCE3EC] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FolderPlus className="h-4 w-4 text-[#2878B5]" />
                <h3 className="text-sm font-bold text-[#173B57]">Add New Category</h3>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="rounded-lg p-1 text-[#5A6B7F] hover:bg-[#EAF3FA]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-5 space-y-3.5">
              {categoryError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {categoryError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Winter Jackets"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#263445] mb-1">
                  Category Description
                </label>
                <textarea
                  rows={2}
                  value={newCategoryDesc}
                  onChange={(e) => setNewCategoryDesc(e.target.value)}
                  placeholder="Optional description for this garment category"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#DCE3EC] pt-3">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-1.5 text-xs font-semibold text-[#263445] hover:bg-[#EAF3FA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                >
                  {savingCategory ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
