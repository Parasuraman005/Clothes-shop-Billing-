import type { Product, ProductCategory, SupplierInvoice } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const categoriesApi = {
  list: (token: string) =>
    apiRequest<{ categories: ProductCategory[] }>('/api/categories', { token }),
  create: (token: string, body: { name: string; description: string }) =>
    apiRequest<{ category: ProductCategory }>('/api/categories', { method: 'POST', token, body }),
  update: (token: string, id: number, body: { name: string; description: string }) =>
    apiRequest<{ category: ProductCategory }>(`/api/categories/${id}`, {
      method: 'PUT',
      token,
      body,
    }),
  remove: (token: string, id: number) =>
    apiRequest<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE', token }),
};

export const productsApi = {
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
};

export const invoicesApi = {
  list: (token: string) =>
    apiRequest<{ invoices: SupplierInvoice[] }>('/api/invoices', { token }),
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
  ) =>
    apiRequest<{ invoice: SupplierInvoice }>(`/api/invoices/${id}`, {
      method: 'PUT',
      token,
      body,
    }),
  pay: (token: string, id: number, amount: number) =>
    apiRequest<{ invoice: SupplierInvoice }>(`/api/invoices/${id}/pay`, {
      method: 'POST',
      token,
      body: { amount },
    }),
  remove: (token: string, id: number) =>
    apiRequest<{ ok: boolean }>(`/api/invoices/${id}`, { method: 'DELETE', token }),
};
