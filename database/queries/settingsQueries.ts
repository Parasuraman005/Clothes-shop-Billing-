import type { StoreSettings } from '../../shared/types.ts';
import { db } from '../config/connection.ts';
import { logAudit } from './auditQueries.ts';

export function getSettings(): StoreSettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    shopName: String(row.shop_name),
    shopAddress: String(row.shop_address),
    phone: String(row.phone),
    gstin: String(row.gstin),
    currencySymbol: String(row.currency_symbol),
    taxRate: Number(row.tax_rate),
    printerWidth: row.printer_width === '58mm' ? '58mm' : '80mm',
    receiptFooter: String(row.receipt_footer),
    lowStockThreshold: Number(row.low_stock_threshold),
  };
}

export function updateSettings(input: StoreSettings, actorId: number, actorName: string): StoreSettings {
  db.transaction(() => {
    db.prepare(`
      UPDATE settings SET
        shop_name = ?,
        shop_address = ?,
        phone = ?,
        gstin = ?,
        currency_symbol = ?,
        tax_rate = ?,
        printer_width = ?,
        receipt_footer = ?,
        low_stock_threshold = ?
      WHERE id = 1
    `).run(
      input.shopName.trim(),
      input.shopAddress.trim(),
      input.phone.trim(),
      input.gstin.trim(),
      input.currencySymbol.trim() || '₹',
      Math.max(0, Math.min(50, Number(input.taxRate) || 0)),
      input.printerWidth === '58mm' ? '58mm' : '80mm',
      input.receiptFooter.trim(),
      Math.max(1, Math.min(100, Math.round(Number(input.lowStockThreshold) || 5)))
    );

    logAudit('SETTINGS_UPDATED', 'settings', '1', actorId, actorName, input);
  })();

  return getSettings();
}
