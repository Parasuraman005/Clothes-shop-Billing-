import type { AuthUser, SalesRepOption, SalesRepresentative } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const usersApi = {
  list: (token: string) => apiRequest<{ users: AuthUser[] }>('/api/users', { token }),
  create: (token: string, body: Record<string, unknown>) =>
    apiRequest<{ user: AuthUser }>('/api/users', { method: 'POST', token, body }),
  update: (token: string, id: number, body: Record<string, unknown>) =>
    apiRequest<{ user: AuthUser }>(`/api/users/${id}`, { method: 'PUT', token, body }),
  remove: (token: string, id: number) =>
    apiRequest<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE', token }),
};

export const salesRepsApi = {
  listAuthorized: (token: string) =>
    apiRequest<{ salesReps: SalesRepOption[] }>('/api/sales-reps', { token }),
  listManaged: (token: string) =>
    apiRequest<{ salesReps: SalesRepresentative[] }>('/api/sales-reps/manage', { token }),
  create: (token: string, body: Record<string, unknown>) =>
    apiRequest<{ salesRep: SalesRepresentative }>('/api/sales-reps', {
      method: 'POST',
      token,
      body,
    }),
  update: (token: string, id: number, body: Record<string, unknown>) =>
    apiRequest<{ salesRep: SalesRepresentative }>(`/api/sales-reps/${id}`, {
      method: 'PUT',
      token,
      body,
    }),
  remove: (token: string, id: number) =>
    apiRequest<{ ok: boolean }>(`/api/sales-reps/${id}`, { method: 'DELETE', token }),
};
