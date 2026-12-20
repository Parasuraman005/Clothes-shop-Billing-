export {
  ApiError,
  apiRequest,
  clearTempApiKey,
  generateIdempotencyKey,
  getApiBaseUrl,
  setTempApiKey,
} from './httpClient.ts';

import { authApi } from './authService.ts';
import { billsApi, customersApi } from './billingService.ts';
import { categoriesApi, invoicesApi, productsApi } from './inventoryService.ts';
import { dashboardApi, reportsApi } from './reportService.ts';
import { returnsApi } from './returnService.ts';
import { printersApi, settingsApi } from './settingsService.ts';
import { salesRepsApi, usersApi } from './userService.ts';

export {
  authApi,
  billsApi,
  categoriesApi,
  customersApi,
  dashboardApi,
  invoicesApi,
  printersApi,
  productsApi,
  reportsApi,
  returnsApi,
  salesRepsApi,
  settingsApi,
  usersApi,
};

export const apiService = {
  auth: authApi,
  dashboard: dashboardApi,
  settings: settingsApi,
  printers: printersApi,
  customers: customersApi,
  categories: categoriesApi,
  products: productsApi,
  salesReps: salesRepsApi,
  bills: billsApi,
  returns: returnsApi,
  invoices: invoicesApi,
  users: usersApi,
  reports: reportsApi,
};
