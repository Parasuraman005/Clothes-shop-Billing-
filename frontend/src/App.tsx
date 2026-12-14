/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { apiService } from './lib/api.ts';
import type { AuthUser, DashboardSummary, ModuleKey, StoreSettings } from './types.ts';
import { AppShell } from './components/AppShell.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { BillingPage } from './pages/BillingPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { InvoicesPage } from './pages/InvoicesPage.tsx';
import { SalesHistoryPage } from './pages/SalesHistoryPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { BarcodesPage } from './pages/BarcodesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const DEFAULT_SETTINGS: StoreSettings = {
  shopName: 'ThreadLine Apparel Studio',
  shopAddress: '42 Cathedral Commercial Arcade, Anna Salai, Chennai - 600002',
  phone: '',
  gstin: '',
  currencySymbol: '₹',
  taxRate: 5,
  printerWidth: '80mm',
  receiptFooter: 'Thank you for shopping with us!',
  lowStockThreshold: 5,
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [loginShopName, setLoginShopName] = useState('ThreadLine Apparel Studio');

  // Session held strictly in React state memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    async function checkAuthStatus() {
      try {
        const status = await apiService.auth.status();
        setNeedsAdminSetup(status.needsAdminSetup);
        if (status.shopName) {
          setLoginShopName(status.shopName);
        }
      } catch {
        // Keep defaults if offline
      } finally {
        setBooting(false);
      }
    }
    checkAuthStatus();
  }, []);

  const refreshDashboardAndSettings = useCallback(async (authToken: string) => {
    try {
      const data = await apiService.dashboard.get(authToken);
      setDashboardSummary(data.summary);
      setSettings(data.settings);
      setLoginShopName(data.settings.shopName);
    } catch {
      // Ignore transient errors
    }
  }, []);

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

  function handleAuthenticated(nextToken: string, nextUser: AuthUser) {
    setToken(nextToken);
    setUser(nextUser);
    setNeedsAdminSetup(false);
    const firstAllowed =
      MODULE_ORDER.find((m) => nextUser.role === 'admin' || nextUser.permissions[m]) ?? 'dashboard';
    setActiveModule(firstAllowed);
    refreshDashboardAndSettings(nextToken);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setDashboardSummary(null);
    setActiveModule('dashboard');
  }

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
        shopName={loginShopName}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  function hasModuleAccess(mod: ModuleKey): boolean {
    if (!user) return false;
    return user.role === 'admin' || Boolean(user.permissions[mod]);
  }

  const fallbackModule: ModuleKey =
    MODULE_ORDER.find((m) => hasModuleAccess(m)) ?? 'dashboard';
  const effectiveModule: ModuleKey = hasModuleAccess(activeModule) ? activeModule : fallbackModule;
  const anyPageAllowed = MODULE_ORDER.some((m) => hasModuleAccess(m));

  return (
    <AppShell
      user={user}
      settings={settings}
      activeModule={effectiveModule}
      onNavigate={(mod) => {
        if (hasModuleAccess(mod)) {
          setActiveModule(mod);
        }
      }}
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
              onNavigate={(mod) => setActiveModule(mod)}
            />
          )}

          {effectiveModule === 'billing' && (
            <BillingPage
              token={token}
              user={user}
              settings={settings}
              onBillCompleted={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'inventory' && (
            <InventoryPage
              token={token}
              user={user}
              settings={settings}
              onInventoryChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'invoices' && (
            <InvoicesPage
              token={token}
              user={user}
              settings={settings}
              onInvoicesChanged={() => refreshDashboardAndSettings(token)}
            />
          )}

          {effectiveModule === 'sales' && (
            <SalesHistoryPage
              token={token}
              user={user}
              settings={settings}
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
            <ReportsPage token={token} user={user} settings={settings} />
          )}

          {effectiveModule === 'barcodes' && (
            <BarcodesPage token={token} user={user} settings={settings} />
          )}

          {effectiveModule === 'settings' && (
            <SettingsPage
              token={token}
              user={user}
              settings={settings}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                setLoginShopName(updated.shopName);
              }}
            />
          )}
        </>
      )}
    </AppShell>
  );
}
