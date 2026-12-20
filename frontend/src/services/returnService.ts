import type { ReturnBill, ReturnEligibleBillItem } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const returnsApi = {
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
};
