/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_STORE_SETTINGS } from '../../shared/settingsDefaults.ts';
import { apiService } from './lib/api.ts';
import { getTodayISO, shiftLocalDaysISO } from './lib/format.ts';
import { PrintQueueProvider } from './lib/printQueue.tsx';
import { matchesShortcut } from './lib/shortcuts.ts';
import { applyFontToDocument, applyThemeToDocument } from './lib/themes.ts';
import type { AuthUser, DashboardSummary, FontId, ModuleKey, StoreSettings, ThemeId } from './types.ts';
import { AppShell } from './components/AppShell.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import {
  BillingPage,
  createInitialBillingTabs,
  type BillingTabDraft,
  type BillingTabId,
} from './pages/BillingPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { InvoicesPage } from './pages/InvoicesPage.tsx';
import { SalesHistoryPage } from './pages/SalesHistoryPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { BarcodesPage } from './pages/BarcodesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const MODULE_ORDER: ModuleKey[] = [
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

function userHasModuleAccess(targetUser: AuthUser | null, mod: ModuleKey): boolean {
  if (!targetUser) return false;
  return targetUser.role === 'admin' || Boolean(targetUser.permissions[mod]);
}

function dispatchShortcutEvent(actionId: string, delayMs = 0) {
  const trigger = () => {
    window.dispatchEvent(
      new CustomEvent('threadline:shortcut', {
        detail: { actionId },
      })
    );
  };
  if (delayMs > 0) {
    window.setTimeout(trigger, delayMs);
  } else {
    trigger();
  }
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [loginBrand, setLoginBrand] = useState<{
    shopName: string;
    logoDataUrl: string;
    themeId: ThemeId | string;
    fontId: FontId | string;
  }>({
    shopName: DEFAULT_STORE_SETTINGS.shopName,
    logoDataUrl: '',
    themeId: DEFAULT_STORE_SETTINGS.themeId,
    fontId: DEFAULT_STORE_SETTINGS.fontId,
  });

  // Session held strictly in React state memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [billingTabs, setBillingTabs] = useState<Record<BillingTabId, BillingTabDraft>>(() =>
    createInitialBillingTabs()
  );
  const [activeBillingTab, setActiveBillingTab] = useState<BillingTabId>(1);

  // Interconnected date state shared across Dashboard, Billing, Invoices, Sales History, and Reports
  const [todayISO, setTodayISO] = useState<string>(() => getTodayISO());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [salesShowAllDates, setSalesShowAllDates] = useState<boolean>(false);
  const [reportDateRange, setReportDateRange] = useState<{ from: string; to: string }>(() => {
    const today = getTodayISO();
    return { from: shiftLocalDaysISO(-29, today), to: today };
  });
  const [invoiceDateFilter, setInvoiceDateFilter] = useState<string | null>(null);
  const [inventoryInitialLowStock, setInventoryInitialLowStock] = useState<boolean>(false);
  const [barcodePreselectedProductId, setBarcodePreselectedProductId] = useState<number | null>(null);

  const pendingLandingRef = useRef(false);

  // Keep today's date in sync across midnight rollover while app stays open
  useEffect(() => {
    const timer = window.setInterval(() => {
      const liveToday = getTodayISO();
      setTodayISO((prevToday) => {
        if (prevToday === liveToday) return prevToday;
        setSelectedDate((prevSel) => (prevSel === prevToday ? liveToday : prevSel));
        setReportDateRange((prevRange) =>
          prevRange.to === prevToday
            ? {
                from:
                  prevRange.from === prevToday
                    ? liveToday
                    : shiftLocalDaysISO(-29, liveToday),
                to: liveToday,
              }
            : prevRange
        );
        return liveToday;
      });
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    async function checkAuthStatus() {
      try {
        const status = await apiService.auth.status();
        setNeedsAdminSetup(status.needsAdminSetup);
        const nextTheme = status.themeId || DEFAULT_STORE_SETTINGS.themeId;
        const nextFont = (status.fontId as FontId) || DEFAULT_STORE_SETTINGS.fontId;
        setLoginBrand({
          shopName: status.shopName || DEFAULT_STORE_SETTINGS.shopName,
          logoDataUrl: status.logoDataUrl || '',
          themeId: nextTheme,
          fontId: nextFont,
        });
        applyThemeToDocument(nextTheme);
        applyFontToDocument(nextFont);
      } catch {
        applyThemeToDocument(DEFAULT_STORE_SETTINGS.themeId);
        applyFontToDocument(DEFAULT_STORE_SETTINGS.fontId);
      } finally {
        setBooting(false);
      }
    }
    checkAuthStatus();
  }, []);

  useEffect(() => {
    applyThemeToDocument(token ? settings.themeId : loginBrand.themeId);
    applyFontToDocument(token ? settings.fontId : loginBrand.fontId);
  }, [token, settings.themeId, settings.fontId, loginBrand.themeId, loginBrand.fontId]);

  const refreshDashboardAndSettings = useCallback(
    async (authToken: string, authUserOverride?: AuthUser | null) => {
      try {
        const data = await apiService.dashboard.get(authToken);
        setDashboardSummary(data.summary);
        setSettings(data.settings);
        setLoginBrand({
          shopName: data.settings.shopName,
          logoDataUrl: data.settings.logoDataUrl,
          themeId: data.settings.themeId,
          fontId: data.settings.fontId,
        });

        if (pendingLandingRef.current) {
          pendingLandingRef.current = false;
          const targetUser = authUserOverride ?? user;
          const pageCfg = data.settings.pageConfig;
          if (
            pageCfg?.autoNavigateToDefault &&
            pageCfg.defaultLandingPage &&
            userHasModuleAccess(targetUser, pageCfg.defaultLandingPage)
          ) {
            setActiveModule(pageCfg.defaultLandingPage);
          }
        }
      } catch {
        pendingLandingRef.current = false;
      }
    },
    [user]
  );

  function handleAuthenticated(nextToken: string, nextUser: AuthUser) {
    pendingLandingRef.current = true;
    setToken(nextToken);
    setUser(nextUser);
    setNeedsAdminSetup(false);
    const firstAllowed =
      MODULE_ORDER.find((m) => nextUser.role === 'admin' || nextUser.permissions[m]) ?? 'dashboard';
    setActiveModule(firstAllowed);
    refreshDashboardAndSettings(nextToken, nextUser);
  }

  function handleLogout() {
    if (token) {
      void apiService.auth.logout(token).catch(() => {});
    }
    pendingLandingRef.current = false;
    const liveToday = getTodayISO();
    setLoginBrand({
      shopName: settings.shopName,
      logoDataUrl: settings.logoDataUrl,
      themeId: settings.themeId,
      fontId: settings.fontId,
    });
    setToken(null);
    setUser(null);
    setDashboardSummary(null);
    setBillingTabs(createInitialBillingTabs());
    setActiveBillingTab(1);
    setTodayISO(liveToday);
    setSelectedDate(liveToday);
    setSalesShowAllDates(false);
    setReportDateRange({ from: shiftLocalDaysISO(-29, liveToday), to: liveToday });
    setInvoiceDateFilter(null);
    setInventoryInitialLowStock(false);
    setBarcodePreselectedProductId(null);
    setActiveModule('dashboard');
  }

  const openSalesForDate = useCallback(
    (isoDate: string) => {
      setSelectedDate(isoDate);
      setSalesShowAllDates(false);
      if (userHasModuleAccess(user, 'sales')) {
        setActiveModule('sales');
      }
    },
    [user]
  );

  const openReportsForRange = useCallback(
    (from: string, to: string) => {
      setReportDateRange({ from, to });
      setSelectedDate(to);
      if (userHasModuleAccess(user, 'reports')) {
        setActiveModule('reports');
      }
    },
    [user]
  );

  // Global Keyboard Shortcuts Engine (respects RBAC permissions & editable input safety)
  useEffect(() => {
    if (!token || !user) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.dataset?.shortcutRecorder === 'true') {
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const isEditable =
        Boolean(targetEl) &&
        (targetEl!.tagName === 'INPUT' ||
          targetEl!.tagName === 'TEXTAREA' ||
          targetEl!.tagName === 'SELECT' ||
          targetEl!.isContentEditable);

      const hasMainModifier = e.ctrlKey || e.altKey || e.metaKey;
      const isFunctionKey = /^F\d{1,2}$/i.test(e.key);
      if (isEditable && !hasMainModifier && !isFunctionKey) {
        return;
      }

      const bindings = settings.shortcuts ?? DEFAULT_STORE_SETTINGS.shortcuts;
      const matched = bindings.find((b) => b.combo && matchesShortcut(e, b.combo));
      if (!matched) return;

      const effectiveMod: ModuleKey = userHasModuleAccess(user, activeModule)
        ? activeModule
        : MODULE_ORDER.find((m) => userHasModuleAccess(user, m)) ?? 'dashboard';

      switch (matched.id) {
        case 'nav_dashboard':
        case 'nav_billing':
        case 'nav_inventory':
        case 'nav_invoices':
        case 'nav_sales':
        case 'nav_users':
        case 'nav_reports':
        case 'nav_barcodes':
        case 'nav_settings': {
          const targetMod = matched.targetModule;
          if (targetMod && userHasModuleAccess(user, targetMod)) {
            e.preventDefault();
            setActiveModule(targetMod);
          }
          break;
        }
        case 'billing_tab_1':
        case 'billing_tab_2':
        case 'billing_tab_3':
        case 'billing_tab_4':
        case 'billing_tab_5':
        case 'billing_tab_6': {
          if (userHasModuleAccess(user, 'billing')) {
            e.preventDefault();
            const tabNum = Number(matched.id.replace('billing_tab_', '')) as BillingTabId;
            setActiveModule('billing');
            setActiveBillingTab(tabNum);
          }
          break;
        }
        case 'billing_next_tab': {
          if (userHasModuleAccess(user, 'billing')) {
            e.preventDefault();
            setActiveModule('billing');
            setActiveBillingTab((prev) => ((prev % 6) + 1) as BillingTabId);
          }
          break;
        }
        case 'billing_focus_search':
        case 'billing_process_payment':
        case 'billing_clear_cart': {
          if (userHasModuleAccess(user, 'billing')) {
            e.preventDefault();
            if (effectiveMod !== 'billing') {
              setActiveModule('billing');
              dispatchShortcutEvent(matched.id, 60);
            } else {
              dispatchShortcutEvent(matched.id, 0);
            }
          }
          break;
        }
        case 'inventory_add_product': {
          if (
            userHasModuleAccess(user, 'inventory') &&
            (user.role === 'admin' || user.permissions.addProducts)
          ) {
            e.preventDefault();
            if (effectiveMod !== 'inventory') {
              setActiveModule('inventory');
              dispatchShortcutEvent(matched.id, 60);
            } else {
              dispatchShortcutEvent(matched.id, 0);
            }
          }
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [token, user, settings.shortcuts, activeModule]);

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#173B57] text-[#EAF3FA] text-sm">
        Loading ThreadLine Retail...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <LoginPage
        needsAdminSetup={needsAdminSetup}
        shopName={loginBrand.shopName}
        logoDataUrl={loginBrand.logoDataUrl}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const fallbackModule: ModuleKey =
    MODULE_ORDER.find((m) => userHasModuleAccess(user, m)) ?? 'dashboard';
  const effectiveModule: ModuleKey = userHasModuleAccess(user, activeModule)
    ? activeModule
    : fallbackModule;
  const anyPageAllowed = MODULE_ORDER.some((m) => userHasModuleAccess(user, m));

  return (
    <PrintQueueProvider token={token} settings={settings}>
      <AppShell
        user={user}
        settings={settings}
        activeModule={effectiveModule}
        selectedDate={selectedDate}
        onNavigate={(mod) => {
          if (userHasModuleAccess(user, mod)) {
            if (mod === 'inventory') setInventoryInitialLowStock(false);
            if (mod === 'barcodes') setBarcodePreselectedProductId(null);
            setActiveModule(mod);
          }
        }}
        onOpenSalesForDate={openSalesForDate}
        onLogout={handleLogout}
      >
      {!anyPageAllowed ? (
        <div className="h-full flex items-center justify-center bg-white rounded-xl border border-[#DCE3EC] p-6 text-center">
          <div>
            <h2 className="text-base font-bold text-[#173B57]">No Module Access Assigned</h2>
            <p className="mt-1 text-xs text-[#5A6B7F]">
              Your account currently has no page permissions enabled. Please contact a Store Administrator.
            </p>
          </div>
        </div>
      ) : (
        <>
          {effectiveModule === 'dashboard' && (
            <DashboardPage
              user={user}
              settings={settings}
              summary={dashboardSummary}
              todayISO={todayISO}
              selectedDate={selectedDate}
              onNavigate={(mod) => {
                if (mod === 'inventory') setInventoryInitialLowStock(false);
                setActiveModule(mod);
              }}
              onOpenSalesForDate={openSalesForDate}
              onOpenReportsForRange={openReportsForRange}
              onOpenLowStockInventory={() => {
                setInventoryInitialLowStock(true);
                setActiveModule('inventory');
              }}
            />
          )}

          {effectiveModule === 'billing' && (
            <BillingPage
              token={token}
              user={user}
              settings={settings}
              todayISO={todayISO}
              tabs={billingTabs}
              activeTabId={activeBillingTab}
              onSelectTab={setActiveBillingTab}
              onUpdateTab={(tabId, updater) =>
                setBillingTabs((prev) => ({
                  ...prev,
                  [tabId]: updater(prev[tabId]),
                }))
              }
              onBillCompleted={(billDate) => {
                setSelectedDate(billDate);
                refreshDashboardAndSettings(token);
              }}
              onViewSalesDate={openSalesForDate}
            />
          )}

          {effectiveModule === 'inventory' && (
            <InventoryPage
              token={token}
              user={user}
              settings={settings}
              initialLowStock={inventoryInitialLowStock}
              onNavigateToBarcodes={(productId) => {
                setInventoryInitialLowStock(false);
                setBarcodePreselectedProductId(productId ?? null);
                setActiveModule('barcodes');
              }}
              onInventoryChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'invoices' && (
            <InvoicesPage
              token={token}
              user={user}
              settings={settings}
              todayISO={todayISO}
              selectedDate={selectedDate}
              dateFilter={invoiceDateFilter}
              onDateFilterChange={setInvoiceDateFilter}
              onSelectDate={setSelectedDate}
              onOpenReportsForDate={(isoDate) => openReportsForRange(isoDate, isoDate)}
              onInvoicesChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'sales' && (
            <SalesHistoryPage
              token={token}
              user={user}
              settings={settings}
              todayISO={todayISO}
              selectedDate={selectedDate}
              showAllDates={salesShowAllDates}
              onSelectDate={setSelectedDate}
              onToggleShowAllDates={setSalesShowAllDates}
              onOpenReportsForDate={(isoDate) => openReportsForRange(isoDate, isoDate)}
              onSalesChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'users' && (
            <UsersPage
              token={token}
              currentUser={user}
              onUsersChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'reports' && (
            <ReportsPage
              token={token}
              user={user}
              settings={settings}
              todayISO={todayISO}
              selectedDate={selectedDate}
              dateFrom={reportDateRange.from}
              dateTo={reportDateRange.to}
              onDateRangeChange={(from, to) => setReportDateRange({ from, to })}
              onOpenSalesForDate={openSalesForDate}
              onOpenLowStockInventory={() => {
                setInventoryInitialLowStock(true);
                setActiveModule('inventory');
              }}
              onNavigate={(mod) => {
                if (userHasModuleAccess(user, mod)) {
                  if (mod === 'inventory') setInventoryInitialLowStock(false);
                  if (mod === 'barcodes') setBarcodePreselectedProductId(null);
                  setActiveModule(mod);
                }
              }}
            />
          )}

          {effectiveModule === 'barcodes' && (
            <BarcodesPage
              token={token}
              user={user}
              settings={settings}
              preselectedProductId={barcodePreselectedProductId}
              onNavigateToInventory={() => {
                setInventoryInitialLowStock(false);
                setActiveModule('inventory');
              }}
            />
          )}

          {effectiveModule === 'settings' && (
            <SettingsPage
              token={token}
              user={user}
              settings={settings}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                setLoginBrand({
                  shopName: updated.shopName,
                  logoDataUrl: updated.logoDataUrl,
                  themeId: updated.themeId,
                  fontId: updated.fontId,
                });
                applyThemeToDocument(updated.themeId);
                applyFontToDocument(updated.fontId);
              }}
            />
          )}
        </>
      )}
      </AppShell>
    </PrintQueueProvider>
  );
}
