import type { AuthUser, UserPermissions } from '../types.ts';

export { DEFAULT_ROLE_PERMISSIONS } from '../../../shared/permissions.ts';

export const PAGE_PERMISSION_ITEMS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'billing', label: 'Billing' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'invoices', label: 'Invoice Entry' },
  { key: 'sales', label: 'Sales History' },
  { key: 'users', label: 'Users & Sales Representatives' },
  { key: 'reports', label: 'Reports' },
  { key: 'barcodes', label: 'Barcodes' },
  { key: 'settings', label: 'Settings' },
];

export const FUNCTIONAL_PERMISSION_GROUPS: Array<{
  title: string;
  items: Array<{ key: keyof UserPermissions; label: string }>;
}> = [
  {
    title: 'Products & Inventory',
    items: [
      { key: 'addProducts', label: 'Add Products' },
      { key: 'editProducts', label: 'Edit Products' },
      { key: 'deleteProducts', label: 'Delete Products' },
    ],
  },
  {
    title: 'Supplier Invoices',
    items: [
      { key: 'addInvoices', label: 'Add Invoices' },
      { key: 'editInvoices', label: 'Edit / Pay Invoices' },
      { key: 'deleteInvoices', label: 'Delete Invoices' },
    ],
  },
  {
    title: 'Billing & Sales',
    items: [
      { key: 'createBills', label: 'Create Bills' },
      { key: 'editBills', label: 'Edit Bills' },
      { key: 'deleteBills', label: 'Delete Bills' },
      { key: 'processReturns', label: 'Process Return Sales' },
      { key: 'applyDiscounts', label: 'Apply Discounts' },
    ],
  },
  {
    title: 'Users',
    items: [
      { key: 'addUsers', label: 'Add Users' },
      { key: 'editUsers', label: 'Edit Users' },
      { key: 'deleteUsers', label: 'Delete Users' },
    ],
  },
  {
    title: 'Sales Representatives',
    items: [
      { key: 'addSalesReps', label: 'Add Sales Reps' },
      { key: 'editSalesReps', label: 'Edit Sales Reps' },
      { key: 'deleteSalesReps', label: 'Delete Sales Reps' },
    ],
  },
  {
    title: 'Settings & Operations',
    items: [
      { key: 'modifySettings', label: 'Modify App Settings' },
      { key: 'exportReports', label: 'Export Reports (CSV)' },
      { key: 'printBarcodes', label: 'Print Barcodes' },
    ],
  },
];

export function hasPermission(user: AuthUser | null | undefined, perm: keyof UserPermissions): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.permissions?.[perm]);
}

export function formatUserCode(id: number): string {
  return `USR-${String(id).padStart(3, '0')}`;
}

export function formatRepCode(id: number): string {
  return `REP-${String(id).padStart(3, '0')}`;
}
