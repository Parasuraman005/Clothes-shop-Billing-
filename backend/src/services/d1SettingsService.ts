import {
  DEFAULT_DASHBOARD_CARDS,
  DEFAULT_PAGE_CONFIG,
  DEFAULT_PRINTER_CONFIG,
  DEFAULT_RECEIPT_CONFIG,
  DEFAULT_SHORTCUTS,
  DEFAULT_STORE_SETTINGS,
  VALID_FONT_IDS,
  VALID_THEME_IDS,
} from '../../../shared/settingsDefaults.ts';
import type {
  DashboardCardConfig,
  FontId,
  ModuleKey,
  PageConfig,
  PrinterConfig,
  ReceiptConfig,
  ShortcutBinding,
  StoreSettings,
  ThemeId,
} from '../../../shared/types.ts';
import type { D1Database } from '../types/env.ts';
import { buildAuditInsertStmt } from './d1AuditService.ts';

const VALID_MODULES: ModuleKey[] = [
  'dashboard',
  'billing',
  'inventory',
  'invoices',
  'sales',
  'users',
  'reports',
  'barcodes',
  'settings',
];

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function sanitizeLogoDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 1_400_000) {
    throw new Error('Logo file is too large. Please upload an image under 1 MB.');
  }
  const allowedPrefixes = [
    'data:image/png;base64,',
    'data:image/jpeg;base64,',
    'data:image/jpg;base64,',
    'data:image/svg+xml;base64,',
    'data:image/svg+xml;charset=utf-8,',
    'data:image/svg+xml,',
  ];
  const lower = trimmed.toLowerCase();
  if (!allowedPrefixes.some((p) => lower.startsWith(p))) {
    throw new Error('Logo must be a valid PNG, JPG, or SVG image.');
  }
  if (lower.startsWith('data:image/svg+xml')) {
    let decoded = trimmed;
    try {
      const commaIdx = trimmed.indexOf(',');
      const payload = commaIdx >= 0 ? trimmed.slice(commaIdx + 1) : '';
      decoded = lower.includes(';base64,') ? atob(payload) : decodeURIComponent(payload);
    } catch {
      throw new Error('Invalid SVG logo encoding.');
    }
    const check = decoded.toLowerCase();
    if (
      check.includes('<script') ||
      check.includes('javascript:') ||
      check.includes('<foreignobject') ||
      /\son[a-z]+\s*=/.test(check)
    ) {
      throw new Error('Uploaded SVG contains unsafe scripting tags and was rejected.');
    }
  }
  return trimmed;
}

function sanitizeWebsiteUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Website URL must use http or https.');
    }
    return trimmed;
  } catch {
    throw new Error('Please enter a valid Website URL (e.g. https://yourstore.com).');
  }
}

function normalizePrinterConfig(raw: Partial<PrinterConfig> | null | undefined): PrinterConfig {
  const billing = { ...DEFAULT_PRINTER_CONFIG.billingPrinter, ...(raw?.billingPrinter || {}) };
  const label = { ...DEFAULT_PRINTER_CONFIG.labelPrinter, ...(raw?.labelPrinter || {}) };
  billing.paperWidth = billing.paperWidth === '58mm' ? '58mm' : '80mm';
  billing.copies = Math.max(1, Math.min(5, Math.round(Number(billing.copies) || 1)));
  billing.autoCut = billing.autoCut ?? true;
  billing.escPosEnabled = billing.escPosEnabled ?? true;
  billing.printDensity =
    billing.printDensity === 'light' || billing.printDensity === 'dark' ? billing.printDensity : 'normal';
  billing.marginPreset =
    billing.marginPreset === 'normal' || billing.marginPreset === 'wide' ? billing.marginPreset : 'compact';

  label.copiesPerLabel = Math.max(1, Math.min(20, Math.round(Number(label.copiesPerLabel) || 1)));
  label.barcodeFormat =
    label.barcodeFormat === 'TSPL' || label.barcodeFormat === 'ZPL' || label.barcodeFormat === 'ESC/POS'
      ? label.barcodeFormat
      : 'System Sheet';
  label.printDensity =
    label.printDensity === 'light' || label.printDensity === 'dark' ? label.printDensity : 'normal';
  label.marginPreset =
    label.marginPreset === 'normal' || label.marginPreset === 'wide' ? label.marginPreset : 'compact';

  const savedPrinters =
    Array.isArray(raw?.savedPrinters) && raw.savedPrinters.length > 0
      ? raw.savedPrinters
          .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
          .map((p) => ({
            id: p.id,
            name: p.name.trim(),
            model: typeof p.model === 'string' ? p.model.trim() : undefined,
            connectionType: p.connectionType,
            role: p.role,
            addressOrPort: p.addressOrPort || '',
            host: typeof p.host === 'string' ? p.host.trim() : undefined,
            port: typeof p.port === 'number' && Number.isFinite(p.port) ? p.port : undefined,
            queueName: typeof p.queueName === 'string' ? p.queueName.trim() : undefined,
          }))
      : DEFAULT_PRINTER_CONFIG.savedPrinters;

  return { billingPrinter: billing, labelPrinter: label, savedPrinters };
}

function normalizeReceiptConfig(raw: Partial<ReceiptConfig> | null | undefined): ReceiptConfig {
  return {
    showLogo: raw?.showLogo ?? DEFAULT_RECEIPT_CONFIG.showLogo,
    showAddress: raw?.showAddress ?? DEFAULT_RECEIPT_CONFIG.showAddress,
    showPhone: raw?.showPhone ?? DEFAULT_RECEIPT_CONFIG.showPhone,
    showGstDetails: raw?.showGstDetails ?? DEFAULT_RECEIPT_CONFIG.showGstDetails,
    showInstagram: raw?.showInstagram ?? DEFAULT_RECEIPT_CONFIG.showInstagram,
    showWhatsapp: raw?.showWhatsapp ?? DEFAULT_RECEIPT_CONFIG.showWhatsapp,
    showWebsite: raw?.showWebsite ?? DEFAULT_RECEIPT_CONFIG.showWebsite,
    showFooter: raw?.showFooter ?? DEFAULT_RECEIPT_CONFIG.showFooter,
    columns: {
      serialNumber: raw?.columns?.serialNumber ?? DEFAULT_RECEIPT_CONFIG.columns.serialNumber,
      itemName: raw?.columns?.itemName ?? DEFAULT_RECEIPT_CONFIG.columns.itemName,
      category: raw?.columns?.category ?? DEFAULT_RECEIPT_CONFIG.columns.category,
      rate: raw?.columns?.rate ?? DEFAULT_RECEIPT_CONFIG.columns.rate,
      quantity: raw?.columns?.quantity ?? DEFAULT_RECEIPT_CONFIG.columns.quantity,
      gstCalculation: raw?.columns?.gstCalculation ?? DEFAULT_RECEIPT_CONFIG.columns.gstCalculation,
      amount: raw?.columns?.amount ?? DEFAULT_RECEIPT_CONFIG.columns.amount,
    },
  };
}

function normalizePageConfig(raw: Partial<PageConfig> | null | undefined): PageConfig {
  const defaultCardMap = new Map(DEFAULT_DASHBOARD_CARDS.map((c) => [c.key, c]));
  const incomingCards = Array.isArray(raw?.dashboardCards) ? raw.dashboardCards : [];
  const mergedCards: DashboardCardConfig[] = [];
  const seen = new Set<string>();

  for (const card of incomingCards) {
    if (!card || !defaultCardMap.has(card.key) || seen.has(card.key)) continue;
    seen.add(card.key);
    const def = defaultCardMap.get(card.key)!;
    mergedCards.push({
      key: card.key,
      title: typeof card.title === 'string' && card.title.trim() ? card.title.trim() : def.title,
      description:
        typeof card.description === 'string' && card.description.trim()
          ? card.description.trim()
          : def.description,
      visible: typeof card.visible === 'boolean' ? card.visible : def.visible,
      shortcutHint: typeof card.shortcutHint === 'string' ? card.shortcutHint.trim() : def.shortcutHint,
    });
  }
  for (const def of DEFAULT_DASHBOARD_CARDS) {
    if (!seen.has(def.key)) mergedCards.push({ ...def });
  }

  const landing =
    raw?.defaultLandingPage && VALID_MODULES.includes(raw.defaultLandingPage)
      ? raw.defaultLandingPage
      : DEFAULT_PAGE_CONFIG.defaultLandingPage;

  return {
    showNavbar: raw?.showNavbar ?? DEFAULT_PAGE_CONFIG.showNavbar,
    showFooter: raw?.showFooter ?? DEFAULT_PAGE_CONFIG.showFooter,
    defaultLandingPage: landing,
    autoNavigateToDefault: raw?.autoNavigateToDefault ?? DEFAULT_PAGE_CONFIG.autoNavigateToDefault,
    dashboardCards: mergedCards,
  };
}

function normalizeShortcuts(raw: unknown, rejectDuplicates = false): ShortcutBinding[] {
  const incoming = Array.isArray(raw) ? (raw as ShortcutBinding[]) : [];
  const incomingMap = new Map<string, string>();
  for (const item of incoming) {
    if (item && typeof item.id === 'string' && typeof item.combo === 'string') {
      incomingMap.set(item.id, item.combo.trim());
    }
  }
  const merged = DEFAULT_SHORTCUTS.map((def) => ({
    ...def,
    combo: incomingMap.has(def.id) ? incomingMap.get(def.id)! : def.combo,
  }));

  if (rejectDuplicates) {
    const seen = new Map<string, string>();
    for (const s of merged) {
      if (!s.combo) continue;
      const norm = s.combo.toLowerCase();
      if (seen.has(norm)) {
        throw new Error(
          `Duplicate keyboard shortcut "${s.combo}" assigned to both "${seen.get(norm)}" and "${s.label}".`
        );
      }
      seen.set(norm, s.label);
    }
  }
  return merged;
}

export async function getSettingsD1(db: D1Database): Promise<StoreSettings> {
  const row = await db.prepare('SELECT * FROM settings WHERE id = 1').first<Record<string, unknown>>();
  if (!row) {
    return { ...DEFAULT_STORE_SETTINGS };
  }

  const themeRaw = String(row.theme_id || 'navy_retail') as ThemeId;
  const themeId: ThemeId = VALID_THEME_IDS.includes(themeRaw) ? themeRaw : 'navy_retail';
  const fontRaw = String(row.font_id || 'plus_jakarta_sans') as FontId;
  const fontId: FontId = VALID_FONT_IDS.includes(fontRaw) ? fontRaw : 'plus_jakarta_sans';
  const printerConfig = normalizePrinterConfig(safeParseJson<Partial<PrinterConfig>>(row.printer_config_json, {}));
  const receiptConfig = normalizeReceiptConfig(safeParseJson<Partial<ReceiptConfig>>(row.receipt_config_json, {}));
  const pageConfig = normalizePageConfig(safeParseJson<Partial<PageConfig>>(row.page_config_json, {}));
  const shortcuts = normalizeShortcuts(safeParseJson<ShortcutBinding[]>(row.shortcuts_json, []));
  const paperWidth =
    printerConfig.billingPrinter.paperWidth || (row.printer_width === '58mm' ? '58mm' : '80mm');

  return {
    shopName: String(row.shop_name),
    shopAddress: String(row.shop_address),
    phone: String(row.phone || ''),
    phone2: String(row.phone2 || ''),
    instagramId: String(row.instagram_id || ''),
    whatsappNumber: String(row.whatsapp_number || ''),
    websiteUrl: String(row.website_url || ''),
    logoDataUrl: String(row.logo_data_url || ''),
    gstin: String(row.gstin || ''),
    currencySymbol: String(row.currency_symbol || '₹'),
    taxRate: Number(row.tax_rate ?? 5),
    printerWidth: paperWidth,
    receiptFooter: String(row.receipt_footer || ''),
    lowStockThreshold: Number(row.low_stock_threshold ?? 5),
    themeId,
    fontId,
    printerConfig,
    receiptConfig,
    pageConfig,
    shortcuts,
  };
}

export async function updateSettingsD1(
  db: D1Database,
  input: Partial<StoreSettings>,
  actorId: number,
  actorName: string
): Promise<StoreSettings> {
  const current = await getSettingsD1(db);
  const shopName = typeof input.shopName === 'string' ? input.shopName.trim() : current.shopName;
  const shopAddress =
    typeof input.shopAddress === 'string' ? input.shopAddress.trim() : current.shopAddress;
  if (!shopName || !shopAddress) {
    throw new Error('Shop Name and Shop Address are required.');
  }

  const websiteUrl =
    input.websiteUrl !== undefined ? sanitizeWebsiteUrl(input.websiteUrl) : current.websiteUrl;
  const logoDataUrl =
    input.logoDataUrl !== undefined ? sanitizeLogoDataUrl(input.logoDataUrl) : current.logoDataUrl;
  const currencySymbol =
    typeof input.currencySymbol === 'string' && input.currencySymbol.trim()
      ? input.currencySymbol.trim()
      : current.currencySymbol || '₹';
  const taxRate =
    input.taxRate !== undefined
      ? Math.max(0, Math.min(50, Number(input.taxRate) || 0))
      : current.taxRate;
  const lowStockThreshold =
    input.lowStockThreshold !== undefined
      ? Math.max(1, Math.min(100, Math.round(Number(input.lowStockThreshold) || 5)))
      : current.lowStockThreshold;
  const themeId: ThemeId =
    input.themeId && VALID_THEME_IDS.includes(input.themeId) ? input.themeId : current.themeId;
  const fontId: FontId =
    input.fontId && VALID_FONT_IDS.includes(input.fontId) ? input.fontId : current.fontId;

  const printerConfig = normalizePrinterConfig(input.printerConfig ?? current.printerConfig);
  const printerWidth =
    input.printerWidth === '58mm' || input.printerWidth === '80mm'
      ? input.printerWidth
      : printerConfig.billingPrinter.paperWidth;
  printerConfig.billingPrinter.paperWidth = printerWidth;

  const receiptConfig = normalizeReceiptConfig(input.receiptConfig ?? current.receiptConfig);
  const pageConfig = normalizePageConfig(input.pageConfig ?? current.pageConfig);
  const shortcuts = normalizeShortcuts(input.shortcuts ?? current.shortcuts, true);

  await db.batch([
    db
      .prepare(`
        INSERT INTO settings (
          id, shop_name, shop_address, phone, phone2, instagram_id, whatsapp_number, website_url,
          logo_data_url, gstin, currency_symbol, tax_rate, printer_width, receipt_footer,
          low_stock_threshold, theme_id, font_id, printer_config_json, receipt_config_json,
          page_config_json, shortcuts_json
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shop_name = excluded.shop_name,
          shop_address = excluded.shop_address,
          phone = excluded.phone,
          phone2 = excluded.phone2,
          instagram_id = excluded.instagram_id,
          whatsapp_number = excluded.whatsapp_number,
          website_url = excluded.website_url,
          logo_data_url = excluded.logo_data_url,
          gstin = excluded.gstin,
          currency_symbol = excluded.currency_symbol,
          tax_rate = excluded.tax_rate,
          printer_width = excluded.printer_width,
          receipt_footer = excluded.receipt_footer,
          low_stock_threshold = excluded.low_stock_threshold,
          theme_id = excluded.theme_id,
          font_id = excluded.font_id,
          printer_config_json = excluded.printer_config_json,
          receipt_config_json = excluded.receipt_config_json,
          page_config_json = excluded.page_config_json,
          shortcuts_json = excluded.shortcuts_json
      `)
      .bind(
        shopName,
        shopAddress,
        typeof input.phone === 'string' ? input.phone.trim() : current.phone,
        typeof input.phone2 === 'string' ? input.phone2.trim() : current.phone2,
        typeof input.instagramId === 'string' ? input.instagramId.trim() : current.instagramId,
        typeof input.whatsappNumber === 'string' ? input.whatsappNumber.trim() : current.whatsappNumber,
        websiteUrl,
        logoDataUrl,
        typeof input.gstin === 'string' ? input.gstin.trim() : current.gstin,
        currencySymbol,
        taxRate,
        printerWidth,
        typeof input.receiptFooter === 'string' ? input.receiptFooter.trim() : current.receiptFooter,
        lowStockThreshold,
        themeId,
        fontId,
        JSON.stringify(printerConfig),
        JSON.stringify(receiptConfig),
        JSON.stringify(pageConfig),
        JSON.stringify(shortcuts)
      ),
    buildAuditInsertStmt(db, 'SETTINGS_UPDATED', 'settings', '1', actorId, actorName, {
      shopName,
      themeId,
      fontId,
      printerWidth,
      defaultLandingPage: pageConfig.defaultLandingPage,
    }),
  ]);

  return getSettingsD1(db);
}
