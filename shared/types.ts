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
  source: 'rep' | 'user';
  fullName: string;
  repName: string;
}

export interface StoreSettings {
  shopName: string;
  shopAddress: string;
  phone: string;
  gstin: string;
  currencySymbol: string;
  taxRate: number;
  printerWidth: '80mm' | '58mm';
  receiptFooter: string;
  lowStockThreshold: number;
}

export interface Product {
  id: number;
  barcode: string;
  name: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  purchasePrice: number;
  sellingPrice: number;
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
  lineTotal: number;
}

export type InvoicePaymentStatus = 'paid' | 'pending' | 'partial';

export interface SupplierInvoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  supplierName: string;
  supplierPhone: string;
  totalValue: number;
  paidAmount: number;
  paymentStatus: InvoicePaymentStatus;
  notes: string;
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
