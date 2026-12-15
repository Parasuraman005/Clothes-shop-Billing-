import type {
  AuthUser,
  Bill,
  Customer,
  DashboardSummary,
  PaymentMode,
  Product,
  ProductCategory,
  ReportsData,
  SalesRepOption,
  SalesRepresentative,
  StoreSettings,
  SupplierInvoice,
} from '../types.ts';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const res = await fetch(targetUrl, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const apiService = {
  auth: {
    status: () =>
      apiRequest<{ needsAdminSetup: boolean; shopName: string; logoDataUrl: string; themeId: string }>(
        '/api/auth/status'
      ),
    login: (body: { username: string; password: string }) =>
      apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', { method: 'POST', body }),
    setupAdmin: (body: {
      fullName: string;
      username: string;
      password: string;
      seedSampleCatalog: boolean;
    }) => apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup-admin', { method: 'POST', body }),
  },
  dashboard: {
    get: (token: string) =>
      apiRequest<{ summary: DashboardSummary; settings: StoreSettings }>('/api/dashboard', { token }),
  },
  settings: {
    update: (token: string, body: StoreSettings) =>
      apiRequest<{ settings: StoreSettings }>('/api/settings', { method: 'PUT', token, body }),
  },
  customers: {
    search: (token: string, query: string) =>
      apiRequest<{ customers: Customer[] }>(
        `/api/customers?search=${encodeURIComponent(query)}`,
        { token }
      ),
  },
  categories: {
    list: (token: string) => apiRequest<{ categories: ProductCategory[] }>('/api/categories', { token }),
    create: (token: string, body: { name: string; description: string }) =>
      apiRequest<{ category: ProductCategory }>('/api/categories', { method: 'POST', token, body }),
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
    create: (token: string, body: Record<string, unknown>) =>
      apiRequest<{ bill: Bill }>('/api/bills', { method: 'POST', token, body }),
    update: (
      token: string,
      id: number,
      body: { customerName: string; customerPhone: string; customerAddress: string; paymentMode: PaymentMode }
    ) => apiRequest<{ bill: Bill }>(`/api/bills/${id}`, { method: 'PUT', token, body }),
    remove: (token: string, id: number) =>
      apiRequest<{ ok: boolean }>(`/api/bills/${id}`, { method: 'DELETE', token }),
  },
  invoices: {
    list: (token: string) => apiRequest<{ invoices: SupplierInvoice[] }>('/api/invoices', { token }),
    create: (token: string, body: Record<string, unknown>) =>
      apiRequest<{ invoice: SupplierInvoice }>('/api/invoices', { method: 'POST', token, body }),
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
  },
};
