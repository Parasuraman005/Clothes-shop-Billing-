import type {
  DashboardCardConfig,
  PageConfig,
  PrinterConfig,
  ReceiptConfig,
  ShortcutBinding,
  StoreSettings,
  ThemeId,
} from './types.ts';

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  billingPrinter: {
    deviceId: 'sys-default-billing',
    printerName: 'System Thermal Receipt Printer (80mm)',
    connectionType: 'System Print Dialog',
    isDefault: true,
    paperWidth: '80mm',
    autoPrintOnCheckout: false,
    copies: 1,
    silentMode: false,
  },
  labelPrinter: {
    deviceId: 'sys-default-label',
    printerName: 'System Barcode Label Printer',
    connectionType: 'System Print Dialog',
    isDefault: true,
    labelType: '50x25mm Thermal Tag',
    showShopNameOnLabel: true,
    showPriceOnLabel: true,
    copiesPerLabel: 1,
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
  { id: 'billing_clear_cart', label: 'Clear Active Cart (Billing)', category: 'Billing & Carts', combo: 'Alt+X', targetModule: 'billing' },
  { id: 'billing_tab_1', label: 'Switch to Billing Cart 1', category: 'Billing & Carts', combo: 'Alt+1', targetModule: 'billing' },
  { id: 'billing_tab_2', label: 'Switch to Billing Cart 2', category: 'Billing & Carts', combo: 'Alt+2', targetModule: 'billing' },
  { id: 'billing_tab_3', label: 'Switch to Billing Cart 3', category: 'Billing & Carts', combo: 'Alt+3', targetModule: 'billing' },
  { id: 'billing_tab_4', label: 'Switch to Billing Cart 4', category: 'Billing & Carts', combo: 'Alt+4', targetModule: 'billing' },
  { id: 'billing_tab_5', label: 'Switch to Billing Cart 5', category: 'Billing & Carts', combo: 'Alt+5', targetModule: 'billing' },
  { id: 'billing_next_tab', label: 'Cycle Next Billing Cart', category: 'Billing & Carts', combo: 'Alt+Tab', targetModule: 'billing' },
  { id: 'inventory_add_product', label: 'Add New Product (Inventory)', category: 'Actions', combo: 'Alt+P', targetModule: 'inventory' },
];

export const VALID_THEME_IDS: ThemeId[] = [
  'navy_retail',
  'emerald_atelier',
  'charcoal_noir',
  'royal_indigo',
  'terracotta_boutique',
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
  printerConfig: DEFAULT_PRINTER_CONFIG,
  receiptConfig: DEFAULT_RECEIPT_CONFIG,
  pageConfig: DEFAULT_PAGE_CONFIG,
  shortcuts: DEFAULT_SHORTCUTS,
};
