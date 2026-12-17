import { useState } from 'react';
import { AlertCircle, CheckCircle2, Printer, RefreshCw, X } from 'lucide-react';
import { DEFAULT_RECEIPT_CONFIG, getGstPercent } from '../../../shared/settingsDefaults.ts';
import { usePrintQueue } from '../lib/printQueue.tsx';
import type { Bill, ReturnBill, StoreSettings } from '../types.ts';
import { formatCurrency, formatDateDDMMYYYY, formatTimeFromISO } from '../lib/format.ts';

interface ReceiptDocumentProps {
  bill: Bill;
  settings: StoreSettings;
  id?: string;
}

export function ReceiptDocument({ bill, settings, id }: ReceiptDocumentProps) {
  const rc = settings.receiptConfig ?? DEFAULT_RECEIPT_CONFIG;
  const cols = rc.columns ?? DEFAULT_RECEIPT_CONFIG.columns;
  const totalQty = bill.items.reduce((acc, it) => acc + it.quantity, 0);
  const sym = settings.currencySymbol;
  const paperWidth = settings.printerConfig?.billingPrinter?.paperWidth || settings.printerWidth || '80mm';
  const maxWidthClass = paperWidth === '58mm' ? 'max-w-[260px]' : 'max-w-[360px]';
  const marginClass =
    settings.printerConfig?.billingPrinter?.marginPreset === 'wide'
      ? 'p-5'
      : settings.printerConfig?.billingPrinter?.marginPreset === 'normal'
        ? 'p-4'
        : 'p-3';

  const phones = [settings.phone, settings.phone2].filter((p) => Boolean(p && p.trim()));

  return (
    <div
      id={id}
      className={`w-full ${maxWidthClass} bg-white text-black ${marginClass} border border-dashed border-[#CBD5E1] font-mono text-[11px] leading-snug`}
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
            const pct = getGstPercent(item.gstRate);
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
  const { enqueueReceiptPrint, devices, jobs, retryJob } = usePrintQueue();
  const [printingNow, setPrintingNow] = useState(false);

  if (!bill) return null;

  const billingCfg = settings.printerConfig?.billingPrinter;
  const paperWidth = billingCfg?.paperWidth || settings.printerWidth || '80mm';
  const targetPrinter = devices.find(
    (d) =>
      d.id === billingCfg?.deviceId ||
      d.name.toLowerCase() === (billingCfg?.printerName || '').toLowerCase()
  );
  const latestBillJob = jobs.find((j) => j.dedupeKey.startsWith(`bill:${bill.id}:`));

  async function handlePrintClick() {
    if (!bill) return;
    setPrintingNow(true);
    try {
      await enqueueReceiptPrint(bill, settings, {
        reason: 'reprint',
        allowBrowserFallback: true,
      });
    } finally {
      setPrintingNow(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-3.5 no-print">
          <div>
            <h3 className="text-base font-bold text-[#173B57]">Thermal Receipt Preview</h3>
            <p className="text-xs text-[#5A6B7F]">
              {paperWidth} POS · {billingCfg?.printerName || 'System Print Queue'}
              {targetPrinter ? ` (${targetPrinter.status})` : ''}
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

        <div className="max-h-[64vh] overflow-y-auto bg-[#F5F7FA] p-6 flex justify-center">
          <ReceiptDocument bill={bill} settings={settings} id="thermal-print-area" />
        </div>

        {latestBillJob && (
          <div
            className={`px-6 py-2 text-xs flex items-center justify-between gap-2 border-t no-print ${
              latestBillJob.status === 'failed'
                ? 'bg-red-50 border-red-200 text-red-700'
                : latestBillJob.status === 'completed'
                  ? 'bg-green-50 border-green-200 text-green-700'
                  : 'bg-[#EAF3FA] border-[#C7DFF2] text-[#173B57]'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              {latestBillJob.status === 'failed' ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">
                {latestBillJob.status === 'printing'
                  ? `Sending receipt to ${latestBillJob.printerName}...`
                  : latestBillJob.status === 'completed'
                    ? `Printed via ${latestBillJob.transportUsed || 'printer'} (${latestBillJob.copies} copy)`
                    : latestBillJob.errorMessage || 'Hardware print failed'}
              </span>
            </span>
            {latestBillJob.status === 'failed' && (
              <button
                type="button"
                onClick={() => retryJob(latestBillJob.id)}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 shrink-0"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[#DCE3EC] bg-white px-6 py-3.5 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs font-medium text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57] transition-colors whitespace-nowrap"
          >
            System Dialog
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]/60 transition-colors whitespace-nowrap shrink-0"
            >
              Close
            </button>
            <button
              type="button"
              disabled={printingNow}
              onClick={handlePrintClick}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              <span>{printingNow ? 'Sending...' : 'Print Thermal Receipt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReturnReceiptDocumentProps {
  returnBill: ReturnBill;
  settings: StoreSettings;
  id?: string;
}

export function ReturnReceiptDocument({ returnBill, settings, id }: ReturnReceiptDocumentProps) {
  const rc = settings.receiptConfig ?? DEFAULT_RECEIPT_CONFIG;
  const sym = settings.currencySymbol;
  const paperWidth = settings.printerConfig?.billingPrinter?.paperWidth || settings.printerWidth || '80mm';
  const maxWidthClass = paperWidth === '58mm' ? 'max-w-[260px]' : 'max-w-[360px]';
  const marginClass =
    settings.printerConfig?.billingPrinter?.marginPreset === 'wide'
      ? 'p-5'
      : settings.printerConfig?.billingPrinter?.marginPreset === 'normal'
        ? 'p-4'
        : 'p-3';

  const phones = [settings.phone, settings.phone2].filter((p) => Boolean(p && p.trim()));
  const totalReturnedQty = returnBill.items.reduce((acc, it) => acc + it.quantity, 0);

  return (
    <div
      id={id}
      className={`w-full ${maxWidthClass} bg-white text-black ${marginClass} border border-dashed border-[#CBD5E1] font-mono text-[11px] leading-snug`}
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
        <div className="mt-1.5 inline-block border border-black px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
          {returnBill.returnType === 'cash_refund' ? 'Cash Refund Receipt' : 'Return Bill / Credit Note'}
        </div>
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2 text-[10px]">
        <div className="flex justify-between">
          <span>Return Bill No:</span>
          <span className="font-bold">{returnBill.returnBillNumber}</span>
        </div>
        {returnBill.originalBillNumber && (
          <div className="flex justify-between">
            <span>Original Bill:</span>
            <span className="font-semibold text-right max-w-[175px] break-all">
              {returnBill.originalBillNumber}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Date / Time:</span>
          <span>
            {formatDateDDMMYYYY(returnBill.returnDate)} {formatTimeFromISO(returnBill.returnTimestamp)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Customer:</span>
          <span className="truncate max-w-[170px] text-right">{returnBill.customerName}</span>
        </div>
        {returnBill.customerPhone && (
          <div className="flex justify-between">
            <span>Phone:</span>
            <span>{returnBill.customerPhone}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Authorized Rep:</span>
          <span>{returnBill.salesRepName}</span>
        </div>
        <div className="flex justify-between">
          <span>Refund Method:</span>
          <span className="font-semibold">{returnBill.refundMode}</span>
        </div>
        {returnBill.returnType === 'product_return' && (
          <div className="flex justify-between">
            <span>Bill Adjustment:</span>
            <span className="font-semibold">
              {returnBill.adjustOriginalBill ? 'Adjusted on Bill' : 'Separate Refund'}
            </span>
          </div>
        )}
      </div>

      {returnBill.returnType === 'cash_refund' ? (
        <div className="border-b border-dashed border-black pb-2 mb-2 text-[10px] space-y-1">
          <div className="font-semibold uppercase">Direct Cash Refund (No Product Return)</div>
          <div className="text-neutral-700">Inventory stock unchanged.</div>
          {returnBill.reason && (
            <div className="pt-0.5">
              <span className="font-semibold">Reason: </span>
              <span>{returnBill.reason}</span>
            </div>
          )}
        </div>
      ) : (
        <table className="w-full text-[10px] border-b border-dashed border-black mb-2">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1 pr-1 font-semibold">#</th>
              <th className="py-1 pr-1 font-semibold">Returned Item</th>
              <th className="py-1 text-right font-semibold">Rate</th>
              <th className="py-1 text-right font-semibold">Qty</th>
              <th className="py-1 text-right font-semibold">Amt</th>
            </tr>
          </thead>
          <tbody>
            {returnBill.items.map((item, idx) => (
              <tr key={idx} className="align-top">
                <td className="py-1 pr-1 tabular-nums">{idx + 1}</td>
                <td className="py-1 pr-1">
                  <div className="font-medium">{item.productName}</div>
                  <div className="text-[9px] text-neutral-600">
                    {item.originalBillNumber}
                    {item.size || item.colour
                      ? ` · ${[item.size, item.colour].filter(Boolean).join('/')}`
                      : ''}
                  </div>
                </td>
                <td className="py-1 text-right tabular-nums">{item.rate.toFixed(2)}</td>
                <td className="py-1 text-right tabular-nums">{item.quantity}</td>
                <td className="py-1 text-right tabular-nums font-medium">{item.amount.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {returnBill.returnType === 'product_return' && returnBill.reason && (
        <div className="border-b border-dashed border-black pb-1.5 mb-2 text-[10px]">
          <span className="font-semibold">Note: </span>
          <span>{returnBill.reason}</span>
        </div>
      )}

      <div className="space-y-0.5 text-[10px] border-b border-dashed border-black pb-2 mb-2">
        {returnBill.returnType === 'product_return' && (
          <div className="flex justify-between">
            <span>Returned Items / Qty:</span>
            <span className="tabular-nums">
              {returnBill.items.length} / {totalReturnedQty}
            </span>
          </div>
        )}
        <div className="flex justify-between text-xs font-bold pt-1 border-t border-black">
          <span>TOTAL REFUND</span>
          <span className="tabular-nums">{formatCurrency(returnBill.totalReturnAmount, sym)}</span>
        </div>
      </div>

      {rc.showFooter && (
        <div className="text-center text-[9px] space-y-1 pt-1">
          {settings.receiptFooter && <p>{settings.receiptFooter}</p>}
          <p className="font-semibold">*** RETURN PROCESSED ***</p>
        </div>
      )}
    </div>
  );
}

interface ThermalReturnReceiptModalProps {
  returnBill: ReturnBill | null;
  settings: StoreSettings;
  onClose: () => void;
}

export function ThermalReturnReceiptModal({
  returnBill,
  settings,
  onClose,
}: ThermalReturnReceiptModalProps) {
  const { enqueueReturnReceiptPrint, devices, jobs, retryJob } = usePrintQueue();
  const [printingNow, setPrintingNow] = useState(false);

  if (!returnBill) return null;

  const billingCfg = settings.printerConfig?.billingPrinter;
  const paperWidth = billingCfg?.paperWidth || settings.printerWidth || '80mm';
  const targetPrinter = devices.find(
    (d) =>
      d.id === billingCfg?.deviceId ||
      d.name.toLowerCase() === (billingCfg?.printerName || '').toLowerCase()
  );
  const latestReturnJob = jobs.find((j) => j.dedupeKey.startsWith(`return:${returnBill.id}:`));

  async function handlePrintClick() {
    if (!returnBill) return;
    setPrintingNow(true);
    try {
      await enqueueReturnReceiptPrint(returnBill, settings, {
        reason: 'reprint',
        allowBrowserFallback: true,
      });
    } finally {
      setPrintingNow(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B57]/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#DCE3EC] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#DCE3EC] px-6 py-3.5 no-print">
          <div>
            <h3 className="text-base font-bold text-[#173B57]">
              {returnBill.returnType === 'cash_refund' ? 'Cash Refund Receipt' : 'Return Bill Preview'}
            </h3>
            <p className="text-xs text-[#5A6B7F]">
              {returnBill.returnBillNumber} · {paperWidth} POS ·{' '}
              {billingCfg?.printerName || 'System Print Queue'}
              {targetPrinter ? ` (${targetPrinter.status})` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57] transition-colors"
            aria-label="Close return receipt preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto bg-[#F5F7FA] p-6 flex justify-center">
          <ReturnReceiptDocument
            returnBill={returnBill}
            settings={settings}
            id="thermal-print-area"
          />
        </div>

        {latestReturnJob && (
          <div
            className={`px-6 py-2 text-xs flex items-center justify-between gap-2 border-t no-print ${
              latestReturnJob.status === 'failed'
                ? 'bg-red-50 border-red-200 text-red-700'
                : latestReturnJob.status === 'completed'
                  ? 'bg-green-50 border-green-200 text-green-700'
                  : 'bg-[#EAF3FA] border-[#C7DFF2] text-[#173B57]'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              {latestReturnJob.status === 'failed' ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">
                {latestReturnJob.status === 'printing'
                  ? `Sending return receipt to ${latestReturnJob.printerName}...`
                  : latestReturnJob.status === 'completed'
                    ? `Printed via ${latestReturnJob.transportUsed || 'printer'} (${latestReturnJob.copies} copy)`
                    : latestReturnJob.errorMessage || 'Hardware print failed'}
              </span>
            </span>
            {latestReturnJob.status === 'failed' && (
              <button
                type="button"
                onClick={() => retryJob(latestReturnJob.id)}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 shrink-0"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[#DCE3EC] bg-white px-6 py-3.5 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs font-medium text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57] transition-colors whitespace-nowrap"
          >
            System Dialog
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]/60 transition-colors whitespace-nowrap shrink-0"
            >
              Close
            </button>
            <button
              type="button"
              disabled={printingNow}
              onClick={handlePrintClick}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              <span>{printingNow ? 'Sending...' : 'Print Return Bill'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


