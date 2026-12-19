import type { DailyAccountRecord, DashboardSummary, ReportsData, StoreSettings } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const dashboardApi = {
  get: (token: string) =>
    apiRequest<{ summary: DashboardSummary; settings: StoreSettings }>('/api/dashboard', { token }),
};

export const reportsApi = {
  get: (token: string, dateFrom: string, dateTo: string) => {
    const sp = new URLSearchParams({ dateFrom, dateTo });
    return apiRequest<{ report: ReportsData }>(`/api/reports?${sp.toString()}`, { token });
  },
  listDailyAccounts: (token: string, dateFrom?: string, dateTo?: string) => {
    const sp = new URLSearchParams();
    if (dateFrom) sp.set('dateFrom', dateFrom);
    if (dateTo) sp.set('dateTo', dateTo);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return apiRequest<{ accounts: DailyAccountRecord[] }>(`/api/reports/daily-accounts${q}`, {
      token,
    });
  },
  saveDailyAccount: (
    token: string,
    date: string,
    body: { openingBalance: number; expenses: number; denoms: Record<number, string> }
  ) =>
    apiRequest<{ account: DailyAccountRecord }>(
      `/api/reports/daily-accounts/${encodeURIComponent(date)}`,
      { method: 'PUT', token, body }
    ),
};
