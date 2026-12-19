import type { AuthUser } from '../types.ts';
import {
  apiRequest,
  clearTempApiKey,
  getActiveTempApiKeySnapshot,
  setTempApiKey,
} from './httpClient.ts';

export const authApi = {
  status: () =>
    apiRequest<{
      needsAdminSetup: boolean;
      shopName: string;
      logoDataUrl: string;
      themeId: string;
      fontId?: string;
    }>('/api/auth/status'),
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
    const keySnapshot = getActiveTempApiKeySnapshot();
    clearTempApiKey();
    return apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      token,
      explicitTempApiKey: keySnapshot,
      skipAutoRotate: true,
    });
  },
};
