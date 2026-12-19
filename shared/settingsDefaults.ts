import type {
  DashboardCardConfig,
  FontId,
  GstRateOption,
  PageConfig,
  PrinterConfig,
  ReceiptConfig,
  ShortcutBinding,
  StoreSettings,
  ThemeId,
} from './types.ts';

export const GST_RATE_OPTIONS: Array<{ value: GstRateOption; label: string }> = [
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '6', label: '6%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '24', label: '24%' },
  { value: 'Exempted', label: 'Exempted' },
];

const VALID_GST_RATES: ReadonlySet<string> = new Set(GST_RATE_OPTIONS.map((o) => o.value));

export function normalizeGstRate(raw: unknown, fallback: GstRateOption = '0'): GstRateOption {
  const s = String(raw ?? fallback).trim();
  return VALID_GST_RATES.has(s) ? (s as GstRateOption) : fallback;
}

export function getGstPercent(gstRate?: GstRateOption): number {
  if (!gstRate || gstRate === 'Exempted') return 0;
  const n = Number(gstRate);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  billingPrinter: {
    deviceId: 'sys-default-billing',
    printerName: 'System Thermal Receipt Printer (80mm)',
    connectionType: 'System Print Dialog',
    addressOrPort: '',
    isDefault: true,
    paperWidth: '80mm',
    autoPrintOnCheckout: false,
    copies: 1,
    silentMode: false,
    autoCut: true,
    escPosEnabled: true,
    printDensity: 'normal',
    marginPreset: 'compact',
  },
  labelPrinter: {
    deviceId: 'sys-default-label',
    printerName: 'System Barcode Label Printer',
    connectionType: 'System Print Dialog',
    addressOrPort: '',
    isDefault: true,
    labelType: '50x25mm Thermal Tag',
    showShopNameOnLabel: true,
    showPriceOnLabel: true,
    copiesPerLabel: 1,
    barcodeFormat: 'System Sheet',
    printDensity: 'normal',
    marginPreset: 'compact',
  },
  savedPrinters: [
    {
      id: 'sys-default-billing',
      name: 'System Thermal Receipt Printer (80mm)',
      connectionType: 'System Print Dialog',
      role: 'billing',
    },
    {
      id: 'sys-default-label',
      name: 'System Barcode Label Printer',
      connectionType: 'System Print Dialog',
      role: 'label',
    },
  ],
};

export const DEFAULT_RECEIPT_CONFIG: ReceiptConfig = {
  showLogo: true,
  showAddress: true,
  showPhone: true,
  showGstDetails: true,
  showInstagram: false,
  showWhatsapp: false,
  showWebsite: false,
  showFooter: true,
  columns: {
    serialNumber: false,
    itemName: true,
    category: false,
    rate: true,
    quantity: true,
    gstCalculation: false,
    amount: true,
  },
};

export const DEFAULT_DASHBOARD_CARDS: DashboardCardConfig[] = [
  {
    key: 'billing',
    title: 'Billing',
    description: 'Fast POS checkout, barcode lookup, and thermal receipt printing',
    visible: true,
    shortcutHint: 'Alt+B',
  },
  {
    key: 'inventory',
    title: 'Inventory',
    description: 'Garment stock levels, sizes, colours, and retail pricing',
    visible: true,
    shortcutHint: 'Alt+I',
  },
  {
    key: 'invoices',
    title: 'Invoice Entry',
    description: 'Supplier purchase invoices, GRNs, and payment settlements',
    visible: true,
    shortcutHint: 'Alt+N',
  },
  {
    key: 'sales',
    title: 'Sales History',
    description: 'Daily bill register, payment mode breakdown, and reprints',
    visible: true,
    shortcutHint: 'Alt+H',
  },
  {
    key: 'users',
    title: 'Users & Sales Representatives',
    description: 'Staff accounts, roles, module access, and POS verification',
    visible: true,
    shortcutHint: 'Alt+U',
  },
  {
    key: 'reports',
    title: 'Reports',
    description: 'Revenue trends, sales rep performance, and stock valuation',
    visible: true,
    shortcutHint: 'Alt+R',
  },
  {
    key: 'barcodes',
    title: 'Barcodes',
    description: 'Generate and print scannable Code 128 garment price tags',
    visible: true,
    shortcutHint: 'Alt+K',
  },
  {
    key: 'settings',
    title: 'Settings',
    description: 'Store profile, printers, themes, receipts, pages, and shortcuts',
    visible: true,
    shortcutHint: 'Alt+S',
  },
];

export const DEFAULT_PAGE_CONFIG: PageConfig = {
  showNavbar: true,
  showFooter: true,
  defaultLandingPage: 'dashboard',
  autoNavigateToDefault: true,
  dashboardCards: DEFAULT_DASHBOARD_CARDS,
};

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  { id: 'nav_dashboard', label: 'Open Dashboard', category: 'Navigation', combo: 'Alt+D', targetModule: 'dashboard' },
  { id: 'nav_billing', label: 'Open Billing POS', category: 'Navigation', combo: 'Alt+B', targetModule: 'billing' },
  { id: 'nav_inventory', label: 'Open Inventory', category: 'Navigation', combo: 'Alt+I', targetModule: 'inventory' },
  { id: 'nav_invoices', label: 'Open Invoice Entry', category: 'Navigation', combo: 'Alt+N', targetModule: 'invoices' },
  { id: 'nav_sales', label: 'Open Sales History', category: 'Navigation', combo: 'Alt+H', targetModule: 'sales' },
  { id: 'nav_users', label: 'Open Users & Sales Reps', category: 'Navigation', combo: 'Alt+U', targetModule: 'users' },
  { id: 'nav_reports', label: 'Open Reports', category: 'Navigation', combo: 'Alt+R', targetModule: 'reports' },
  { id: 'nav_barcodes', label: 'Open Barcodes', category: 'Navigation', combo: 'Alt+K', targetModule: 'barcodes' },
  { id: 'nav_settings', label: 'Open Settings', category: 'Navigation', combo: 'Alt+S', targetModule: 'settings' },
  { id: 'billing_focus_search', label: 'Focus Product Search (Billing)', category: 'Billing & Carts', combo: 'F2', targetModule: 'billing' },
  { id: 'billing_process_payment', label: 'Process Payment (Billing)', category: 'Billing & Carts', combo: 'F9', targetModule: 'billing' },
  { id: 'billing_quick_cash', label: 'Quick Cash Checkout (Billing)', category: 'Billing & Carts', combo: 'F10', targetModule: 'billing' },
  { id: 'billing_quick_upi', label: 'Quick UPI / QR Checkout (Billing)', category: 'Billing & Carts', combo: 'F11', targetModule: 'billing' },
  { id: 'billing_toggle_scanner', label: 'Toggle Barcode Scanner Input', category: 'Billing & Carts', combo: 'Alt+C', targetModule: 'billing' },
  { id: 'billing_select_customer', label: 'Select / Add Customer Modal', category: 'Billing & Carts', combo: 'Alt+M', targetModule: 'billing' },
  { id: 'billing_apply_discount', label: 'Apply Cart Discount', category: 'Billing & Carts', combo: 'Alt+G', targetModule: 'billing' },
  { id: 'billing_hold_cart', label: 'Hold Active Cart', category: 'Billing & Carts', combo: 'Alt+W', targetModule: 'billing' },
  { id: 'billing_clear_cart', label: 'Clear Active Cart (Billing)', category: 'Billing & Carts', combo: 'Alt+X', targetModule: 'billing' },
  { id: 'billing_tab_1', label: 'Switch to Billing Cart 1', category: 'Billing & Carts', combo: 'Alt+1', targetModule: 'billing' },
  { id: 'billing_tab_2', label: 'Switch to Billing Cart 2', category: 'Billing & Carts', combo: 'Alt+2', targetModule: 'billing' },
  { id: 'billing_tab_3', label: 'Switch to Billing Cart 3', category: 'Billing & Carts', combo: 'Alt+3', targetModule: 'billing' },
  { id: 'billing_tab_4', label: 'Switch to Billing Cart 4', category: 'Billing & Carts', combo: 'Alt+4', targetModule: 'billing' },
  { id: 'billing_tab_5', label: 'Switch to Billing Cart 5', category: 'Billing & Carts', combo: 'Alt+5', targetModule: 'billing' },
  { id: 'billing_tab_6', label: 'Switch to Billing Cart 6', category: 'Billing & Carts', combo: 'Alt+6', targetModule: 'billing' },
  { id: 'billing_next_tab', label: 'Cycle Next Billing Cart', category: 'Billing & Carts', combo: 'Alt+Tab', targetModule: 'billing' },
  { id: 'inventory_add_product', label: 'Add New Product (Inventory)', category: 'Actions', combo: 'Alt+P', targetModule: 'inventory' },
  { id: 'inventory_scan_barcode', label: 'Focus Barcode Scanner Studio', category: 'Actions', combo: 'Alt+V', targetModule: 'barcodes' },
  { id: 'sales_print_last', label: 'Print Last Receipt Copy', category: 'Actions', combo: 'Alt+L', targetModule: 'sales' },
  { id: 'reports_export_csv', label: 'Export Sales Report CSV', category: 'Actions', combo: 'Alt+E', targetModule: 'reports' },
];

export const VALID_THEME_IDS: ThemeId[] = [
  'navy_retail',
  'emerald_atelier',
  'charcoal_noir',
  'royal_indigo',
  'terracotta_boutique',
  'slate_titanium',
  'crimson_luxury',
  'nordic_frost',
  'olive_heritage',
  'violet_aurora',
  'sable_bronze',
  'monochrome_pro',
];

export const VALID_FONT_IDS: FontId[] = [
  'plus_jakarta_sans',
  'inter',
  'dm_sans',
  'outfit',
  'manrope',
  'public_sans',
  'urbanist',
  'bricolage_grotesque',
  'archivo',
  'cabin',
  'albert_sans',
  'space_grotesk',
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  shopName: 'ThreadLine Apparel Studio',
  shopAddress: '42 Cathedral Commercial Arcade, Anna Salai, Chennai - 600002',
  phone: '+91 44 2815 4920',
  phone2: '',
  instagramId: '',
  whatsappNumber: '',
  websiteUrl: '',
  logoDataUrl: '',
  gstin: '33AABCT4829L1Z5',
  currencySymbol: '₹',
  taxRate: 5,
  printerWidth: '80mm',
  receiptFooter: 'Thank you for shopping with us! Exchange within 7 days with original tags & bill.',
  lowStockThreshold: 5,
  themeId: 'navy_retail',
  fontId: 'plus_jakarta_sans',
  printerConfig: DEFAULT_PRINTER_CONFIG,
  receiptConfig: DEFAULT_RECEIPT_CONFIG,
  pageConfig: DEFAULT_PAGE_CONFIG,
  shortcuts: DEFAULT_SHORTCUTS,
};
