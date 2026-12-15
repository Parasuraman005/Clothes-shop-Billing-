export type ModuleKey =
  | 'dashboard'
  | 'billing'
  | 'inventory'
  | 'invoices'
  | 'sales'
  | 'users'
  | 'reports'
  | 'barcodes'
  | 'settings';

export type UserRole = 'admin' | 'manager' | 'sales_rep';

export interface UserPermissions {
  // Page accessibilities
  dashboard: boolean;
  billing: boolean;
  inventory: boolean;
  invoices: boolean;
  sales: boolean;
  users: boolean;
  reports: boolean;
  barcodes: boolean;
  settings: boolean;
  // Granular functional permissions
  addProducts: boolean;
  editProducts: boolean;
  deleteProducts: boolean;
  addInvoices: boolean;
  editInvoices: boolean;
  deleteInvoices: boolean;
  createBills: boolean;
  editBills: boolean;
  deleteBills: boolean;
  addUsers: boolean;
  editUsers: boolean;
  deleteUsers: boolean;
  addSalesReps: boolean;
  editSalesReps: boolean;
  deleteSalesReps: boolean;
  modifySettings: boolean;
  exportReports: boolean;
  printBarcodes: boolean;
  applyDiscounts: boolean;
}

export interface AuthUser {
  id: number;
  fullName: string;
  username: string;
  role: UserRole;
  phone: string;
  email: string;
  salesRepName: string;
  hasSalesPassword: boolean;
  isActive: boolean;
  permissions: UserPermissions;
  createdAt: string;
}

export interface SalesRepresentative {
  id: number;
  fullName: string;
  repName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SalesRepOption {
  key: string; // 'rep:<id>' or 'user:<id>'
  id: number;
  code: string; // 'REP-001' or 'USR-001'
  source: 'rep' | 'user';
  fullName: string;
  repName: string;
}

export interface Customer {
  id: number;
  customerCode: string;
  name: string;
  phone: string;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategory {
  id: number;
  name: string;
  description: string;
  createdAt: string;
}

export type GstRateOption = '0' | '5' | '6' | '12' | '18' | '24' | 'Exempted';

export type ThemeId =
  | 'navy_retail'
  | 'emerald_atelier'
  | 'charcoal_noir'
  | 'royal_indigo'
  | 'terracotta_boutique';

export type PrinterConnectionType =
  | 'USB / Wired'
  | 'Network / Wireless'
  | 'System Print Dialog';

export type LabelTemplateType =
  | '50x25mm Thermal Tag'
  | '38x25mm Apparel Sticker'
  | '40x30mm Hang Tag'
  | 'A4 24-Up Sheet';

export interface PrinterDeviceConfig {
  deviceId: string;
  printerName: string;
  connectionType: PrinterConnectionType;
  isDefault: boolean;
}

export interface BillingPrinterConfig extends PrinterDeviceConfig {
  paperWidth: '80mm' | '58mm';
  autoPrintOnCheckout: boolean;
  copies: number;
  silentMode: boolean;
}

export interface LabelPrinterConfig extends PrinterDeviceConfig {
  labelType: LabelTemplateType;
  showShopNameOnLabel: boolean;
  showPriceOnLabel: boolean;
  copiesPerLabel: number;
}

export interface PrinterConfig {
  billingPrinter: BillingPrinterConfig;
  labelPrinter: LabelPrinterConfig;
  savedPrinters: Array<{
    id: string;
    name: string;
    connectionType: PrinterConnectionType;
    role: 'billing' | 'label' | 'both';
    addressOrPort?: string;
  }>;
}

export interface ReceiptTableColumnsConfig {
  serialNumber: boolean;
  itemName: boolean;
  category: boolean;
  rate: boolean;
  quantity: boolean;
  gstCalculation: boolean;
  amount: boolean;
}

export interface ReceiptConfig {
  showLogo: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showGstDetails: boolean;
  showInstagram: boolean;
  showWhatsapp: boolean;
  showWebsite: boolean;
  showFooter: boolean;
  columns: ReceiptTableColumnsConfig;
}

export interface DashboardCardConfig {
  key: Exclude<ModuleKey, 'dashboard'>;
  title: string;
  description: string;
  visible: boolean;
  shortcutHint?: string;
}

export interface PageConfig {
  showNavbar: boolean;
  showFooter: boolean;
  defaultLandingPage: ModuleKey;
  autoNavigateToDefault: boolean;
  dashboardCards: DashboardCardConfig[];
}

export type ShortcutActionId =
  | 'nav_dashboard'
  | 'nav_billing'
  | 'nav_inventory'
  | 'nav_invoices'
  | 'nav_sales'
  | 'nav_users'
  | 'nav_reports'
  | 'nav_barcodes'
  | 'nav_settings'
  | 'billing_focus_search'
  | 'billing_process_payment'
  | 'billing_clear_cart'
  | 'billing_tab_1'
  | 'billing_tab_2'
  | 'billing_tab_3'
  | 'billing_tab_4'
  | 'billing_tab_5'
  | 'billing_next_tab'
  | 'inventory_add_product';

export interface ShortcutBinding {
  id: ShortcutActionId;
  label: string;
  category: 'Navigation' | 'Billing & Carts' | 'Actions';
  combo: string;
  targetModule?: ModuleKey;
}

export interface StoreSettings {
  shopName: string;
  shopAddress: string;
  phone: string;
  phone2: string;
  instagramId: string;
  whatsappNumber: string;
  websiteUrl: string;
  logoDataUrl: string;
  gstin: string;
  currencySymbol: string;
  taxRate: number;
  printerWidth: '80mm' | '58mm';
  receiptFooter: string;
  lowStockThreshold: number;
  themeId: ThemeId;
  printerConfig: PrinterConfig;
  receiptConfig: ReceiptConfig;
  pageConfig: PageConfig;
  shortcuts: ShortcutBinding[];
}

export interface Product {
  id: number;
  productCode: string;
  barcode: string;
  name: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  purchasePrice: number;
  sellingPrice: number;
  offerRate: number | null;
  gstRate: GstRateOption;
  gstInclusive: boolean;
  availableQty: number;
  minStockLevel: number;
  createdAt: string;
  updatedAt: string;
}

export interface BillItem {
  id?: number;
  productId: number;
  barcode: string;
  productName: string;
  category?: string;
  gstRate?: GstRateOption;
  size: string;
  colour: string;
  rate: number;
  quantity: number;
  amount: number;
}

export type PaymentMode = 'Cash' | 'UPI' | 'Card';

export interface Bill {
  id: number;
  billNumber: string;
  billDate: string; // YYYY-MM-DD
  billTimestamp: string; // ISO
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentMode: PaymentMode;
  salesRepId: number;
  salesRepName: string;
  createdBy: string;
  items: BillItem[];
}

export interface InvoiceItem {
  id?: number;
  productId: number | null;
  barcode: string;
  productName: string;
  quantity: number;
  unitCost: number;
  sellingRate: number;
  gstRate: GstRateOption;
  lineTotal: number;
}

export type InvoicePaymentStatus = 'paid' | 'pending' | 'partial';

export interface SupplierInvoice {
  id: number;
  invoiceNumber: string;
  grnNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  supplierName: string;
  supplierPhone: string;
  totalValue: number;
  enteredTotalValue: number;
  paidAmount: number;
  paymentStatus: InvoicePaymentStatus;
  notes: string;
  authorizedRepName: string;
  createdBy: string;
  createdAt: string;
  items: InvoiceItem[];
}

export interface DashboardSummary {
  todaySalesTotal: number;
  todayBillsCount: number;
  totalProducts: number;
  lowStockCount: number;
  pendingInvoicesCount: number;
  activeStaffCount: number;
}

export interface ReportsData {
  dateFrom: string;
  dateTo: string;
  totalRevenue: number;
  totalBills: number;
  averageBillValue: number;
  totalItemsSold: number;
  paymentBreakdown: {
    Cash: number;
    UPI: number;
    Card: number;
  };
  dailySales: Array<{
    date: string;
    revenue: number;
    bills: number;
  }>;
  salesByRep: Array<{
    salesRepName: string;
    billsCount: number;
    totalRevenue: number;
  }>;
  topProducts: Array<{
    productName: string;
    barcode: string;
    qtySold: number;
    revenue: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    productCount: number;
    totalUnits: number;
    retailValue: number;
  }>;
  inventoryValuation: {
    totalSkus: number;
    totalUnits: number;
    totalPurchaseValue: number;
    totalRetailValue: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  payablesSummary: {
    totalInvoices: number;
    pendingAmount: number;
    paidAmount: number;
  };
}
