import { Printer, X } from 'lucide-react';
import { DEFAULT_RECEIPT_CONFIG } from '../../../shared/settingsDefaults.ts';
import type { Bill, GstRateOption, StoreSettings } from '../types.ts';
import { formatCurrency, formatDateDDMMYYYY, formatTimeFromISO } from '../lib/format.ts';

interface ReceiptDocumentProps {
  bill: Bill;
  settings: StoreSettings;
  id?: string;
}

function parseGstPct(gstRate?: GstRateOption): number {
  if (!gstRate || gstRate === 'Exempted') return 0;
  const n = Number(gstRate);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function ReceiptDocument({ bill, settings, id }: ReceiptDocumentProps) {
  const rc = settings.receiptConfig ?? DEFAULT_RECEIPT_CONFIG;
  const cols = rc.columns ?? DEFAULT_RECEIPT_CONFIG.columns;
  const totalQty = bill.items.reduce((acc, it) => acc + it.quantity, 0);
  const sym = settings.currencySymbol;
  const paperWidth = settings.printerConfig?.billingPrinter?.paperWidth || settings.printerWidth || '80mm';
  const maxWidthClass = paperWidth === '58mm' ? 'max-w-[260px]' : 'max-w-[360px]';

  const phones = [settings.phone, settings.phone2].filter((p) => Boolean(p && p.trim()));

  return (
    <div
      id={id}
      className={`w-full ${maxWidthClass} bg-white text-black p-4 border border-dashed border-[#CBD5E1] font-mono text-[11px] leading-snug`}
    >
      <div className="text-center border-b border-dashed border-black pb-2 mb-2">
        {rc.showLogo && settings.logoDataUrl && (
          <img
            src={settings.logoDataUrl}
            alt={`${settings.shopName} logo`}
            className="mx-auto mb-1.5 max-h-12 max-w-[140px] object-contain"
          />
        )}
        <div className="text-sm font-bold tracking-tight uppercase">{settings.shopName}</div>
        {rc.showAddress && settings.shopAddress && (
          <div className="text-[10px] mt-0.5">{settings.shopAddress}</div>
        )}
        {rc.showPhone && phones.length > 0 && (
          <div className="text-[10px]">Ph: {phones.join(' / ')}</div>
        )}
        {rc.showGstDetails && settings.gstin && (
          <div className="text-[10px]">GSTIN: {settings.gstin}</div>
        )}
        {rc.showInstagram && settings.instagramId && (
          <div className="text-[10px]">IG: {settings.instagramId}</div>
        )}
        {rc.showWhatsapp && settings.whatsappNumber && (
          <div className="text-[10px]">WhatsApp: {settings.whatsappNumber}</div>
        )}
        {rc.showWebsite && settings.websiteUrl && (
          <div className="text-[10px] break-all">{settings.websiteUrl}</div>
        )}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2 text-[10px]">
        <div className="flex justify-between">
          <span>Bill No:</span>
          <span className="font-semibold">{bill.billNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>Date / Time:</span>
          <span>
            {formatDateDDMMYYYY(bill.billDate)} {formatTimeFromISO(bill.billTimestamp)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Customer:</span>
          <span className="truncate max-w-[170px] text-right">{bill.customerName}</span>
        </div>
        {bill.customerPhone && (
          <div className="flex justify-between">
            <span>Phone:</span>
            <span>{bill.customerPhone}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Sales Rep:</span>
          <span>{bill.salesRepName}</span>
        </div>
        <div className="flex justify-between">
          <span>Payment Mode:</span>
          <span className="font-semibold">{bill.paymentMode}</span>
        </div>
      </div>

      <table className="w-full text-[10px] border-b border-dashed border-black mb-2">
        <thead>
          <tr className="border-b border-black text-left">
            {cols.serialNumber && <th className="py-1 pr-1 font-semibold">#</th>}
            {cols.itemName && <th className="py-1 pr-1 font-semibold">Item</th>}
            {cols.category && <th className="py-1 pr-1 font-semibold">Cat</th>}
            {cols.rate && <th className="py-1 text-right font-semibold">Rate</th>}
            {cols.quantity && <th className="py-1 text-right font-semibold">Qty</th>}
            {cols.gstCalculation && <th className="py-1 text-right font-semibold">GST</th>}
            {cols.amount && <th className="py-1 text-right font-semibold">Amt</th>}
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, idx) => {
            const pct = parseGstPct(item.gstRate);
            const gstPortion =
              pct > 0 ? Number(((item.amount * pct) / (100 + pct)).toFixed(2)) : 0;
            return (
              <tr key={idx} className="align-top">
                {cols.serialNumber && (
                  <td className="py-1 pr-1 tabular-nums">{idx + 1}</td>
                )}
                {cols.itemName && (
                  <td className="py-1 pr-1">
                    <div className="font-medium">{item.productName}</div>
                    {(item.size || item.colour) && (
                      <div className="text-[9px] text-neutral-600">
                        {[item.size, item.colour].filter(Boolean).join(' / ')}
                      </div>
                    )}
                  </td>
                )}
                {cols.category && (
                  <td className="py-1 pr-1 text-[9px] text-neutral-700">
                    {item.category || '—'}
                  </td>
                )}
                {cols.rate && (
                  <td className="py-1 text-right tabular-nums">{item.rate.toFixed(2)}</td>
                )}
                {cols.quantity && (
                  <td className="py-1 text-right tabular-nums">{item.quantity}</td>
                )}
                {cols.gstCalculation && (
                  <td className="py-1 text-right tabular-nums text-[9px]">
                    {item.gstRate === 'Exempted'
                      ? 'Exempt'
                      : `${pct}% (${gstPortion.toFixed(2)})`}
                  </td>
                )}
                {cols.amount && (
                  <td className="py-1 text-right tabular-nums font-medium">
                    {item.amount.toFixed(2)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="space-y-0.5 text-[10px] border-b border-dashed border-black pb-2 mb-2">
        <div className="flex justify-between">
          <span>Items / Total Qty:</span>
          <span className="tabular-nums">
            {bill.items.length} / {totalQty}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span className="tabular-nums">{formatCurrency(bill.subtotal, sym)}</span>
        </div>
        {bill.discountAmount > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span className="tabular-nums">-{formatCurrency(bill.discountAmount, sym)}</span>
          </div>
        )}
        {rc.showGstDetails && bill.taxAmount > 0 && (
          <div className="flex justify-between">
            <span>GST / Tax ({settings.taxRate}%):</span>
            <span className="tabular-nums">{formatCurrency(bill.taxAmount, sym)}</span>
          </div>
        )}
        <div className="flex justify-between text-xs font-bold pt-1 border-t border-black">
          <span>GRAND TOTAL</span>
          <span className="tabular-nums">{formatCurrency(bill.totalAmount, sym)}</span>
        </div>
      </div>

      {rc.showFooter && (
        <div className="text-center text-[9px] space-y-1 pt-1">
          {settings.receiptFooter && <p>{settings.receiptFooter}</p>}
          <p className="font-semibold">*** THANK YOU ***</p>
        </div>
      )}
    </div>
  );
}

interface ThermalReceiptProps {
  bill: Bill | null;
  settings: StoreSettings;
  onClose: () => void;
}

export function ThermalReceiptModal({ bill, settings, onClose }: ThermalReceiptProps) {
  if (!bill) return null;

  const paperWidth = settings.printerConfig?.billingPrinter?.paperWidth || settings.printerWidth || '80mm';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-4 no-print">
          <div>
            <h3 className="text-base font-bold text-[#173B57]">Thermal Receipt Preview</h3>
            <p className="text-xs text-[#5A6B7F]">
              {paperWidth} POS format · Bill {bill.billNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57] transition-colors"
            aria-label="Close receipt preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto bg-[#F5F7FA] p-6 flex justify-center">
          <ReceiptDocument bill={bill} settings={settings} id="thermal-print-area" />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#DCE3EC] bg-white px-6 py-4 no-print">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]/60 transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            Print Thermal Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
