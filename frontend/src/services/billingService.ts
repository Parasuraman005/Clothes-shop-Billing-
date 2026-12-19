import type { Bill, Customer, PaymentMode } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const customersApi = {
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
};

export const billsApi = {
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
    body: {
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      paymentMode: PaymentMode;
    }
  ) => apiRequest<{ bill: Bill }>(`/api/bills/${id}`, { method: 'PUT', token, body }),
  remove: (token: string, id: number) =>
    apiRequest<{ ok: boolean }>(`/api/bills/${id}`, { method: 'DELETE', token }),
};
