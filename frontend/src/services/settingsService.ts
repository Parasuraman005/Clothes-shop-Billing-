import type { HardwarePrinterDevice, PrinterHardwareStatus, StoreSettings } from '../types.ts';
import { apiRequest } from './httpClient.ts';

export const settingsApi = {
  update: (token: string, body: StoreSettings) =>
    apiRequest<{ settings: StoreSettings }>('/api/settings', { method: 'PUT', token, body }),
};

export const printersApi = {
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
};
