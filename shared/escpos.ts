import { formatDateDDMMYYYY } from './dateUtils.ts';
import { DEFAULT_RECEIPT_CONFIG } from './settingsDefaults.ts';
import type {
  Bill,
  LabelCommandProtocol,
  LabelTemplateType,
  PrinterDensity,
  PrinterMarginPreset,
  ReturnBill,
  StoreSettings,
} from './types.ts';

export interface LabelPrintPayloadItem {
  barcode: string;
  name: string;
  size: string;
  colour: string;
  price: number;
  copies: number;
}

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function asciiBytes(text: string): number[] {
  const sanitized = text
    .replace(/₹/g, 'Rs.')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, ' ')
    .replace(/[^\x20-\x7e]/g, ' ');
  const out: number[] = [];
  for (let i = 0; i < sanitized.length; i++) {
    out.push(sanitized.charCodeAt(i) & 0x7f);
  }
  return out;
}

function line(text = ''): number[] {
  return [...asciiBytes(text), LF];
}

function twoCol(left: string, right: string, width: number): string {
  const r = right.slice(0, Math.max(4, Math.floor(width * 0.45)));
  const maxLeft = Math.max(1, width - r.length - 1);
  const l = left.slice(0, maxLeft);
  const pad = Math.max(1, width - l.length - r.length);
  return `${l}${' '.repeat(pad)}${r}`;
}

function formatMoney(amount: number, symbol: string): string {
  const cleanSym = symbol === '₹' ? 'Rs.' : symbol;
  return `${cleanSym}${Number(amount || 0).toFixed(2)}`;
}

function marginSpaces(preset?: PrinterMarginPreset): string {
  if (preset === 'wide') return '  ';
  if (preset === 'normal') return ' ';
  return '';
}

function buildBarcodeEscPos(code: string): number[] {
  const clean = code.replace(/[^\x20-\x7e]/g, '').slice(0, 32);
  if (!clean) return [];
  // GS h 48 (height), GS w 2 (width), GS H 2 (HRI below), GS k 73 len {B + code (Code 128B)
  const payload = [0x7b, 0x42, ...asciiBytes(clean)];
  return [
    GS, 0x68, 48,
    GS, 0x77, 2,
    GS, 0x48, 2,
    GS, 0x6b, 73, payload.length,
    ...payload,
    LF,
  ];
}

function densityBytes(density?: PrinterDensity): number[] {
  // ESC 7 n1 n2 n3 (heating dots, heating time, interval) — widely supported ESC/POS command
  if (density === 'dark') return [ESC, 0x37, 11, 120, 10];
  if (density === 'light') return [ESC, 0x37, 5, 50, 2];
  return [ESC, 0x37, 7, 80, 2];
}

export function buildEscPosReceiptBytes(bill: Bill, settings: StoreSettings): Uint8Array {
  const bp = settings.printerConfig?.billingPrinter;
  const rc = settings.receiptConfig ?? DEFAULT_RECEIPT_CONFIG;
  const cols = rc.columns ?? DEFAULT_RECEIPT_CONFIG.columns;
  const paperWidth = bp?.paperWidth || settings.printerWidth || '80mm';
  const margin = marginSpaces(bp?.marginPreset);
  const fullCols = paperWidth === '58mm' ? 32 : 42;
  const colWidth = Math.max(24, fullCols - margin.length * 2);
  const sep = `${margin}${'-'.repeat(colWidth)}`;
  const copies = Math.max(1, Math.min(5, bp?.copies || 1));
  const autoCut = bp?.autoCut !== false;

  const singleCopy: number[] = [
    ESC, 0x40, // Initialize
    ...densityBytes(bp?.printDensity),
    // Center header
    ESC, 0x61, 0x01,
    GS, 0x21, 0x11, // Double width & height
    ...line(settings.shopName.toUpperCase()),
    GS, 0x21, 0x00, // Normal size
  ];

  if (rc.showAddress && settings.shopAddress) {
    singleCopy.push(...line(settings.shopAddress));
  }
  const phones = [settings.phone, settings.phone2].filter((p) => Boolean(p && p.trim()));
  if (rc.showPhone && phones.length > 0) {
    singleCopy.push(...line(`Ph: ${phones.join(' / ')}`));
  }
  if (rc.showGstDetails && settings.gstin) {
    singleCopy.push(...line(`GSTIN: ${settings.gstin}`));
  }
  if (rc.showInstagram && settings.instagramId) {
    singleCopy.push(...line(`IG: ${settings.instagramId}`));
  }
  if (rc.showWhatsapp && settings.whatsappNumber) {
    singleCopy.push(...line(`WA: ${settings.whatsappNumber}`));
  }
  if (rc.showWebsite && settings.websiteUrl) {
    singleCopy.push(...line(settings.websiteUrl));
  }

  // Left align metadata
  singleCopy.push(
    ESC, 0x61, 0x00,
    ...line(sep),
    ...line(`${margin}${twoCol('Bill No:', bill.billNumber, colWidth)}`),
    ...line(`${margin}${twoCol('Date:', formatDateDDMMYYYY(bill.billDate), colWidth)}`),
    ...line(`${margin}${twoCol('Customer:', bill.customerName || 'Walk-in', colWidth)}`),
  );
  if (bill.customerPhone) {
    singleCopy.push(...line(`${margin}${twoCol('Phone:', bill.customerPhone, colWidth)}`));
  }
  singleCopy.push(
    ...line(`${margin}${twoCol('Sales Rep:', bill.salesRepName, colWidth)}`),
    ...line(`${margin}${twoCol('Payment:', bill.paymentMode, colWidth)}`),
    ...line(sep),
  );

  // Table header
  singleCopy.push(ESC, 0x45, 0x01); // Bold on
  if (cols.itemName) {
    singleCopy.push(...line(`${margin}${twoCol('Item', cols.amount ? 'Qty x Rate   Amt' : 'Qty', colWidth)}`));
  }
  singleCopy.push(ESC, 0x45, 0x00); // Bold off
  singleCopy.push(...line(sep));

  for (let i = 0; i < bill.items.length; i++) {
    const it = bill.items[i];
    const prefix = cols.serialNumber ? `${i + 1}. ` : '';
    const title = `${prefix}${it.productName}${cols.category && it.category ? ` [${it.category}]` : ''}`;
    if (cols.itemName) {
      singleCopy.push(...line(`${margin}${title.slice(0, colWidth)}`));
    }
    const rightParts: string[] = [];
    if (cols.quantity) rightParts.push(`${it.quantity}`);
    if (cols.rate) rightParts.push(`x ${it.rate.toFixed(2)}`);
    if (cols.amount) rightParts.push(`= ${it.amount.toFixed(2)}`);
    const detailLeft = [it.size, it.colour].filter(Boolean).join('/');
    singleCopy.push(...line(`${margin}${twoCol(detailLeft, rightParts.join(' '), colWidth)}`));
    if (cols.gstCalculation && it.gstRate && it.gstRate !== 'Exempted') {
      singleCopy.push(...line(`${margin}  GST ${it.gstRate}%`));
    }
  }

  singleCopy.push(...line(sep));
  const totalQty = bill.items.reduce((sum, x) => sum + x.quantity, 0);
  singleCopy.push(
    ...line(`${margin}${twoCol('Items / Qty:', `${bill.items.length} / ${totalQty}`, colWidth)}`),
    ...line(`${margin}${twoCol('Subtotal:', formatMoney(bill.subtotal, settings.currencySymbol), colWidth)}`),
  );
  if (bill.discountAmount > 0) {
    singleCopy.push(
      ...line(`${margin}${twoCol('Discount:', `-${formatMoney(bill.discountAmount, settings.currencySymbol)}`, colWidth)}`)
    );
  }
  if (rc.showGstDetails && bill.taxAmount > 0) {
    singleCopy.push(
      ...line(
        `${margin}${twoCol(`Tax (${settings.taxRate}%):`, formatMoney(bill.taxAmount, settings.currencySymbol), colWidth)}`
      )
    );
  }

  singleCopy.push(
    ...line(sep),
    ESC, 0x45, 0x01,
    GS, 0x21, 0x01, // Double height
    ...line(`${margin}${twoCol('GRAND TOTAL', formatMoney(bill.totalAmount, settings.currencySymbol), colWidth)}`),
    GS, 0x21, 0x00,
    ESC, 0x45, 0x00,
    ...line(sep),
    ESC, 0x61, 0x01, // Center barcode & footer
    ...buildBarcodeEscPos(bill.billNumber),
  );

  if (rc.showFooter) {
    if (settings.receiptFooter) {
      singleCopy.push(...line(settings.receiptFooter.slice(0, colWidth)));
    }
    singleCopy.push(...line('*** THANK YOU ***'));
  }

  // Feed 4 lines + optional auto-cut
  singleCopy.push(ESC, 0x64, 0x04);
  if (autoCut) {
    singleCopy.push(GS, 0x56, 0x42, 0x00); // Partial cut with feed
  }

  const allCopies: number[] = [];
  for (let c = 0; c < copies; c++) {
    allCopies.push(...singleCopy);
  }
  return new Uint8Array(allCopies);
}

export function buildEscPosReturnReceiptBytes(returnBill: ReturnBill, settings: StoreSettings): Uint8Array {
  const bp = settings.printerConfig?.billingPrinter;
  const rc = settings.receiptConfig ?? DEFAULT_RECEIPT_CONFIG;
  const paperWidth = bp?.paperWidth || settings.printerWidth || '80mm';
  const margin = marginSpaces(bp?.marginPreset);
  const fullCols = paperWidth === '58mm' ? 32 : 42;
  const colWidth = Math.max(24, fullCols - margin.length * 2);
  const sep = `${margin}${'-'.repeat(colWidth)}`;
  const copies = Math.max(1, Math.min(5, bp?.copies || 1));
  const autoCut = bp?.autoCut !== false;

  const singleCopy: number[] = [
    ESC, 0x40,
    ...densityBytes(bp?.printDensity),
    ESC, 0x61, 0x01,
    GS, 0x21, 0x11,
    ...line(settings.shopName.toUpperCase()),
    GS, 0x21, 0x00,
  ];

  if (rc.showAddress && settings.shopAddress) {
    singleCopy.push(...line(settings.shopAddress));
  }
  const phones = [settings.phone, settings.phone2].filter((p) => Boolean(p && p.trim()));
  if (rc.showPhone && phones.length > 0) {
    singleCopy.push(...line(`Ph: ${phones.join(' / ')}`));
  }
  if (rc.showGstDetails && settings.gstin) {
    singleCopy.push(...line(`GSTIN: ${settings.gstin}`));
  }

  singleCopy.push(
    ...line(sep),
    ESC, 0x45, 0x01,
    ...line(returnBill.returnType === 'cash_refund' ? 'CASH REFUND RECEIPT' : 'RETURN BILL / CREDIT NOTE'),
    ESC, 0x45, 0x00,
    ESC, 0x61, 0x00,
    ...line(sep),
    ...line(`${margin}${twoCol('Return No:', returnBill.returnBillNumber, colWidth)}`),
  );

  if (returnBill.originalBillNumber) {
    singleCopy.push(...line(`${margin}${twoCol('Orig Bill:', returnBill.originalBillNumber, colWidth)}`));
  }
  singleCopy.push(
    ...line(`${margin}${twoCol('Date:', formatDateDDMMYYYY(returnBill.returnDate), colWidth)}`),
    ...line(`${margin}${twoCol('Customer:', returnBill.customerName || 'Walk-in', colWidth)}`),
  );
  if (returnBill.customerPhone) {
    singleCopy.push(...line(`${margin}${twoCol('Phone:', returnBill.customerPhone, colWidth)}`));
  }
  singleCopy.push(
    ...line(`${margin}${twoCol('Auth Rep:', returnBill.salesRepName || returnBill.createdBy, colWidth)}`),
    ...line(`${margin}${twoCol('Refund Mode:', returnBill.refundMode, colWidth)}`),
    ...line(sep),
  );

  if (returnBill.returnType === 'product_return' && returnBill.items.length > 0) {
    singleCopy.push(
      ESC, 0x45, 0x01,
      ...line(`${margin}${twoCol('Returned Item', 'Qty x Rate  Amt', colWidth)}`),
      ESC, 0x45, 0x00,
      ...line(sep),
    );
    for (let i = 0; i < returnBill.items.length; i++) {
      const it = returnBill.items[i];
      singleCopy.push(...line(`${margin}${i + 1}. ${it.productName}`.slice(0, colWidth)));
      const codeStr = [it.barcode, it.productCode].filter(Boolean).join('/');
      const amtStr = `${it.quantity} x ${it.rate.toFixed(2)} = ${it.amount.toFixed(2)}`;
      singleCopy.push(...line(`${margin}${twoCol(codeStr.slice(0, 14), amtStr, colWidth)}`));
    }
    singleCopy.push(...line(sep));
  } else {
    singleCopy.push(
      ...line(`${margin}Direct Cash Refund (No Product Return)`),
      ...line(sep),
    );
  }

  if (returnBill.reason) {
    singleCopy.push(...line(`${margin}Reason: ${returnBill.reason}`.slice(0, colWidth)));
    singleCopy.push(...line(sep));
  }

  singleCopy.push(
    ESC, 0x45, 0x01,
    GS, 0x21, 0x01,
    ...line(`${margin}${twoCol('TOTAL REFUND', formatMoney(returnBill.totalReturnAmount, settings.currencySymbol), colWidth)}`),
    GS, 0x21, 0x00,
    ESC, 0x45, 0x00,
    ...line(sep),
    ESC, 0x61, 0x01,
    ...buildBarcodeEscPos(returnBill.returnBillNumber),
  );

  if (rc.showFooter && settings.receiptFooter) {
    singleCopy.push(...line(settings.receiptFooter.slice(0, colWidth)));
  }
  singleCopy.push(...line('*** RETURN RECORDED ***'));

  singleCopy.push(ESC, 0x64, 0x04);
  if (autoCut) {
    singleCopy.push(GS, 0x56, 0x42, 0x00);
  }

  const allCopies: number[] = [];
  for (let c = 0; c < copies; c++) {
    allCopies.push(...singleCopy);
  }
  return new Uint8Array(allCopies);
}

export function buildEscPosTestSlipBytes(
  settings: StoreSettings,
  printerName: string,
  connectionType: string
): Uint8Array {
  const bp = settings.printerConfig?.billingPrinter;
  const colWidth = bp?.paperWidth === '58mm' ? 32 : 42;
  const sep = '-'.repeat(colWidth);
  const bytes: number[] = [
    ESC, 0x40,
    ...densityBytes(bp?.printDensity),
    ESC, 0x61, 0x01,
    GS, 0x21, 0x11,
    ...line(settings.shopName.toUpperCase()),
    GS, 0x21, 0x00,
    ...line('PRINTER HARDWARE TEST SLIP'),
    ...line(sep),
    ESC, 0x61, 0x00,
    ...line(twoCol('Printer:', printerName, colWidth)),
    ...line(twoCol('Interface:', connectionType, colWidth)),
    ...line(twoCol('Paper Width:', bp?.paperWidth || '80mm', colWidth)),
    ...line(twoCol('Auto Cut:', bp?.autoCut !== false ? 'ENABLED' : 'OFF', colWidth)),
    ...line(sep),
    ESC, 0x61, 0x01,
    ...buildBarcodeEscPos('TEST-8901001'),
    ...line('STATUS: HARDWARE READY'),
    ESC, 0x64, 0x04,
  ];
  if (bp?.autoCut !== false) {
    bytes.push(GS, 0x56, 0x42, 0x00);
  }
  return new Uint8Array(bytes);
}

function resolveLabelDimsMm(labelType: LabelTemplateType): { widthMm: number; heightMm: number } {
  switch (labelType) {
    case '38x25mm Apparel Sticker':
      return { widthMm: 38, heightMm: 25 };
    case '40x30mm Hang Tag':
      return { widthMm: 40, heightMm: 30 };
    case 'A4 24-Up Sheet':
      return { widthMm: 70, heightMm: 36 };
    default:
      return { widthMm: 50, heightMm: 25 };
  }
}

export function buildLabelCommandBytes(
  items: LabelPrintPayloadItem[],
  settings: StoreSettings,
  protocolOverride?: LabelCommandProtocol
): Uint8Array {
  const lp = settings.printerConfig?.labelPrinter;
  const protocol = protocolOverride || lp?.barcodeFormat || 'TSPL';
  const dims = resolveLabelDimsMm(lp?.labelType || '50x25mm Thermal Tag');
  const showShop = lp?.showShopNameOnLabel !== false;
  const showPrice = lp?.showPriceOnLabel !== false;
  const marginDots = lp?.marginPreset === 'wide' ? 24 : lp?.marginPreset === 'normal' ? 16 : 10;
  const tsplDensity = lp?.printDensity === 'dark' ? 12 : lp?.printDensity === 'light' ? 5 : 8;

  if (protocol === 'ZPL') {
    const chunks: string[] = [];
    for (const item of items) {
      const priceText = showPrice ? formatMoney(item.price, settings.currencySymbol) : '';
      const qty = Math.max(1, Math.min(100, item.copies || 1));
      chunks.push(
        [
          '^XA',
          `^PW${Math.round(dims.widthMm * 8)}`,
          `^LL${Math.round(dims.heightMm * 8)}`,
          showShop
            ? `^FO${marginDots},12^A0N,18,18^FD${settings.shopName.replace(/[\^~]/g, ' ').slice(0, 28)}^FS`
            : '',
          `^FO${marginDots},36^A0N,20,20^FD${item.name.replace(/[\^~]/g, ' ').slice(0, 28)}^FS`,
          `^FO${marginDots},60^A0N,16,16^FDSize ${item.size} | ${item.colour.replace(/[\^~]/g, ' ')}^FS`,
          `^FO${marginDots},84^BY2,2,48^BCN,48,Y,N,N^FD${item.barcode.replace(/[\^~]/g, '')}^FS`,
          priceText ? `^FO${Math.round(dims.widthMm * 5)},142^A0N,22,22^FD${priceText}^FS` : '',
          `^PQ${qty}`,
          '^XZ',
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
    return new Uint8Array(asciiBytes(chunks.join('\n')));
  }

  if (protocol === 'ESC/POS') {
    const out: number[] = [ESC, 0x40, ...densityBytes(lp?.printDensity)];
    for (const item of items) {
      const qty = Math.max(1, Math.min(100, item.copies || 1));
      for (let c = 0; c < qty; c++) {
        out.push(ESC, 0x61, 0x01);
        if (showShop) out.push(...line(settings.shopName.toUpperCase().slice(0, 28)));
        out.push(
          ESC, 0x45, 0x01,
          ...line(item.name.slice(0, 28)),
          ESC, 0x45, 0x00,
          ...line(`Size ${item.size} | ${item.colour}`),
          ...buildBarcodeEscPos(item.barcode),
        );
        if (showPrice) {
          out.push(ESC, 0x45, 0x01, ...line(formatMoney(item.price, settings.currencySymbol)), ESC, 0x45, 0x00);
        }
        out.push(...line('----------------------------'), ESC, 0x64, 0x02);
      }
    }
    return new Uint8Array(out);
  }

  // Default hardware label language: TSPL (TSC, Xprinter, Godex, Rongta, TVS LP46)
  const lines: string[] = [];
  for (const item of items) {
    const qty = Math.max(1, Math.min(100, item.copies || 1));
    const safeShop = settings.shopName.replace(/"/g, "'").slice(0, 28);
    const safeName = item.name.replace(/"/g, "'").slice(0, 28);
    const safeVariant = `Size ${item.size} / ${item.colour}`.replace(/"/g, "'").slice(0, 30);
    const safePrice = showPrice ? formatMoney(item.price, settings.currencySymbol) : '';
    lines.push(
      `SIZE ${dims.widthMm} mm, ${dims.heightMm} mm`,
      'GAP 2 mm, 0 mm',
      `DENSITY ${tsplDensity}`,
      'DIRECTION 1',
      'CLS',
      ...(showShop ? [`TEXT ${marginDots},10,"1",0,1,1,"${safeShop}"`] : []),
      `TEXT ${marginDots},28,"2",0,1,1,"${safeName}"`,
      `TEXT ${marginDots},52,"1",0,1,1,"${safeVariant}"`,
      `BARCODE ${marginDots},72,"128",48,1,0,2,2,"${item.barcode.replace(/"/g, '')}"`,
      ...(safePrice ? [`TEXT ${Math.max(marginDots + 160, dims.widthMm * 5)},134,"2",0,1,1,"${safePrice}"`] : []),
      `PRINT 1,${qty}`
    );
  }
  return new Uint8Array(asciiBytes(`${lines.join('\r\n')}\r\n`));
}
