import { execFile } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type {
  HardwarePrinterDevice,
  PrinterCapabilities,
  PrinterConnectionType,
  PrinterHardwareStatus,
  SavedPrinterEntry,
} from '../../shared/types.ts';

const execFileAsync = promisify(execFile);
const EXEC_TIMEOUT_MS = 3500;
const SOCKET_TIMEOUT_MS = 2200;

// Short-lived server-side idempotency guard against duplicate physical prints
const recentPrintDispatches = new Map<string, { at: number; result: PrintDispatchResult }>();
const PRINT_DEDUPE_TTL_MS = 120_000;

interface PrintDispatchResult {
  ok: boolean;
  transportUsed: string;
  bytesSent: number;
  latencyMs: number;
  message: string;
  deduplicated?: boolean;
}

function defaultCapabilitiesFor(
  name: string,
  conn: PrinterConnectionType,
  details = ''
): PrinterCapabilities {
  const lower = `${name} ${details}`.toLowerCase();
  const isLabel =
    lower.includes('label') ||
    lower.includes('zebra') ||
    lower.includes('tsc') ||
    lower.includes('godex') ||
    lower.includes('rongta') ||
    lower.includes('lp46');
  const isThermal =
    lower.includes('epson') ||
    lower.includes('tm-') ||
    lower.includes('star') ||
    lower.includes('xprinter') ||
    lower.includes('pos') ||
    lower.includes('thermal') ||
    lower.includes('80mm') ||
    lower.includes('58mm') ||
    conn === 'Network / Wireless';

  return {
    escPos: isThermal || !isLabel,
    tspl: isLabel || lower.includes('tsc') || lower.includes('xprinter'),
    zpl: lower.includes('zebra') || lower.includes('zpl'),
    autoCut: isThermal && !lower.includes('58mm'),
    barcodeNative: true,
    paperWidths: isLabel ? ['Label', 'A4'] : ['80mm', '58mm'],
  };
}

function inferConnectionFromUri(uriOrPort: string): PrinterConnectionType {
  const lower = uriOrPort.toLowerCase();
  if (lower.includes('bluetooth') || lower.includes('bth') || lower.includes('rfcomm')) {
    return 'Bluetooth';
  }
  if (
    lower.startsWith('socket://') ||
    lower.startsWith('ipp://') ||
    lower.startsWith('ipps://') ||
    lower.startsWith('lpd://') ||
    lower.startsWith('dnssd://') ||
    lower.includes('wsd') ||
    /\d{1,3}(?:\.\d{1,3}){3}/.test(lower)
  ) {
    return 'Network / Wireless';
  }
  if (lower.startsWith('usb://') || lower.includes('usb') || lower.startsWith('/dev/usb')) {
    return 'USB / Wired';
  }
  return 'System Print Dialog';
}

function validatePrinterHost(rawHost: string): string {
  const host = rawHost.trim();
  if (!host || host.length > 253 || /[\s\\/;`$&|<>]/.test(host)) {
    throw new Error('Invalid printer host or IP address.');
  }
  // Block cloud instance metadata endpoints (link-local 169.254.0.0/16)
  if (host.startsWith('169.254.') || host.toLowerCase() === 'metadata.google.internal') {
    throw new Error('Link-local cloud metadata addresses are not permitted for printer connections.');
  }
  if (net.isIP(host)) {
    return host;
  }
  if (!/^[a-zA-Z0-9.-]+$/.test(host)) {
    throw new Error('Printer hostname contains unsupported characters.');
  }
  return host;
}

export function parseHostAndPort(addressOrPort: string, fallbackPort = 9100): { host: string; port: number } {
  const raw = addressOrPort.trim().replace(/^socket:\/\//i, '');
  const match = /^(?:\[([^\]]+)\]|([^:\s]+))(?::(\d{1,5}))?$/.exec(raw);
  if (!match) {
    throw new Error('Enter a valid IP address or host:port (e.g. 192.168.1.80:9100).');
  }
  const host = validatePrinterHost(match[1] || match[2] || '');
  const port = match[3] ? Number(match[3]) : fallbackPort;
  const isAllowedPort = port === 515 || port === 631 || (port >= 1024 && port <= 65535);
  if (!Number.isInteger(port) || !isAllowedPort) {
    throw new Error('Printer TCP port must be 515 (LPD), 631 (IPP), or an unprivileged port (1024-65535).');
  }
  return { host, port };
}

export async function probeTcpPrinter(
  rawHost: string,
  port = 9100,
  timeoutMs = SOCKET_TIMEOUT_MS
): Promise<{ status: PrinterHardwareStatus; latencyMs: number; message: string }> {
  const host = validatePrinterHost(rawHost);
  const isAllowedPort = port === 515 || port === 631 || (port >= 1024 && port <= 65535);
  if (!Number.isInteger(port) || !isAllowedPort) {
    throw new Error('Invalid TCP printer port.');
  }

  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (status: PrinterHardwareStatus, message: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ status, latencyMs: Date.now() - start, message });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish('Connected', `TCP ${host}:${port} reachable`));
    socket.once('timeout', () => finish('Offline', `Timed out connecting to ${host}:${port}`));
    socket.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ECONNREFUSED' || err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
        finish('Offline', `${host}:${port} unreachable (${err.code})`);
      } else {
        finish('Error', err.message || 'Socket communication error');
      }
    });

    socket.connect(port, host);
  });
}

async function discoverCupsPrinters(): Promise<HardwarePrinterDevice[]> {
  const devices: HardwarePrinterDevice[] = [];
  const now = new Date().toISOString();

  let statusOut = '';
  try {
    const res = await execFileAsync('lpstat', ['-p'], { timeout: EXEC_TIMEOUT_MS });
    statusOut = res.stdout || '';
  } catch {
    return devices; // CUPS not installed or no queues configured
  }

  let deviceUriOut = '';
  try {
    const res = await execFileAsync('lpstat', ['-v'], { timeout: EXEC_TIMEOUT_MS });
    deviceUriOut = res.stdout || '';
  } catch {
    deviceUriOut = '';
  }

  let defaultQueue = '';
  try {
    const res = await execFileAsync('lpstat', ['-d'], { timeout: EXEC_TIMEOUT_MS });
    const m = /system default destination:\s*(\S+)/i.exec(res.stdout || '');
    if (m) defaultQueue = m[1];
  } catch {
    defaultQueue = '';
  }

  const uriMap = new Map<string, string>();
  for (const line of deviceUriOut.split('\n')) {
    const m = /^device for ([^:]+):\s*(.+)$/i.exec(line.trim());
    if (m) {
      uriMap.set(m[1].trim(), m[2].trim());
    }
  }

  for (const line of statusOut.split('\n')) {
    const m = /^printer\s+(\S+)\s+(.+)$/i.exec(line.trim());
    if (!m) continue;
    const queueName = m[1].trim();
    const stateDesc = m[2].trim().toLowerCase();
    const uri = uriMap.get(queueName) || '';
    const conn = inferConnectionFromUri(uri);

    let status: PrinterHardwareStatus = 'Connected';
    if (stateDesc.includes('now printing')) {
      status = 'Printing';
    } else if (stateDesc.includes('disabled') || stateDesc.includes('paused')) {
      status = 'Offline';
    } else if (stateDesc.includes('error') || stateDesc.includes('rejecting')) {
      status = 'Error';
    }

    let host: string | undefined;
    let port: number | undefined;
    if (uri.startsWith('socket://')) {
      try {
        const parsed = parseHostAndPort(uri, 9100);
        host = parsed.host;
        port = parsed.port;
      } catch {
        // Ignore unparseable URI
      }
    }

    devices.push({
      id: `cups-${queueName}`,
      name: queueName.replace(/_/g, ' '),
      model: queueName,
      connectionType: conn,
      transport: 'cups',
      status,
      details: uri || 'CUPS Print Queue',
      addressOrPort: uri || queueName,
      host,
      port,
      queueName,
      isSystemDefault: queueName === defaultQueue,
      lastCheckedAt: now,
      capabilities: defaultCapabilitiesFor(queueName, conn, uri),
    });
  }

  return devices;
}

async function discoverWindowsPrinters(): Promise<HardwarePrinterDevice[]> {
  if (process.platform !== 'win32') return [];
  const devices: HardwarePrinterDevice[] = [];
  const now = new Date().toISOString();

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus | ConvertTo-Json -Compress',
      ],
      { timeout: EXEC_TIMEOUT_MS }
    );
    const trimmed = (stdout || '').trim();
    if (!trimmed) return devices;
    const parsed = JSON.parse(trimmed);
    const rows = Array.isArray(parsed) ? parsed : [parsed];

    for (const row of rows) {
      if (!row || typeof row.Name !== 'string') continue;
      const name = row.Name.trim();
      const portName = String(row.PortName || '').trim();
      const driver = String(row.DriverName || '').trim();
      const statusRaw = String(row.PrinterStatus ?? '').toLowerCase();
      const conn = inferConnectionFromUri(portName);

      let status: PrinterHardwareStatus = 'Connected';
      if (statusRaw.includes('offline') || statusRaw === '7') status = 'Offline';
      else if (statusRaw.includes('printing') || statusRaw === '4') status = 'Printing';
      else if (statusRaw.includes('busy') || statusRaw === '3') status = 'Busy';
      else if (statusRaw.includes('error') || statusRaw.includes('paper') || statusRaw === '2') status = 'Error';

      let host: string | undefined;
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(portName)) {
        host = portName;
      }

      devices.push({
        id: `win-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        name,
        model: driver || 'Windows Spooler Printer',
        connectionType: conn,
        transport: 'windows_spooler',
        status,
        details: portName ? `${driver || 'Spooler'} (${portName})` : driver || 'Windows Print Queue',
        addressOrPort: portName,
        host,
        port: host ? 9100 : undefined,
        queueName: name,
        lastCheckedAt: now,
        capabilities: defaultCapabilitiesFor(name, conn, driver),
      });
    }
  } catch {
    // PowerShell / spooler inaccessible
  }

  return devices;
}

function discoverDirectUsbNodes(): HardwarePrinterDevice[] {
  if (process.platform !== 'linux') return [];
  const devices: HardwarePrinterDevice[] = [];
  const now = new Date().toISOString();

  for (let i = 0; i < 4; i++) {
    const devPath = `/dev/usb/lp${i}`;
    try {
      if (fs.existsSync(devPath)) {
        devices.push({
          id: `usbdev-lp${i}`,
          name: `USB POS Printer (${devPath})`,
          model: 'Direct USB Line Printer',
          connectionType: 'USB / Wired',
          transport: 'usb_dev',
          status: 'Connected',
          details: `Local offline USB device ${devPath}`,
          addressOrPort: devPath,
          lastCheckedAt: now,
          capabilities: defaultCapabilitiesFor('USB Thermal POS', 'USB / Wired'),
        });
      }
    } catch {
      // Skip inaccessible device node
    }
  }

  return devices;
}

export async function discoverHardwarePrinters(
  savedPrinters: SavedPrinterEntry[] = []
): Promise<{
  devices: HardwarePrinterDevice[];
  platform: NodeJS.Platform;
  spoolerAvailable: boolean;
}> {
  const now = new Date().toISOString();
  const [cupsDevices, winDevices] = await Promise.all([
    discoverCupsPrinters(),
    discoverWindowsPrinters(),
  ]);
  const usbDevices = discoverDirectUsbNodes();
  const osDevices = [...cupsDevices, ...winDevices, ...usbDevices];

  const merged: HardwarePrinterDevice[] = [...osDevices];
  const seenIds = new Set(merged.map((d) => d.id));

  // Probe saved network/USB printers in parallel for live online/offline status
  const savedChecks = await Promise.all(
    savedPrinters.map(async (saved): Promise<HardwarePrinterDevice | null> => {
      if (saved.id === 'sys-default-billing' || saved.id === 'sys-default-label') {
        return null;
      }
      if (seenIds.has(saved.id)) {
        return null;
      }

      if (saved.connectionType === 'Network / Wireless' && (saved.host || saved.addressOrPort)) {
        try {
          const { host, port } = parseHostAndPort(
            saved.host ? `${saved.host}:${saved.port || 9100}` : saved.addressOrPort || '',
            saved.port || 9100
          );
          const probe = await probeTcpPrinter(host, port);
          return {
            id: saved.id,
            name: saved.name,
            model: saved.model || 'Network Thermal / Label Printer',
            connectionType: 'Network / Wireless',
            transport: 'tcp_9100',
            status: probe.status,
            details: `${host}:${port} · ${probe.message}`,
            addressOrPort: `${host}:${port}`,
            host,
            port,
            latencyMs: probe.latencyMs,
            lastCheckedAt: now,
            capabilities: defaultCapabilitiesFor(saved.name, 'Network / Wireless'),
          };
        } catch (err) {
          return {
            id: saved.id,
            name: saved.name,
            model: saved.model || 'Network Printer',
            connectionType: 'Network / Wireless',
            transport: 'tcp_9100',
            status: 'Error',
            details: err instanceof Error ? err.message : 'Invalid network address',
            addressOrPort: saved.addressOrPort,
            lastCheckedAt: now,
            capabilities: defaultCapabilitiesFor(saved.name, 'Network / Wireless'),
          };
        }
      }

      return {
        id: saved.id,
        name: saved.name,
        model: saved.model || 'Saved Hardware Printer',
        connectionType: saved.connectionType,
        transport: saved.queueName
          ? process.platform === 'win32'
            ? 'windows_spooler'
            : 'cups'
          : saved.id.startsWith('webusb-')
            ? 'webusb'
            : saved.id.startsWith('webserial-')
              ? 'webserial'
              : saved.id.startsWith('webbt-')
                ? 'webbluetooth'
                : 'browser_dialog',
        status: saved.id.startsWith('web') ? 'Disconnected' : 'Ready',
        details: saved.addressOrPort || saved.connectionType,
        addressOrPort: saved.addressOrPort,
        queueName: saved.queueName,
        lastCheckedAt: now,
        capabilities: defaultCapabilitiesFor(saved.name, saved.connectionType),
      };
    })
  );

  for (const item of savedChecks) {
    if (item && !seenIds.has(item.id)) {
      seenIds.add(item.id);
      merged.push(item);
    }
  }

  return {
    devices: merged,
    platform: process.platform,
    spoolerAvailable: osDevices.length > 0,
  };
}

async function sendTcpRawBuffer(host: string, port: number, payload: Buffer): Promise<number> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    socket.setTimeout(5000);
    socket.once('timeout', () => fail(new Error(`Printer connection timed out (${host}:${port}).`)));
    socket.once('error', (err) => fail(new Error(err.message || `Failed to reach printer ${host}:${port}.`)));
    socket.once('connect', () => {
      socket.write(payload, (writeErr) => {
        if (writeErr) {
          fail(new Error(writeErr.message || 'Failed writing print job to network printer.'));
          return;
        }
        socket.end(() => {
          if (!settled) {
            settled = true;
            resolve(Date.now() - start);
          }
        });
      });
    });

    socket.connect(port, host);
  });
}

async function sendToCupsQueue(queueName: string, payload: Buffer): Promise<void> {
  const discovered = await discoverCupsPrinters();
  const matched = discovered.find((d) => d.queueName === queueName);
  if (!matched) {
    throw new Error(`OS print queue "${queueName}" is not currently available.`);
  }
  if (matched.status === 'Offline' || matched.status === 'Error') {
    throw new Error(`Printer "${matched.name}" is currently ${matched.status.toLowerCase()}.`);
  }

  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      'lp',
      ['-d', matched.queueName!, '-o', 'raw', '-'],
      { timeout: 8000 },
      (err) => {
        if (err) reject(new Error(err.message || 'CUPS spooler failed to print job.'));
        else resolve();
      }
    );
    child.stdin?.write(payload);
    child.stdin?.end();
  });
}

async function sendToWindowsQueue(queueName: string, payload: Buffer): Promise<void> {
  const discovered = await discoverWindowsPrinters();
  const matched = discovered.find((d) => d.queueName === queueName);
  if (!matched) {
    throw new Error(`Windows printer "${queueName}" was not found.`);
  }
  const tmpFile = path.join(os.tmpdir(), `threadline-print-${Date.now()}.bin`);
  fs.writeFileSync(tmpFile, payload);
  try {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Content -LiteralPath $env:TL_TMP -Raw | Out-Printer -Name $env:TL_PRINTER',
      ],
      {
        timeout: 8000,
        env: {
          ...process.env,
          TL_TMP: tmpFile,
          TL_PRINTER: matched.queueName!,
        },
      }
    );
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // Ignore temp cleanup warning
    }
  }
}

export async function dispatchHardwarePrintJob(input: {
  idempotencyKey?: string;
  transport: HardwarePrinterDevice['transport'] | 'auto';
  host?: string;
  port?: number;
  queueName?: string;
  addressOrPort?: string;
  rawBase64: string;
}): Promise<PrintDispatchResult> {
  const now = Date.now();
  for (const [k, v] of recentPrintDispatches.entries()) {
    if (now - v.at > PRINT_DEDUPE_TTL_MS) {
      recentPrintDispatches.delete(k);
    }
  }

  if (input.idempotencyKey) {
    const existing = recentPrintDispatches.get(input.idempotencyKey);
    if (existing) {
      return { ...existing.result, deduplicated: true };
    }
  }

  if (typeof input.rawBase64 !== 'string' || !input.rawBase64.trim()) {
    throw new Error('Print payload buffer is empty.');
  }
  const payload = Buffer.from(input.rawBase64, 'base64');
  if (payload.length === 0 || payload.length > 512 * 1024) {
    throw new Error('Print payload size must be between 1 byte and 512 KB.');
  }

  const start = Date.now();
  let transportUsed = input.transport;
  let message = 'Dispatched to hardware printer.';

  if (input.transport === 'tcp_9100' || (input.transport === 'auto' && (input.host || input.addressOrPort))) {
    const parsed = parseHostAndPort(
      input.host ? `${input.host}:${input.port || 9100}` : input.addressOrPort || '',
      input.port || 9100
    );
    const latency = await sendTcpRawBuffer(parsed.host, parsed.port, payload);
    transportUsed = 'tcp_9100';
    message = `Sent ${payload.length} bytes over LAN TCP (${parsed.host}:${parsed.port}) in ${latency}ms.`;
  } else if (input.transport === 'cups' || (input.transport === 'auto' && process.platform !== 'win32' && input.queueName)) {
    if (!input.queueName) throw new Error('CUPS queue name is required.');
    await sendToCupsQueue(input.queueName, payload);
    transportUsed = 'cups';
    message = `Sent ${payload.length} bytes to CUPS queue "${input.queueName}".`;
  } else if (input.transport === 'windows_spooler' || (input.transport === 'auto' && process.platform === 'win32' && input.queueName)) {
    if (!input.queueName) throw new Error('Windows printer queue name is required.');
    await sendToWindowsQueue(input.queueName, payload);
    transportUsed = 'windows_spooler';
    message = `Sent ${payload.length} bytes to Windows printer "${input.queueName}".`;
  } else if (input.transport === 'usb_dev') {
    const devPath = path.resolve(input.addressOrPort || '');
    if (!devPath.startsWith('/dev/usb/lp')) {
      throw new Error('Only /dev/usb/lp* printer device nodes are permitted.');
    }
    fs.writeFileSync(devPath, payload);
    transportUsed = 'usb_dev';
    message = `Sent ${payload.length} bytes directly to ${devPath}.`;
  } else {
    throw new Error(
      'Selected printer is not directly addressable from the backend server. Use WebUSB/WebSerial or System Print Dialog.'
    );
  }

  const result: PrintDispatchResult = {
    ok: true,
    transportUsed,
    bytesSent: payload.length,
    latencyMs: Date.now() - start,
    message,
  };

  if (input.idempotencyKey) {
    recentPrintDispatches.set(input.idempotencyKey, { at: now, result });
  }
  return result;
}
