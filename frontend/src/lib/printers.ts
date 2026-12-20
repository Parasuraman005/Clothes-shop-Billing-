import { apiService } from './api.ts';
import type {
  HardwarePrinterDevice,
  PrinterCapabilities,
  PrinterHardwareStatus,
  SavedPrinterEntry,
} from '../types.ts';

interface WebUsbEndpoint {
  direction: 'in' | 'out';
  endpointNumber: number;
}

interface WebUsbInterface {
  interfaceNumber: number;
  alternate: {
    endpoints: WebUsbEndpoint[];
  };
}

interface WebUsbDevice {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration?: {
    interfaces: WebUsbInterface[];
  } | null;
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (num: number) => Promise<void>;
  claimInterface: (num: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
}

interface WebSerialPort {
  readable?: unknown;
  writable?: {
    getWriter: () => {
      write: (chunk: Uint8Array) => Promise<void>;
      releaseLock: () => void;
    };
  } | null;
  getInfo: () => { usbVendorId?: number; usbProductId?: number };
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
}

interface WebBluetoothCharacteristic {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (val: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (val: BufferSource) => Promise<void>;
}

interface WebBluetoothDevice {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<
        Array<{
          getCharacteristics: () => Promise<WebBluetoothCharacteristic[]>;
        }>
      >;
    }>;
    disconnect: () => void;
  };
}

type NavigatorWithHardware = Omit<Navigator, 'usb' | 'serial' | 'bluetooth'> & {
  usb?: {
    getDevices: () => Promise<WebUsbDevice[]>;
    requestDevice: (opts: { filters: Array<Record<string, unknown>> }) => Promise<WebUsbDevice>;
  };
  serial?: {
    getPorts: () => Promise<WebSerialPort[]>;
    requestPort: () => Promise<WebSerialPort>;
  };
  bluetooth?: {
    getAvailability?: () => Promise<boolean>;
    requestDevice: (opts: {
      acceptAllDevices?: boolean;
      optionalServices?: Array<string | number>;
    }) => Promise<WebBluetoothDevice>;
  };
};

// Active browser hardware handles held strictly in memory
const usbHandleMap = new Map<string, WebUsbDevice>();
const serialPortMap = new Map<string, WebSerialPort>();
const bluetoothDeviceMap = new Map<string, WebBluetoothDevice>();
const disconnectedIds = new Set<string>();

const DEFAULT_THERMAL_CAPS: PrinterCapabilities = {
  escPos: true,
  tspl: true,
  zpl: false,
  autoCut: true,
  barcodeNative: true,
  paperWidths: ['80mm', '58mm', 'Label'],
};

const SYSTEM_DIALOG_CAPS: PrinterCapabilities = {
  escPos: false,
  tspl: false,
  zpl: false,
  autoCut: false,
  barcodeNative: false,
  paperWidths: ['80mm', '58mm', 'Label', 'A4'],
};

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function getBrowserHardwareSupport(): {
  usbSupported: boolean;
  serialSupported: boolean;
  bluetoothSupported: boolean;
} {
  const nav = navigator as NavigatorWithHardware;
  return {
    usbSupported: Boolean(nav.usb && typeof nav.usb.getDevices === 'function'),
    serialSupported: Boolean(nav.serial && typeof nav.serial.getPorts === 'function'),
    bluetoothSupported: Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function'),
  };
}

export async function detectConnectedPrinters(
  savedPrinters: SavedPrinterEntry[] = [],
  token?: string | null
): Promise<{
  devices: HardwarePrinterDevice[];
  usbSupported: boolean;
  serialSupported: boolean;
  bluetoothSupported: boolean;
  spoolerAvailable: boolean;
  platform: string;
}> {
  const now = new Date().toISOString();
  const support = getBrowserHardwareSupport();
  const nav = navigator as NavigatorWithHardware;

  const devices: HardwarePrinterDevice[] = [
    {
      id: 'sys-default-billing',
      name: 'System Default Print Queue (80mm / A4)',
      model: 'OS Print Spooler via Browser',
      connectionType: 'System Print Dialog',
      transport: 'browser_dialog',
      status: 'Ready',
      details: 'Always available offline & online via browser print dialog',
      isSystemDefault: true,
      lastCheckedAt: now,
      capabilities: SYSTEM_DIALOG_CAPS,
    },
  ];
  const seenIds = new Set<string>(devices.map((d) => d.id));

  let spoolerAvailable = false;
  let platform = 'browser';

  // 1. Real backend OS spooler (CUPS / Windows Spooler / USB device nodes) & LAN TCP 9100 discovery
  if (token) {
    try {
      const serverRes = await apiService.printers.discover(token);
      spoolerAvailable = serverRes.spoolerAvailable;
      platform = serverRes.platform;
      for (const dev of serverRes.devices) {
        if (seenIds.has(dev.id)) continue;
        seenIds.add(dev.id);
        const isManuallyDisconnected = disconnectedIds.has(dev.id);
        devices.push({
          ...dev,
          status: isManuallyDisconnected ? 'Disconnected' : dev.status,
        });
      }
    } catch {
      // Backend unreachable (offline client mode): continue seamlessly with local WebUSB/WebSerial/Saved devices
    }
  }

  // 2. Browser WebUSB paired thermal/label printers (works offline)
  if (support.usbSupported && nav.usb) {
    try {
      const usbDevices = await nav.usb.getDevices();
      for (const dev of usbDevices) {
        const id = `webusb-${dev.vendorId}-${dev.productId}`;
        usbHandleMap.set(id, dev);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const label =
          [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') ||
          `USB Printer (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
        devices.push({
          id,
          name: label,
          model: dev.productName || 'WebUSB Thermal Printer',
          connectionType: 'USB / Wired',
          transport: 'webusb',
          status: disconnectedIds.has(id) ? 'Disconnected' : 'Connected',
          details: `USB VID:${dev.vendorId.toString(16).toUpperCase()} PID:${dev.productId.toString(16).toUpperCase()}`,
          addressOrPort: `USB ${dev.vendorId.toString(16).toUpperCase()}:${dev.productId.toString(16).toUpperCase()}`,
          lastCheckedAt: now,
          capabilities: DEFAULT_THERMAL_CAPS,
        });
      }
    } catch {
      // Ignore permission restriction in embedded frames
    }
  }

  // 3. Browser WebSerial paired COM / USB-Serial thermal printers (works offline)
  if (support.serialSupported && nav.serial) {
    try {
      const ports = await nav.serial.getPorts();
      ports.forEach((port, idx) => {
        const info = port.getInfo ? port.getInfo() : {};
        const id = `webserial-${info.usbVendorId || 'com'}-${info.usbProductId || idx}`;
        serialPortMap.set(id, port);
        if (seenIds.has(id)) return;
        seenIds.add(id);
        devices.push({
          id,
          name: info.usbVendorId
            ? `Serial Thermal Printer (${info.usbVendorId.toString(16).toUpperCase()}:${(info.usbProductId || 0).toString(16).toUpperCase()})`
            : `Serial Thermal Printer Port #${idx + 1}`,
          model: 'RS-232 / USB-Serial POS Printer',
          connectionType: 'USB / Wired',
          transport: 'webserial',
          status: disconnectedIds.has(id) ? 'Disconnected' : 'Connected',
          details: info.usbVendorId
            ? `COM / USB-Serial (${info.usbVendorId}:${info.usbProductId})`
            : 'Serial Port Device',
          addressOrPort: 'Serial 9600/115200 bps',
          lastCheckedAt: now,
          capabilities: DEFAULT_THERMAL_CAPS,
        });
      });
    } catch {
      // Ignore permission restriction
    }
  }

  // 4. Browser Web Bluetooth active handles
  for (const [id, btDev] of bluetoothDeviceMap.entries()) {
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const connected = Boolean(btDev.gatt?.connected) && !disconnectedIds.has(id);
    devices.push({
      id,
      name: btDev.name || 'Bluetooth Thermal Printer',
      model: 'BLE POS Printer',
      connectionType: 'Bluetooth',
      transport: 'webbluetooth',
      status: disconnectedIds.has(id) ? 'Disconnected' : connected ? 'Connected' : 'Offline',
      details: connected ? 'Bluetooth GATT link active' : 'Bluetooth paired (tap Reconnect)',
      addressOrPort: btDev.id,
      lastCheckedAt: now,
      capabilities: { ...DEFAULT_THERMAL_CAPS, autoCut: false },
    });
  }

  // 5. Fallback for any remaining saved printers not seen above
  for (const saved of savedPrinters) {
    if (seenIds.has(saved.id)) continue;
    seenIds.add(saved.id);
    const isNetwork = saved.connectionType === 'Network / Wireless';
    devices.push({
      id: saved.id,
      name: saved.name,
      model: saved.model || saved.name,
      connectionType: saved.connectionType,
      transport: isNetwork
        ? 'tcp_9100'
        : saved.queueName
          ? 'cups'
          : 'browser_dialog',
      status: disconnectedIds.has(saved.id)
        ? 'Disconnected'
        : isNetwork
          ? 'Offline'
          : 'Ready',
      details: saved.addressOrPort || saved.connectionType,
      addressOrPort: saved.addressOrPort,
      host: saved.host,
      port: saved.port,
      queueName: saved.queueName,
      lastCheckedAt: now,
      capabilities: DEFAULT_THERMAL_CAPS,
    });
  }

  return {
    devices,
    ...support,
    spoolerAvailable,
    platform,
  };
}

export async function pairUsbPrinterDevice(): Promise<HardwarePrinterDevice> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.usb || typeof nav.usb.requestDevice !== 'function') {
    throw new Error(
      'Direct WebUSB pairing is unavailable in this browser context. Use OS Print Queue discovery or enter a LAN printer IP below.'
    );
  }
  const dev = await nav.usb.requestDevice({ filters: [{ classCode: 7 }, {}] });
  const id = `webusb-${dev.vendorId}-${dev.productId}`;
  disconnectedIds.delete(id);
  usbHandleMap.set(id, dev);
  const label =
    [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') ||
    `USB Printer (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
  return {
    id,
    name: label,
    model: dev.productName || 'WebUSB Printer',
    connectionType: 'USB / Wired',
    transport: 'webusb',
    status: 'Connected',
    details: `USB VID:${dev.vendorId.toString(16).toUpperCase()} PID:${dev.productId.toString(16).toUpperCase()}`,
    addressOrPort: `USB ${dev.vendorId.toString(16).toUpperCase()}:${dev.productId.toString(16).toUpperCase()}`,
    lastCheckedAt: new Date().toISOString(),
    capabilities: DEFAULT_THERMAL_CAPS,
  };
}

export async function pairSerialPrinterDevice(): Promise<HardwarePrinterDevice> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.serial || typeof nav.serial.requestPort !== 'function') {
    throw new Error(
      'Direct WebSerial pairing is unavailable in this browser context. Use OS Print Queue discovery or System Print Dialog.'
    );
  }
  const port = await nav.serial.requestPort();
  const info = port.getInfo ? port.getInfo() : {};
  const id = `webserial-${info.usbVendorId || Date.now()}-${info.usbProductId || 0}`;
  disconnectedIds.delete(id);
  serialPortMap.set(id, port);
  return {
    id,
    name: info.usbVendorId
      ? `Serial POS Printer (${info.usbVendorId.toString(16).toUpperCase()})`
      : 'Serial POS Printer',
    model: 'Serial Thermal / Label Printer',
    connectionType: 'USB / Wired',
    transport: 'webserial',
    status: 'Connected',
    details: 'Serial COM Port',
    addressOrPort: 'Serial 9600 bps',
    lastCheckedAt: new Date().toISOString(),
    capabilities: DEFAULT_THERMAL_CAPS,
  };
}

export async function pairBluetoothPrinterDevice(): Promise<HardwarePrinterDevice> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.bluetooth || typeof nav.bluetooth.requestDevice !== 'function') {
    throw new Error(
      'Web Bluetooth is not supported in this browser or embedded frame. Pair the Bluetooth printer at OS level and click Detect Printers.'
    );
  }
  const dev = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455'],
  });
  let connected = false;
  if (dev.gatt) {
    try {
      await dev.gatt.connect();
      connected = Boolean(dev.gatt.connected);
    } catch {
      connected = false;
    }
  }
  const id = `webbt-${dev.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  disconnectedIds.delete(id);
  bluetoothDeviceMap.set(id, dev);
  return {
    id,
    name: dev.name || 'Bluetooth Thermal Printer',
    model: 'Bluetooth BLE POS Printer',
    connectionType: 'Bluetooth',
    transport: 'webbluetooth',
    status: connected ? 'Connected' : 'Ready',
    details: connected ? 'Bluetooth GATT link connected' : 'Bluetooth device paired',
    addressOrPort: dev.id,
    lastCheckedAt: new Date().toISOString(),
    capabilities: { ...DEFAULT_THERMAL_CAPS, autoCut: false },
  };
}

export async function disconnectHardwarePrinter(device: HardwarePrinterDevice): Promise<void> {
  disconnectedIds.add(device.id);
  if (device.transport === 'webusb') {
    const dev = usbHandleMap.get(device.id);
    if (dev?.opened) {
      await dev.close().catch(() => {});
    }
  } else if (device.transport === 'webserial') {
    const port = serialPortMap.get(device.id);
    if (port) {
      await port.close().catch(() => {});
    }
  } else if (device.transport === 'webbluetooth') {
    const bt = bluetoothDeviceMap.get(device.id);
    bt?.gatt?.disconnect();
  }
}

export async function testAndReconnectPrinter(
  device: HardwarePrinterDevice,
  token?: string | null
): Promise<{ ok: boolean; status: PrinterHardwareStatus; latencyMs: number; message: string }> {
  disconnectedIds.delete(device.id);

  if (device.transport === 'browser_dialog') {
    return {
      ok: true,
      status: 'Ready',
      latencyMs: 0,
      message: 'Browser System Print Queue is ready for wired, wireless, and PDF printers.',
    };
  }

  if (device.transport === 'webusb') {
    const dev = usbHandleMap.get(device.id);
    if (!dev) {
      return { ok: false, status: 'Disconnected', latencyMs: 0, message: 'USB handle not open. Click Pair USB to reconnect.' };
    }
    const start = Date.now();
    try {
      if (!dev.opened) await dev.open();
      if (!dev.configuration) await dev.selectConfiguration(1);
      return { ok: true, status: 'Connected', latencyMs: Date.now() - start, message: `WebUSB "${device.name}" connected.` };
    } catch (err) {
      return {
        ok: false,
        status: 'Error',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Unable to open WebUSB printer interface.',
      };
    }
  }

  if (device.transport === 'webserial') {
    const port = serialPortMap.get(device.id);
    if (!port) {
      return { ok: false, status: 'Disconnected', latencyMs: 0, message: 'Serial port closed. Click Pair Serial.' };
    }
    const start = Date.now();
    try {
      if (!port.writable) await port.open({ baudRate: 9600 });
      return { ok: true, status: 'Connected', latencyMs: Date.now() - start, message: `Serial port "${device.name}" open.` };
    } catch (err) {
      return {
        ok: false,
        status: 'Error',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Unable to open Serial port.',
      };
    }
  }

  if (device.transport === 'webbluetooth') {
    const bt = bluetoothDeviceMap.get(device.id);
    if (!bt?.gatt) {
      return { ok: false, status: 'Disconnected', latencyMs: 0, message: 'Bluetooth printer disconnected.' };
    }
    const start = Date.now();
    try {
      if (!bt.gatt.connected) await bt.gatt.connect();
      return { ok: true, status: 'Connected', latencyMs: Date.now() - start, message: `Bluetooth "${device.name}" connected.` };
    } catch (err) {
      return {
        ok: false,
        status: 'Offline',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Bluetooth printer offline.',
      };
    }
  }

  if (!token) {
    return { ok: false, status: 'Offline', latencyMs: 0, message: 'Authentication required to probe server-attached printers.' };
  }

  return apiService.printers.test(token, {
    deviceId: device.id,
    transport: device.transport,
    host: device.host,
    port: device.port,
    queueName: device.queueName,
    addressOrPort: device.addressOrPort,
  });
}

export async function writeBytesToBrowserHardware(
  device: HardwarePrinterDevice,
  bytes: Uint8Array
): Promise<{ transportUsed: string; message: string }> {
  if (disconnectedIds.has(device.id)) {
    throw new Error(`Printer "${device.name}" is manually disconnected. Click Reconnect first.`);
  }

  if (device.transport === 'webusb') {
    const dev = usbHandleMap.get(device.id);
    if (!dev) throw new Error('USB printer handle is not connected.');
    if (!dev.opened) await dev.open();
    if (!dev.configuration) await dev.selectConfiguration(1);
    const ifaces = dev.configuration?.interfaces ?? [];
    for (const iface of ifaces) {
      const outEp = iface.alternate.endpoints.find((ep) => ep.direction === 'out');
      if (outEp) {
        await dev.claimInterface(iface.interfaceNumber);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        await dev.transferOut(outEp.endpointNumber, copy.buffer);
        return {
          transportUsed: 'webusb',
          message: `Sent ${bytes.length} bytes directly over WebUSB to ${device.name}.`,
        };
      }
    }
    throw new Error('No writable USB bulk-out endpoint found on printer.');
  }

  if (device.transport === 'webserial') {
    const port = serialPortMap.get(device.id);
    if (!port) throw new Error('Serial printer port is not connected.');
    if (!port.writable) await port.open({ baudRate: 9600 });
    const writer = port.writable?.getWriter();
    if (!writer) throw new Error('Serial port is busy or locked by another application.');
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
    return {
      transportUsed: 'webserial',
      message: `Sent ${bytes.length} bytes directly over WebSerial to ${device.name}.`,
    };
  }

  if (device.transport === 'webbluetooth') {
    const bt = bluetoothDeviceMap.get(device.id);
    if (!bt?.gatt) throw new Error('Bluetooth printer handle is unavailable.');
    const server = bt.gatt.connected ? await bt.gatt.connect() : await bt.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties.writeWithoutResponse || c.properties.write
      );
      if (writable) {
        for (let i = 0; i < bytes.length; i += 100) {
          const chunk = bytes.slice(i, i + 100);
          if (writable.writeValueWithoutResponse && writable.properties.writeWithoutResponse) {
            await writable.writeValueWithoutResponse(chunk);
          } else {
            await writable.writeValue(chunk);
          }
        }
        return {
          transportUsed: 'webbluetooth',
          message: `Sent ${bytes.length} bytes over Bluetooth BLE to ${device.name}.`,
        };
      }
    }
    throw new Error('Bluetooth device did not expose a writable GATT print characteristic.');
  }

  throw new Error('Selected device is not a browser-paired WebUSB/Serial/Bluetooth handle.');
}
