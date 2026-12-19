import type { UserPermissions, UserRole } from './types.ts';

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, UserPermissions> = {
  admin: {
    dashboard: true,
    billing: true,
    inventory: true,
    invoices: true,
    sales: true,
    users: true,
    reports: true,
    barcodes: true,
    settings: true,
    addProducts: true,
    editProducts: true,
    deleteProducts: true,
    addInvoices: true,
    editInvoices: true,
    deleteInvoices: true,
    createBills: true,
    editBills: true,
    deleteBills: true,
    processReturns: true,
    addUsers: true,
    editUsers: true,
    deleteUsers: true,
    addSalesReps: true,
    editSalesReps: true,
    deleteSalesReps: true,
    modifySettings: true,
    exportReports: true,
    printBarcodes: true,
    applyDiscounts: true,
  },
  manager: {
    dashboard: true,
    billing: true,
    inventory: true,
    invoices: true,
    sales: true,
    users: false,
    reports: true,
    barcodes: true,
    settings: false,
    addProducts: true,
    editProducts: true,
    deleteProducts: false,
    addInvoices: true,
    editInvoices: true,
    deleteInvoices: false,
    createBills: true,
    editBills: true,
    deleteBills: false,
    processReturns: true,
    addUsers: false,
    editUsers: false,
    deleteUsers: false,
    addSalesReps: false,
    editSalesReps: false,
    deleteSalesReps: false,
    modifySettings: false,
    exportReports: true,
    printBarcodes: true,
    applyDiscounts: true,
  },
  sales_rep: {
    dashboard: true,
    billing: true,
    inventory: true,
    invoices: false,
    sales: true,
    users: false,
    reports: false,
    barcodes: true,
    settings: false,
    addProducts: false,
    editProducts: false,
    deleteProducts: false,
    addInvoices: false,
    editInvoices: false,
    deleteInvoices: false,
    createBills: true,
    editBills: false,
    deleteBills: false,
    processReturns: false,
    addUsers: false,
    editUsers: false,
    deleteUsers: false,
    addSalesReps: false,
    editSalesReps: false,
    deleteSalesReps: false,
    modifySettings: false,
    exportReports: false,
    printBarcodes: true,
    applyDiscounts: false,
  },
};

export function defaultPermissionsForRole(role: UserRole): UserPermissions {
  return { ...DEFAULT_ROLE_PERMISSIONS[role] };
}

export function normalizePermissions(
  raw: Partial<UserPermissions> | null | undefined,
  role: UserRole
): UserPermissions {
  const defaults = defaultPermissionsForRole(role);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const pick = (key: keyof UserPermissions, fallback: boolean): boolean =>
    typeof raw[key] === 'boolean' ? Boolean(raw[key]) : fallback;

  const billing = pick('billing', defaults.billing);
  const inventory = pick('inventory', defaults.inventory);
  const invoices = pick('invoices', defaults.invoices);
  const sales = pick('sales', defaults.sales);
  const users = pick('users', defaults.users);
  const reports = pick('reports', defaults.reports);
  const barcodes = pick('barcodes', defaults.barcodes);
  const settings = pick('settings', defaults.settings);

  return {
    dashboard: pick('dashboard', defaults.dashboard),
    billing,
    inventory,
    invoices,
    sales,
    users,
    reports,
    barcodes,
    settings,
    addProducts: pick('addProducts', inventory && defaults.addProducts),
    editProducts: pick('editProducts', inventory && defaults.editProducts),
    deleteProducts: pick('deleteProducts', inventory && defaults.deleteProducts),
    addInvoices: pick('addInvoices', invoices && defaults.addInvoices),
    editInvoices: pick('editInvoices', invoices && defaults.editInvoices),
    deleteInvoices: pick('deleteInvoices', invoices && defaults.deleteInvoices),
    createBills: pick('createBills', billing && defaults.createBills),
    editBills: pick('editBills', sales && defaults.editBills),
    deleteBills: pick('deleteBills', sales && defaults.deleteBills),
    processReturns: pick('processReturns', billing && defaults.processReturns),
    addUsers: pick('addUsers', users && defaults.addUsers),
    editUsers: pick('editUsers', users && defaults.editUsers),
    deleteUsers: pick('deleteUsers', users && defaults.deleteUsers),
    addSalesReps: pick('addSalesReps', users && defaults.addSalesReps),
    editSalesReps: pick('editSalesReps', users && defaults.editSalesReps),
    deleteSalesReps: pick('deleteSalesReps', users && defaults.deleteSalesReps),
    modifySettings: pick('modifySettings', settings && defaults.modifySettings),
    exportReports: pick('exportReports', reports && defaults.exportReports),
    printBarcodes: pick('printBarcodes', barcodes && defaults.printBarcodes),
    applyDiscounts: pick('applyDiscounts', billing && defaults.applyDiscounts),
  };
}
