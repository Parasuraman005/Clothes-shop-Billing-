import {
  ArrowUpRight,
  Barcode,
  BarChart3,
  Boxes,
  FileSpreadsheet,
  History,
  Receipt,
  Settings,
  Users,
} from 'lucide-react';
import type { AuthUser, DashboardSummary, ModuleKey, StoreSettings } from '../types.ts';
import { formatCurrency } from '../lib/format.ts';

interface DashboardPageProps {
  user: AuthUser;
  settings: StoreSettings;
  summary: DashboardSummary | null;
  onNavigate: (module: ModuleKey) => void;
}

interface DashboardCardDef {
  key: Exclude<ModuleKey, 'dashboard'>;
  title: string;
  description: string;
  icon: typeof Receipt;
  accentClass: string;
  getMetric: (summary: DashboardSummary | null, currency: string) => string;
}

const DASHBOARD_CARDS: DashboardCardDef[] = [
  {
    key: 'billing',
    title: 'Billing',
    description: 'Fast POS checkout, barcode lookup, and thermal receipt printing',
    icon: Receipt,
    accentClass: 'bg-[#173B57] text-white group-hover:bg-[#2878B5]',
    getMetric: (s, cur) => (s ? `${formatCurrency(s.todaySalesTotal, cur)} today` : 'Ready for checkout'),
  },
  {
    key: 'inventory',
    title: 'Inventory',
    description: 'Garment stock levels, sizes, colours, and retail pricing',
    icon: Boxes,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: (s) => (s ? `${s.totalProducts} products · ${s.lowStockCount} low stock` : 'Manage catalog'),
  },
  {
    key: 'invoices',
    title: 'Invoice Entry',
    description: 'Supplier purchase invoices and pending payment settlements',
    icon: FileSpreadsheet,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: (s) => (s ? `${s.pendingInvoicesCount} unpaid invoices` : 'Supplier ledger'),
  },
  {
    key: 'sales',
    title: 'Sales History',
    description: 'Daily bill register, payment mode breakdown, and reprints',
    icon: History,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: (s) => (s ? `${s.todayBillsCount} bills today` : 'Transaction archive'),
  },
  {
    key: 'users',
    title: 'Users & Sales Representatives',
    description: 'Staff accounts, roles, module access, and POS verification',
    icon: Users,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: (s) => (s ? `${s.activeStaffCount} active accounts` : 'Access control'),
  },
  {
    key: 'reports',
    title: 'Reports',
    description: 'Revenue trends, sales rep performance, and stock valuation',
    icon: BarChart3,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: () => 'Analytics & CSV export',
  },
  {
    key: 'barcodes',
    title: 'Barcodes',
    description: 'Generate and print scannable Code 128 garment price tags',
    icon: Barcode,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: () => 'Label sheet generator',
  },
  {
    key: 'settings',
    title: 'Settings',
    description: 'Store profile, GSTIN, tax percentage, and thermal printer setup',
    icon: Settings,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    getMetric: (s) => (s ? 'Store & POS configuration' : 'Store configuration'),
  },
];

export function DashboardPage({ user, settings, summary, onNavigate }: DashboardPageProps) {
  return (
    <div className="h-full flex flex-col justify-between gap-2">
      <div className="bg-white border border-[#DCE3EC] rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-[0_1px_3px_rgba(23,59,87,0.05)]">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[#173B57]">Store Control Menu</h2>
          <p className="text-xs font-normal text-[#5A6B7F]">
            Welcome back, {user.fullName}. Select a module to begin.
          </p>
        </div>
        {summary && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#5A6B7F] tabular-nums">
            <span>
              Today&apos;s Revenue:{' '}
              <strong className="font-semibold text-[#173B57]">
                {formatCurrency(summary.todaySalesTotal, settings.currencySymbol)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            <span>
              Bills Issued: <strong className="font-semibold text-[#263445]">{summary.todayBillsCount}</strong>
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            <span>
              Low Stock Items:{' '}
              <strong className={`font-semibold ${summary.lowStockCount > 0 ? 'text-orange-600' : 'text-green-600'}`}>
                {summary.lowStockCount}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Eight navigation cards: 4 cards per row on desktop, zero wasted gaps */}
      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {DASHBOARD_CARDS.map((card) => {
          const Icon = card.icon;
          const allowed = user.role === 'admin' || user.permissions[card.key];
          return (
            <button
              key={card.key}
              type="button"
              disabled={!allowed}
              onClick={() => allowed && onNavigate(card.key)}
              className={`group relative flex flex-col justify-between text-left rounded-xl border p-4 transition-all duration-150 ${
                allowed
                  ? 'bg-white border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] hover:border-[#2878B5] hover:shadow-md cursor-pointer'
                  : 'bg-[#F5F7FA] border-[#DCE3EC]/70 opacity-60 cursor-not-allowed'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors duration-150 ${card.accentClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                {allowed && (
                  <ArrowUpRight className="h-4 w-4 text-[#94A3B8] group-hover:text-[#2878B5] transition-colors" />
                )}
              </div>

              <div className="my-2">
                <h3 className="text-sm font-bold text-[#173B57]">{card.title}</h3>
                <p className="mt-1 text-xs font-normal text-[#5A6B7F] leading-snug">{card.description}</p>
              </div>

              <div className="pt-2 border-t border-[#EAF3FA] text-xs font-medium text-[#2878B5] tabular-nums">
                {allowed ? card.getMetric(summary, settings.currencySymbol) : 'Permission required'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
