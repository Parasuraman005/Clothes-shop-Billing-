import type {
  AuthUser,
  Bill,
  Customer,
  DailyAccountRecord,
  DashboardSummary,
  HardwarePrinterDevice,
  PaymentMode,
  PrinterHardwareStatus,
  Product,
  ProductCategory,
  ReportsData,
  ReturnBill,
  ReturnEligibleBillItem,
  SalesRepOption,
  SalesRepresentative,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TEMP_KEY_ROTATION_WINDOW_MS = 90_000;

// Short-lived temporary API key held strictly in JS memory (never localStorage/sessionStorage)
let activeTempApiKey: string | null = null;
let activeTempApiKeyExpiresAt = 0;
let rotationPromise: Promise<void> | null = null;

function setTempApiKey(key: string | null, expiresAt?: string): void {
  activeTempApiKey = key && key.trim() ? key.trim() : null;
  const parsedExpiry = expiresAt ? Date.parse(expiresAt) : NaN;
  activeTempApiKeyExpiresAt = Number.isFinite(parsedExpiry) ? parsedExpiry : 0;
}

function clearTempApiKey(): void {
  activeTempApiKey = null;
  activeTempApiKeyExpiresAt = 0;
  rotationPromise = null;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function ensureFreshTempApiKey(token: string): Promise<void> {
  if (!activeTempApiKey || activeTempApiKeyExpiresAt <= 0) {
    return;
  }
  if (Date.now() < activeTempApiKeyExpiresAt - TEMP_KEY_ROTATION_WINDOW_MS) {
    return;
  }
  if (rotationPromise) {
    await rotationPromise;
    return;
  }

  rotationPromise = (async () => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (activeTempApiKey && Date.now() < activeTempApiKeyExpiresAt) {
        headers['X-API-Key'] = activeTempApiKey;
      }
      const targetUrl = `${API_BASE_URL}/api/auth/temp-key`;
      let res = await fetch(targetUrl, { method: 'POST', headers });
      if (res.status === 401 && headers['X-API-Key']) {
        delete headers['X-API-Key'];
        res = await fetch(targetUrl, { method: 'POST', headers });
      }
      if (!res.ok) {
        clearTempApiKey();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        tempApiKey?: string;
        expiresAt?: string;
      };
      if (typeof data.tempApiKey === 'string' && data.tempApiKey) {
        setTempApiKey(data.tempApiKey, data.expiresAt);
      }
    } catch {
      // Keep current session resilient on transient network errors
    } finally {
      rotationPromise = null;
    }
  })();

  await rotationPromise;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    idempotencyKey?: string;
    explicitTempApiKey?: string | null;
    skipAutoRotate?: boolean;
  } = {}
): Promise<T> {
  if (
    options.token &&
    !options.skipAutoRotate &&
    path !== '/api/auth/temp-key' &&
    path !== '/api/auth/logout'
  ) {
    await ensureFreshTempApiKey(options.token);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const keyToSend =
    options.explicitTempApiKey !== undefined ? options.explicitTempApiKey : activeTempApiKey;
  if (keyToSend) {
    headers['X-API-Key'] = keyToSend;
  }
  if (options.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const res = await fetch(targetUrl, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      clearTempApiKey();
    }
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export function generateIdempotencyKey(prefix = 'req'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const apiService = {
  auth: {
    status: () =>
      apiRequest<{ needsAdminSetup: boolean; shopName: string; logoDataUrl: string; themeId: string; fontId?: string }>(
        '/api/auth/status'
      ),
    login: async (body: { username: string; password: string }) => {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        tempApiKey?: string;
        tempApiKeyExpiresAt?: string;
      }>('/api/auth/login', { method: 'POST', body });
      if (data.tempApiKey) {
        setTempApiKey(data.tempApiKey, data.tempApiKeyExpiresAt);
      }
      return data;
    },
    setupAdmin: async (body: {
      fullName: string;
      username: string;
      password: string;
      seedSampleCatalog: boolean;
    }) => {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        tempApiKey?: string;
        tempApiKeyExpiresAt?: string;
      }>('/api/auth/setup-admin', { method: 'POST', body });
      if (data.tempApiKey) {
        setTempApiKey(data.tempApiKey, data.tempApiKeyExpiresAt);
      }
      return data;
    },
    logout: async (token: string) => {
      const keySnapshot = activeTempApiKey;
      clearTempApiKey();
      return apiRequest<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
        token,
        explicitTempApiKey: keySnapshot,
        skipAutoRotate: true,
      });
    },
  },
  dashboard: {
    get: (token: string) =>
      apiRequest<{ summary: DashboardSummary; settings: StoreSettings }>('/api/dashboard', { token }),
  },
  settings: {
    update: (token: string, body: StoreSettings) =>
      apiRequest<{ settings: StoreSettings }>('/api/settings', { method: 'PUT', token, body }),
  },
  printers: {
    discover: (token: string) =>
      apiRequest<{
        devices: HardwarePrinterDevice[];
        platform: string;
        spoolerAvailable: boolean;
      }>('/api/printers/discover', { token }),
    test: (
      token: string,
      body: {
        deviceId?: string;
        transport?: HardwarePrinterDevice['transport'];
        host?: string;
        port?: number;
        queueName?: string;
        addressOrPort?: string;
      }
    ) =>
      apiRequest<{
        ok: boolean;
        status: PrinterHardwareStatus;
        latencyMs: number;
        message: string;
      }>('/api/printers/test', { method: 'POST', token, body }),
    print: (
      token: string,
      body: {
        kind: string;
        title: string;
        transport: HardwarePrinterDevice['transport'] | 'auto';
        host?: string;
        port?: number;
        queueName?: string;
        addressOrPort?: string;
        rawBase64: string;
      },
      idempotencyKey?: string
    ) =>
      apiRequest<{
        ok: boolean;
        transportUsed: string;
        bytesSent: number;
        latencyMs: number;
        message: string;
        deduplicated?: boolean;
      }>('/api/printers/print', {
        method: 'POST',
        token,
        body,
        idempotencyKey,
      }),
  },
  customers: {
    search: (token: string, query: string) =>
      apiRequest<{ customers: Customer[] }>(
        `/api/customers?search=${encodeURIComponent(query)}`,
        { token }
      ),
    create: (token: string, body: { name: string; phone?: string; address?: string }) =>
      apiRequest<{ customer: Customer }>('/api/customers', { method: 'POST', token, body }),
    update: (token: string, id: number, body: { name: string; phone?: string; address?: string }) =>
      apiRequest<{ customer: Customer }>(`/api/customers/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/customers/${id}`, { method: 'DELETE', token }),
  },
  categories: {
    list: (token: string) => apiRequest<{ categories: ProductCategory[] }>('/api/categories', { token }),
    create: (token: string, body: { name: string; description: string }) =>
      apiRequest<{ category: ProductCategory }>('/api/categories', { method: 'POST', token, body }),
    update: (token: string, id: number, body: { name: string; description: string }) =>
      apiRequest<{ category: ProductCategory }>(`/api/categories/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE', token }),
  },
  products: {
    nextCode: (token: string) =>
      apiRequest<{ nextProductCode: string }>('/api/products/next-code', { token }),
    list: (token: string, search?: string) => {
      const q = search ? `?search=${encodeURIComponent(search)}` : '';
      return apiRequest<{ products: Product[] }>(`/api/products${q}`, { token });
    },
    create: (token: string, body: Record<string, unknown>) =>
      apiRequest<{ product: Product }>('/api/products', { method: 'POST', token, body }),
    update: (token: string, id: number, body: Record<string, unknown>) =>
      apiRequest<{ product: Product }>(`/api/products/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE', token }),
  },
  salesReps: {
    listAuthorized: (token: string) =>
      apiRequest<{ salesReps: SalesRepOption[] }>('/api/sales-reps', { token }),
    listManaged: (token: string) =>
      apiRequest<{ salesReps: SalesRepresentative[] }>('/api/sales-reps/manage', { token }),
    create: (token: string, body: Record<string, unknown>) =>
      apiRequest<{ salesRep: SalesRepresentative }>('/api/sales-reps', { method: 'POST', token, body }),
    update: (token: string, id: number, body: Record<string, unknown>) =>
      apiRequest<{ salesRep: SalesRepresentative }>(`/api/sales-reps/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/sales-reps/${id}`, { method: 'DELETE', token }),
  },
  bills: {
    list: (token: string, params?: { date?: string; search?: string }) => {
      const sp = new URLSearchParams();
      if (params?.date) sp.set('date', params.date);
      if (params?.search) sp.set('search', params.search);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return apiRequest<{ bills: Bill[] }>(`/api/bills${q}`, { token });
    },
    get: (token: string, id: number) =>
      apiRequest<{ bill: Bill }>(`/api/bills/${id}`, { token }),
    create: (token: string, body: Record<string, unknown>, idempotencyKey?: string) =>
      apiRequest<{ bill: Bill }>('/api/bills', {
        method: 'POST',
        token,
        body,
        idempotencyKey,
      }),
    update: (
      token: string,
      id: number,
      body: { customerName: string; customerPhone: string; customerAddress: string; paymentMode: PaymentMode }
    ) => apiRequest<{ bill: Bill }>(`/api/bills/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/bills/${id}`, { method: 'DELETE', token }),
  },
  returns: {
    searchEligible: (token: string, search: string) =>
      apiRequest<{ items: ReturnEligibleBillItem[] }>(
        `/api/returns/eligible-items?search=${encodeURIComponent(search)}`,
        { token }
      ),
    list: (token: string, params?: { date?: string; search?: string }) => {
      const sp = new URLSearchParams();
      if (params?.date) sp.set('date', params.date);
      if (params?.search) sp.set('search', params.search);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return apiRequest<{ returns: ReturnBill[] }>(`/api/returns${q}`, { token });
    },
    get: (token: string, id: number) =>
      apiRequest<{ returnBill: ReturnBill }>(`/api/returns/${id}`, { token }),
    create: (token: string, body: Record<string, unknown>, idempotencyKey?: string) =>
      apiRequest<{ returnBill: ReturnBill }>('/api/returns', {
        method: 'POST',
        token,
        body,
        idempotencyKey,
      }),
  },
  invoices: {
    list: (token: string) => apiRequest<{ invoices: SupplierInvoice[] }>('/api/invoices', { token }),
    create: (token: string, body: Record<string, unknown>, idempotencyKey?: string) =>
      apiRequest<{ invoice: SupplierInvoice }>('/api/invoices', {
        method: 'POST',
        token,
        body,
        idempotencyKey,
      }),
    update: (
      token: string,
      id: number,
      body: { supplierName: string; supplierPhone: string; invoiceDate?: string; notes: string }
    ) => apiRequest<{ invoice: SupplierInvoice }>(`/api/invoices/${id}`, { method: 'PUT', token, body }),
    pay: (token: string, id: number, amount: number) =>
      apiRequest<{ invoice: SupplierInvoice }>(`/api/invoices/${id}/pay`, {
        method: 'POST',
        token,
        body: { amount },
      }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/invoices/${id}`, { method: 'DELETE', token }),
  },
  users: {
    list: (token: string) => apiRequest<{ users: AuthUser[] }>('/api/users', { token }),
    create: (token: string, body: Record<string, unknown>) =>
      apiRequest<{ user: AuthUser }>('/api/users', { method: 'POST', token, body }),
    update: (token: string, id: number, body: Record<string, unknown>) =>
      apiRequest<{ user: AuthUser }>(`/api/users/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE', token }),
  },
  reports: {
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
  },
};
