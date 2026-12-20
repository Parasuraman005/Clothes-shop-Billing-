import type { Response } from 'express';
import { getSettings, logAudit } from '../../database/index.ts';
import { CACHE_TTL_MS } from '../config/env.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { getCachedOrCompute } from '../services/cacheService.ts';
import {
  discoverHardwarePrinters,
  dispatchHardwarePrintJob,
  parseHostAndPort,
  probeTcpPrinter,
} from '../services/printerService.ts';

export async function discoverPrinters(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const settings = getCachedOrCompute('settings:current', CACHE_TTL_MS.settings, getSettings);
    const savedPrinters = settings.printerConfig?.savedPrinters ?? [];
    const result = await discoverHardwarePrinters(savedPrinters);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to discover hardware printers.',
    });
  }
}

export async function testPrinterConnection(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body ?? {};
  const transport = typeof b.transport === 'string' ? b.transport : 'tcp_9100';

  try {
    if (transport === 'tcp_9100' || b.host || b.addressOrPort) {
      const target = b.host ? `${b.host}:${b.port || 9100}` : String(b.addressOrPort || '');
      if (target.trim() && !target.startsWith('/dev/') && !target.startsWith('usb://')) {
        const parsed = parseHostAndPort(target, Number(b.port) || 9100);
        const probe = await probeTcpPrinter(parsed.host, parsed.port);
        res.json({
          ok: probe.status === 'Connected',
          status: probe.status,
          latencyMs: probe.latencyMs,
          message: probe.message,
        });
        return;
      }
    }

    const settings = getCachedOrCompute('settings:current', CACHE_TTL_MS.settings, getSettings);
    const discovery = await discoverHardwarePrinters(settings.printerConfig?.savedPrinters ?? []);
    const matched = discovery.devices.find(
      (d) =>
        (typeof b.deviceId === 'string' && d.id === b.deviceId) ||
        (typeof b.queueName === 'string' && d.queueName === b.queueName)
    );
    if (!matched) {
      res.json({
        ok: false,
        status: 'Offline',
        latencyMs: 0,
        message: 'Hardware queue was not detected by the local OS print spooler.',
      });
      return;
    }
    res.json({
      ok: matched.status === 'Connected' || matched.status === 'Ready',
      status: matched.status,
      latencyMs: matched.latencyMs ?? 0,
      message: `${matched.name}: ${matched.details}`,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      status: 'Error',
      error: err instanceof Error ? err.message : 'Printer connectivity test failed.',
    });
  }
}

export async function printRawJob(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body ?? {};
  const user = req.authUser!;
  const kind = typeof b.kind === 'string' ? b.kind : 'receipt';
  const title = typeof b.title === 'string' ? b.title.slice(0, 120) : 'POS Print Job';
  const transport = typeof b.transport === 'string' ? b.transport : 'auto';
  const rawBase64 = typeof b.rawBase64 === 'string' ? b.rawBase64 : '';
  const idempotencyKey =
    typeof req.headers['x-idempotency-key'] === 'string'
      ? req.headers['x-idempotency-key']
      : typeof b.idempotencyKey === 'string'
        ? b.idempotencyKey
        : undefined;

  if (user.role !== 'admin') {
    if (kind === 'receipt' && !user.permissions.billing && !user.permissions.sales) {
      res.status(403).json({ error: 'Billing or Sales History permission is required to print receipts.' });
      return;
    }
    if (kind === 'label' && !user.permissions.barcodes && !user.permissions.inventory) {
      res.status(403).json({ error: 'Barcodes or Inventory permission is required to print labels.' });
      return;
    }
    if ((kind === 'test_billing' || kind === 'test_label') && !user.permissions.settings) {
      res.status(403).json({ error: 'Settings permission is required for printer test prints.' });
      return;
    }
  }

  try {
    const result = await dispatchHardwarePrintJob({
      idempotencyKey,
      transport: transport as 'cups' | 'windows_spooler' | 'tcp_9100' | 'usb_dev' | 'auto',
      host: typeof b.host === 'string' ? b.host : undefined,
      port: typeof b.port === 'number' ? b.port : undefined,
      queueName: typeof b.queueName === 'string' ? b.queueName : undefined,
      addressOrPort: typeof b.addressOrPort === 'string' ? b.addressOrPort : undefined,
      rawBase64,
    });

    logAudit('PRINTER_JOB_SENT', 'printer', kind, user.id, user.username, {
      title,
      transportUsed: result.transportUsed,
      bytesSent: result.bytesSent,
      deduplicated: Boolean(result.deduplicated),
    });

    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hardware print dispatch failed.';
    logAudit('PRINTER_JOB_FAILED', 'printer', kind, user.id, user.username, {
      title,
      error: msg,
    });
    res.status(400).json({ error: msg });
  }
}
