import { useEffect, useState, type ReactNode } from 'react';
import {
  Barcode,
  BarChart3,
  Boxes,
  FileSpreadsheet,
  History,
  LayoutGrid,
  LogOut,
  Receipt,
  Settings,
  Users,
} from 'lucide-react';
import { formatDateDDMMYYYY, getTodayISO } from '../lib/format.ts';
import type { AuthUser, ModuleKey, StoreSettings } from '../types.ts';

interface AppShellProps {
  user: AuthUser;
  settings: StoreSettings;
  activeModule: ModuleKey;
  selectedDate: string;
  onNavigate: (module: ModuleKey) => void;
  onOpenSalesForDate: (isoDate: string) => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: typeof LayoutGrid;
  permission?: keyof AuthUser['permissions'];
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutGrid, permission: 'dashboard' },
  { key: 'billing', label: 'Billing', icon: Receipt, permission: 'billing' },
  { key: 'inventory', label: 'Inventory', icon: Boxes, permission: 'inventory' },
  { key: 'invoices', label: 'Invoice Entry', icon: FileSpreadsheet, permission: 'invoices' },
  { key: 'sales', label: 'Sales History', icon: History, permission: 'sales' },
  { key: 'users', label: 'Users & Reps', icon: Users, permission: 'users' },
  { key: 'reports', label: 'Reports', icon: BarChart3, permission: 'reports' },
  { key: 'barcodes', label: 'Barcodes', icon: Barcode, permission: 'barcodes' },
  { key: 'settings', label: 'Settings', icon: Settings, permission: 'settings' },
];

export function AppShell({
  user,
  settings,
  activeModule,
  selectedDate,
  onNavigate,
  onOpenSalesForDate,
  onLogout,
  children,
}: AppShellProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const showNavbar = settings.pageConfig?.showNavbar !== false;
  const showFooter = settings.pageConfig?.showFooter !== false;
  const canDashboard = user.role === 'admin' || user.permissions.dashboard;
  const canSettings = user.role === 'admin' || user.permissions.settings;
  const canSales = user.role === 'admin' || user.permissions.sales;

  const contactLine = [settings.phone, settings.phone2]
    .filter((v) => v && v.trim().length > 0)
    .join(' · ');

  const liveTodayISO = getTodayISO(now);
  const dayStr = now.toLocaleDateString('en-IN', { weekday: 'long' });
  const dateStr = formatDateDDMMYYYY(liveTodayISO);
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-[#F5F7FA] text-[#263445]">
      {/* Fixed Global Header (Non-scrollable, compact height & dynamic branding) */}
      <header className="shrink-0 w-full bg-white border-b border-[#DCE3EC] no-print">
        <div className="w-full px-3 py-1 flex items-center justify-between gap-2">
          {/* Left spacer / quick escape when navbar is hidden */}
          <div className="flex items-center gap-1.5 min-w-0">
            {!showNavbar && canDashboard && activeModule !== 'dashboard' && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/70 px-2 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#2878B5] hover:text-white transition-colors"
                title="Back to Dashboard"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Menu</span>
              </button>
            )}
          </div>

          {/* Center Brand Block: Optional Uploaded Shop Logo + Shop Name + Address */}
          <div className="flex items-center justify-center gap-2 min-w-0 text-center">
            {settings.logoDataUrl && (
              <img
                src={settings.logoDataUrl}
                alt={`${settings.shopName} logo`}
                className="h-7 w-7 rounded-lg object-contain border border-[#DCE3EC] bg-white p-0.5 shrink-0"
              />
            )}
            <div className="min-w-0">
              <h1 className="text-sm font-bold leading-tight tracking-tight text-[#173B57] truncate">
                {settings.shopName}
              </h1>
              <p className="text-[10px] leading-tight font-normal text-[#5A6B7F] truncate">
                {settings.shopAddress}
                {contactLine ? ` · ${contactLine}` : ''}
              </p>
            </div>
          </div>

          {/* Right Quick Actions when Navbar or Footer is hidden */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!showNavbar && canSettings && activeModule !== 'settings' && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA] transition-colors"
                title="Open Settings"
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            )}
            {!showFooter && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/60 px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#2878B5] hover:text-white transition-colors"
                title="Sign out"
              >
                <LogOut className="h-3 w-3" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Primary Navigation Bar (Conditionally shown via Page Settings) */}
        {showNavbar && (
          <nav
            aria-label="Primary application navigation"
            className="w-full bg-[#173B57] border-t border-[#123047]"
          >
            <div className="w-full px-1.5">
              <div className="flex items-center justify-start lg:justify-center gap-1 overflow-x-auto py-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.key;
                  const allowed =
                    !item.permission || user.role === 'admin' || user.permissions[item.permission];

                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={!allowed}
                      onClick={() => allowed && onNavigate(item.key)}
                      title={allowed ? item.label : 'Access restricted by administrator'}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#2878B5] text-white shadow-xs'
                          : allowed
                            ? 'text-[#EAF3FA] hover:bg-white/10 hover:text-white'
                            : 'text-white/35 cursor-not-allowed'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        )}
      </header>

      {/* Scrollable Main Content Viewport (Zero side gaps, full width) */}
      <main className="flex-1 min-h-0 w-full overflow-y-auto p-1">{children}</main>

      {/* Fixed Global Footer (Conditionally shown via Page Settings) */}
      {showFooter && (
        <footer className="shrink-0 w-full bg-white border-t border-[#DCE3EC] no-print">
          <div className="w-full px-3 py-1 flex flex-col sm:flex-row items-center justify-between gap-1 text-[11px] text-[#5A6B7F]">
            <div className="font-medium text-[#173B57] whitespace-nowrap">
              Developed and Designed by Parasuraman
            </div>

            <div className="flex items-center gap-2 font-mono tabular-nums text-[#263445]">
              <span>{timeStr}</span>
              <span aria-hidden="true" className="text-[#CBD5E1]">
                ·
              </span>
              {canSales ? (
                <button
                  type="button"
                  onClick={() => onOpenSalesForDate(liveTodayISO)}
                  title="View today's sales history"
                  className="hover:text-[#2878B5] hover:underline transition-colors"
                >
                  {dateStr}
                </button>
              ) : (
                <span>{dateStr}</span>
              )}
              <span aria-hidden="true" className="text-[#CBD5E1]">
                ·
              </span>
              <span className="font-sans font-medium text-[#173B57]">{dayStr}</span>
              {selectedDate && selectedDate !== liveTodayISO && canSales && (
                <>
                  <span aria-hidden="true" className="text-[#CBD5E1]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSalesForDate(selectedDate)}
                    className="font-sans text-[10px] font-semibold text-[#2878B5] hover:underline"
                    title="Jump to active filter date in Sales History"
                  >
                    Filter: {formatDateDDMMYYYY(selectedDate)}
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <span>
                Signed in as <strong className="font-semibold text-[#173B57]">{user.username}</strong>
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/60 px-2.5 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#2878B5] hover:text-white hover:border-[#2878B5] transition-colors"
              >
                <LogOut className="h-3 w-3" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
