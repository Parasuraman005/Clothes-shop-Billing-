import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, RefreshCw, Search, Trash2 } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { encodeCode128B } from '../lib/barcode.ts';
import { formatCurrency } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import { usePrintQueue } from '../lib/printQueue.tsx';
import type { AuthUser, Product, StoreSettings } from '../types.ts';

interface BarcodesPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  preselectedProductId?: number | null;
  onNavigateToInventory?: () => void;
}

interface LabelQueueItem {
  key: string;
  barcode: string;
  name: string;
  size: string;
  colour: string;
  price: number;
  copies: number;
}

function BarcodeGraphic({ value }: { value: string }) {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} 44`}
      className="w-full h-11"
      preserveAspectRatio="none"
      aria-label={`Barcode ${encoded.encodedText}`}
    >
      <rect x="0" y="0" width={encoded.totalWidth} height="44" fill="#ffffff" />
      {encoded.bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y="2" width={bar.width} height="40" fill="#000000" />
      ))}
    </svg>
  );
}

export function BarcodesPage({
  token,
  user,
  settings,
  preselectedProductId = null,
  onNavigateToInventory,
}: BarcodesPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [queue, setQueue] = useState<LabelQueueItem[]>([]);
  const [loading, setLoading] = useState(true);

  const sym = settings.currencySymbol;
  const canPrint = hasPermission(user, 'printBarcodes');
  const { enqueueLabelPrint, devices, jobs, retryJob } = usePrintQueue();
  const labelPrinterCfg = settings.printerConfig?.labelPrinter;
  const defaultLabelCopies = Math.max(1, Math.min(100, labelPrinterCfg?.copiesPerLabel ?? 2));
  const showShopNameOnLabel = labelPrinterCfg?.showShopNameOnLabel !== false;
  const showPriceOnLabel = labelPrinterCfg?.showPriceOnLabel !== false;
  const activeLabelDevice = devices.find(
    (d) =>
      d.id === labelPrinterCfg?.deviceId ||
      d.name.toLowerCase() === (labelPrinterCfg?.printerName || '').toLowerCase()
  );
  const latestLabelJob = jobs.find((j) => j.kind === 'label');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await apiService.products.list(token);
        setProducts(res.products);
        if (res.products.length > 0) {
          const target =
            (preselectedProductId !== null &&
              res.products.find((p) => p.id === preselectedProductId)) ||
            res.products[0];
          setQueue([
            {
              key: String(target.id),
              barcode: target.barcode,
              name: target.name,
              size: target.size,
              colour: target.colour,
              price: target.sellingPrice,
              copies: Math.max(1, Math.min(100, labelPrinterCfg?.copiesPerLabel ?? 4)),
            },
          ]);
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [token]);

  useEffect(() => {
    if (preselectedProductId === null || products.length === 0) return;
    const target = products.find((p) => p.id === preselectedProductId);
    if (!target) return;
    setQueue((prev) => {
      if (prev.some((q) => q.key === String(target.id))) return prev;
      return [
        {
          key: String(target.id),
          barcode: target.barcode,
          name: target.name,
          size: target.size,
          colour: target.colour,
          price: target.sellingPrice,
          copies: defaultLabelCopies,
        },
        ...prev,
      ];
    });
  }, [preselectedProductId, products, defaultLabelCopies]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.barcode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  function addToQueue(product: Product) {
    setQueue((prev) => {
      const idx = prev.findIndex((q) => q.key === String(product.id));
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], copies: next[idx].copies + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key: String(product.id),
          barcode: product.barcode,
          name: product.name,
          size: product.size,
          colour: product.colour,
          price: product.sellingPrice,
          copies: defaultLabelCopies,
        },
      ];
    });
  }

  function updateCopies(key: string, copies: number) {
    if (copies < 1) {
      setQueue((prev) => prev.filter((item) => item.key !== key));
      return;
    }
    setQueue((prev) =>
      prev.map((item) => (item.key === key ? { ...item, copies: Math.min(100, copies) } : item))
    );
  }

  const expandedLabels = useMemo(() => {
    const out: LabelQueueItem[] = [];
    for (const item of queue) {
      for (let i = 0; i < item.copies; i++) {
        out.push(item);
      }
    }
    return out;
  }, [queue]);

  return (
    <div className="h-full flex flex-col gap-1.5">
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 no-print">
        <div>
          <h2 className="text-base font-bold text-[#173B57]">Barcode Label Studio</h2>
          <p className="text-[11px] font-normal text-[#5A6B7F]">
            Generate scannable Code 128 garment price tags and print adhesive sticker sheets.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onNavigateToInventory && (
            <button
              type="button"
              onClick={onNavigateToInventory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#173B57] hover:bg-[#EAF3FA] transition-colors"
            >
              <span>View Inventory</span>
            </button>
          )}

          {canPrint && (
            <div className="flex items-center gap-2">
              {latestLabelJob && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                    latestLabelJob.status === 'failed'
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : latestLabelJob.status === 'completed'
                        ? 'border-green-200 bg-green-50 text-green-700'
                        : 'border-[#C7DFF2] bg-[#EAF3FA] text-[#173B57]'
                  }`}
                >
                  <span>
                    {latestLabelJob.status === 'printing'
                      ? 'Printing labels...'
                      : latestLabelJob.status === 'completed'
                        ? `Sent via ${latestLabelJob.transportUsed}`
                        : latestLabelJob.errorMessage || 'Label print failed'}
                  </span>
                  {latestLabelJob.status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => retryJob(latestLabelJob.id)}
                      className="inline-flex items-center gap-0.5 font-semibold underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  void enqueueLabelPrint(queue, settings, {
                    title: `${expandedLabels.length} Garment Barcode Label(s)`,
                    allowBrowserFallback: true,
                  })
                }
                disabled={expandedLabels.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print {expandedLabels.length} Barcode Labels</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5">
        {/* Left: Catalog Picker & Print Queue */}
        <div className="lg:col-span-5 flex flex-col gap-1.5 min-h-0 no-print">
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3 flex flex-col gap-2">
            <h3 className="shrink-0 text-xs font-bold text-[#173B57]">Select Garments</h3>
            <div className="shrink-0 relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5A6B7F]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by product name or barcode..."
                className="w-full rounded-lg border border-[#DCE3EC] pl-8 pr-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#EEF2F6] border border-[#DCE3EC] rounded-lg">
              {loading ? (
                <div className="p-4 text-xs text-[#5A6B7F] text-center">Loading products...</div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-4 text-xs text-[#5A6B7F] text-center">No matching products.</div>
              ) : (
                filteredProducts.map((p) => (
                  <div key={p.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#263445] truncate">{p.name}</div>
                      <div className="text-[11px] font-mono text-[#5A6B7F]">
                        {p.barcode} · {p.size} · {formatCurrency(p.sellingPrice, sym)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToQueue(p)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/60 px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#2878B5] hover:text-white hover:border-[#2878B5] transition-colors shrink-0"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="shrink-0 max-h-56 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3 flex flex-col gap-2">
            <div className="shrink-0 flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#173B57]">Print Queue</h3>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-[11px] font-medium text-red-600 hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <p className="text-xs text-[#5A6B7F] py-3 text-center">
                Add products from above to queue barcode labels.
              </p>
            ) : (
              <div className="overflow-y-auto divide-y divide-[#EEF2F6]">
                {queue.map((item) => (
                  <div key={item.key} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#263445] truncate">{item.name}</div>
                      <div className="text-[11px] font-mono text-[#5A6B7F]">{item.barcode}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCopies(item.key, item.copies - 1)}
                        className="h-6 w-6 rounded-lg border border-[#DCE3EC] flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA]"
                        aria-label="Decrease copies"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-7 text-center text-xs tabular-nums font-semibold text-[#173B57]">
                        {item.copies}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCopies(item.key, item.copies + 1)}
                        className="h-6 w-6 rounded-lg border border-[#DCE3EC] flex items-center justify-center text-[#263445] hover:bg-[#EAF3FA]"
                        aria-label="Increase copies"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCopies(item.key, 0)}
                        className="p-1 text-[#5A6B7F] hover:text-red-600"
                        aria-label="Remove from queue"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Printable Barcode Sheet Preview */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 flex flex-col min-h-0">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2 no-print">
            <div>
              <h3 className="text-xs font-bold text-[#173B57]">Label Sheet Preview (Code 128B)</h3>
              {labelPrinterCfg && (
                <div className="text-[10px] text-[#5A6B7F]">
                  Printer: {labelPrinterCfg.printerName} ({activeLabelDevice?.status || 'Ready'}) · {labelPrinterCfg.labelType} · {labelPrinterCfg.barcodeFormat || 'System Sheet'}
                </div>
              )}
            </div>
            <span className="text-xs text-[#2878B5] font-medium tabular-nums">{expandedLabels.length} tags ready</span>
          </div>

          <div
            id="barcode-print-area"
            className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 content-start bg-[#F5F7FA] p-2.5 rounded-xl border border-dashed border-[#CBD5E1]"
          >
            {expandedLabels.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-[#5A6B7F]">
                Select products on the left to preview printable barcode tags.
              </div>
            ) : (
              expandedLabels.map((lbl, idx) => (
                <div
                  key={`${lbl.key}-${idx}`}
                  className="bg-white border border-[#DCE3EC] rounded-lg p-2 text-center flex flex-col justify-between"
                >
                  {showShopNameOnLabel && (
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[#173B57] truncate">
                      {settings.shopName}
                    </div>
                  )}
                  <div className="text-[11px] font-semibold text-[#263445] truncate mt-0.5">
                    {lbl.name}
                  </div>
                  <div className="text-[10px] text-[#5A6B7F]">
                    Size {lbl.size} · {lbl.colour}
                  </div>
                  <div className="my-1 px-1">
                    <BarcodeGraphic value={lbl.barcode} />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums pt-0.5 border-t border-[#EEF2F6]">
                    <span className="text-[#5A6B7F]">{lbl.barcode}</span>
                    {showPriceOnLabel && (
                      <strong className="text-xs text-[#173B57]">
                        {formatCurrency(lbl.price, sym)}
                      </strong>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
