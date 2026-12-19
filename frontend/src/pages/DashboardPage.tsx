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
import { DEFAULT_DASHBOARD_CARDS } from '../../../shared/settingsDefaults.ts';
import type {
  AuthUser,
  DashboardSummary,
  ModuleKey,
  ShortcutActionId,
  StoreSettings,
} from '../types.ts';
import { formatCurrency, formatDateDDMMYYYY } from '../lib/format.ts';

interface DashboardPageProps {
  user: AuthUser;
  settings: StoreSettings;
  summary: DashboardSummary | null;
  todayISO: string;
  selectedDate: string;
  onNavigate: (module: ModuleKey) => void;
  onOpenSalesForDate: (isoDate: string) => void;
  onOpenReportsForRange: (from: string, to: string) => void;
  onOpenLowStockInventory?: () => void;
}

interface CardVisualMeta {
  icon: typeof Receipt;
  accentClass: string;
  shortcutId: ShortcutActionId;
  getMetric: (summary: DashboardSummary | null, currency: string) => string;
}

const CARD_VISUAL_META: Record<Exclude<ModuleKey, 'dashboard'>, CardVisualMeta> = {
  billing: {
    icon: Receipt,
    accentClass: 'bg-[#173B57] text-white group-hover:bg-[#2878B5]',
    shortcutId: 'nav_billing',
    getMetric: (s, cur) => (s ? `${formatCurrency(s.todaySalesTotal, cur)} today` : 'Ready for checkout'),
  },
  inventory: {
    icon: Boxes,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_inventory',
    getMetric: (s) => (s ? `${s.totalProducts} products · ${s.lowStockCount} low stock` : 'Manage catalog'),
  },
  invoices: {
    icon: FileSpreadsheet,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_invoices',
    getMetric: (s) => (s ? `${s.pendingInvoicesCount} unpaid invoices` : 'Supplier ledger'),
  },
  sales: {
    icon: History,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_sales',
    getMetric: (s) => (s ? `${s.todayBillsCount} bills today` : 'Transaction archive'),
  },
  users: {
    icon: Users,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_users',
    getMetric: (s) => (s ? `${s.activeStaffCount} active accounts` : 'Access control'),
  },
  reports: {
    icon: BarChart3,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_reports',
    getMetric: () => 'Analytics & CSV export',
  },
  barcodes: {
    icon: Barcode,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_barcodes',
    getMetric: () => 'Label sheet generator',
  },
  settings: {
    icon: Settings,
    accentClass: 'bg-[#EAF3FA] text-[#173B57] group-hover:bg-[#2878B5] group-hover:text-white',
    shortcutId: 'nav_settings',
    getMetric: (s) => (s ? 'Store & POS configuration' : 'Store configuration'),
  },
};

export function DashboardPage({
  user,
  settings,
  summary,
  todayISO,
  selectedDate,
  onNavigate,
  onOpenSalesForDate,
  onOpenReportsForRange,
  onOpenLowStockInventory,
}: DashboardPageProps) {
  const configuredCards =
    settings.pageConfig?.dashboardCards?.length > 0
      ? settings.pageConfig.dashboardCards
      : DEFAULT_DASHBOARD_CARDS;

  const visibleCards = configuredCards.filter((card) => card.visible !== false);
  const shortcutById = new Map((settings.shortcuts ?? []).map((s) => [s.id, s.combo]));
  const canSettings = user.role === 'admin' || user.permissions.settings;
  const canSales = user.role === 'admin' || user.permissions.sales;
  const canReports = user.role === 'admin' || user.permissions.reports;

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
            <span className="font-mono font-semibold text-[#173B57]">
              {formatDateDDMMYYYY(todayISO)}
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            {canReports ? (
              <button
                type="button"
                onClick={() => onOpenReportsForRange(todayISO, todayISO)}
                className="hover:text-[#2878B5] transition-colors"
                title="Open today's report"
              >
                Today&apos;s Revenue:{' '}
                <strong className="font-semibold text-[#173B57]">
                  {formatCurrency(summary.todaySalesTotal, settings.currencySymbol)}
                </strong>
              </button>
            ) : (
              <span>
                Today&apos;s Revenue:{' '}
                <strong className="font-semibold text-[#173B57]">
                  {formatCurrency(summary.todaySalesTotal, settings.currencySymbol)}
                </strong>
              </span>
            )}
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            {canSales ? (
              <button
                type="button"
                onClick={() => onOpenSalesForDate(todayISO)}
                className="hover:text-[#2878B5] transition-colors"
                title="Open today's bills in Sales History"
              >
                Bills Issued: <strong className="font-semibold text-[#263445]">{summary.todayBillsCount}</strong>
              </button>
            ) : (
              <span>
                Bills Issued: <strong className="font-semibold text-[#263445]">{summary.todayBillsCount}</strong>
              </span>
            )}
            {selectedDate && selectedDate !== todayISO && canSales && (
              <>
                <span aria-hidden="true" className="text-[#CBD5E1]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onOpenSalesForDate(selectedDate)}
                  className="text-[#2878B5] font-semibold hover:underline"
                >
                  Active Date: {formatDateDDMMYYYY(selectedDate)}
                </button>
              </>
            )}
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            <span>
              Low Stock Items:{' '}
              {summary.lowStockCount > 0 && onOpenLowStockInventory ? (
                <button
                  type="button"
                  onClick={onOpenLowStockInventory}
                  className="font-semibold text-orange-600 hover:underline cursor-pointer"
                  title="View low stock items in Inventory"
                >
                  {summary.lowStockCount}
                </button>
              ) : (
                <strong className={`font-semibold ${summary.lowStockCount > 0 ? 'text-orange-600' : 'text-green-600'}`}>
                  {summary.lowStockCount}
                </strong>
              )}
            </span>
          </div>
        )}
      </div>

      {/* Configured Dashboard Navigation Cards */}
      {visibleCards.length === 0 ? (
        <div className="flex-1 bg-white border border-[#DCE3EC] rounded-xl flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-semibold text-[#173B57]">All dashboard cards are currently hidden.</p>
          <p className="mt-1 text-xs text-[#5A6B7F]">
            Re-enable menu cards from Settings → Page Settings or use the top navigation bar.
          </p>
          {canSettings && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f6397]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Open Page Settings</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {visibleCards.map((card) => {
            const meta = CARD_VISUAL_META[card.key];
            if (!meta) return null;
            const Icon = meta.icon;
            const allowed = user.role === 'admin' || user.permissions[card.key];
            const shortcutCombo = shortcutById.get(meta.shortcutId) || card.shortcutHint;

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
                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors duration-150 ${meta.accentClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {allowed && shortcutCombo && (
                      <span className="text-[10px] font-mono text-[#5A6B7F] bg-[#F5F7FA] border border-[#DCE3EC] rounded px-1.5 py-0.5">
                        {shortcutCombo}
                      </span>
                    )}
                    {allowed && (
                      <ArrowUpRight className="h-4 w-4 text-[#94A3B8] group-hover:text-[#2878B5] transition-colors" />
                    )}
                  </div>
                </div>

                <div className="my-2">
                  <h3 className="text-sm font-bold text-[#173B57]">{card.title}</h3>
                  <p className="mt-1 text-xs font-normal text-[#5A6B7F] leading-snug">{card.description}</p>
                </div>

                <div className="pt-2 border-t border-[#EAF3FA] text-xs font-medium text-[#2878B5] tabular-nums">
                  {allowed ? meta.getMetric(summary, settings.currencySymbol) : 'Permission required'}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
