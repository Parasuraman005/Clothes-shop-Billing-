import type { PrinterConnectionType } from '../types.ts';

export interface DetectedPrinterDevice {
  id: string;
  name: string;
  connectionType: PrinterConnectionType;
  status: 'Connected' | 'Ready' | 'Saved';
  details: string;
}

interface NavigatorWithDevices extends Navigator {
  usb?: {
    getDevices: () => Promise<Array<{ vendorId: number; productId: number; productName?: string; manufacturerName?: string }>>;
    requestDevice: (opts: { filters: Array<Record<string, unknown>> }) => Promise<{ vendorId: number; productId: number; productName?: string; manufacturerName?: string }>;
  };
  serial?: {
    getPorts: () => Promise<Array<{ getInfo: () => { usbVendorId?: number; usbProductId?: number } }>>;
    requestPort: () => Promise<{ getInfo: () => { usbVendorId?: number; usbProductId?: number } }>;
  };
}

export async function detectConnectedPrinters(
  savedPrinters: Array<{
    id: string;
    name: string;
    connectionType: PrinterConnectionType;
    addressOrPort?: string;
  }> = []
): Promise<{
  devices: DetectedPrinterDevice[];
  usbSupported: boolean;
  serialSupported: boolean;
}> {
  const nav = navigator as NavigatorWithDevices;
  const devices: DetectedPrinterDevice[] = [
    {
      id: 'sys-default-billing',
      name: 'System Default Print Queue (80mm / A4)',
      connectionType: 'System Print Dialog',
      status: 'Ready',
      details: 'OS-managed wired & wireless printers via browser print',
    },
  ];

  const usbSupported = Boolean(nav.usb && typeof nav.usb.getDevices === 'function');
  const serialSupported = Boolean(nav.serial && typeof nav.serial.getPorts === 'function');

  if (usbSupported && nav.usb) {
    try {
      const usbDevices = await nav.usb.getDevices();
      for (const dev of usbDevices) {
        const label =
          [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') ||
          `USB Printer (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
        devices.push({
          id: `usb-${dev.vendorId}-${dev.productId}`,
          name: label,
          connectionType: 'USB / Wired',
          status: 'Connected',
          details: `USB VID:${dev.vendorId.toString(16).toUpperCase()} PID:${dev.productId.toString(16).toUpperCase()}`,
        });
      }
    } catch {
      // Ignore permission restriction in embedded frames
    }
  }

  if (serialSupported && nav.serial) {
    try {
      const ports = await nav.serial.getPorts();
      ports.forEach((port, idx) => {
        const info = port.getInfo ? port.getInfo() : {};
        devices.push({
          id: `serial-${info.usbVendorId || 'com'}-${info.usbProductId || idx}`,
          name: `Serial Thermal Printer Port #${idx + 1}`,
          connectionType: 'USB / Wired',
          status: 'Connected',
          details: info.usbVendorId
            ? `COM / USB-Serial (${info.usbVendorId}:${info.usbProductId})`
            : 'Serial Port Device',
        });
      });
    } catch {
      // Ignore permission restriction in embedded frames
    }
  }

  const seenIds = new Set(devices.map((d) => d.id));
  for (const saved of savedPrinters) {
    if (seenIds.has(saved.id)) continue;
    seenIds.add(saved.id);
    devices.push({
      id: saved.id,
      name: saved.name,
      connectionType: saved.connectionType,
      status: 'Saved',
      details: saved.addressOrPort || saved.connectionType,
    });
  }

  return { devices, usbSupported, serialSupported };
}

export async function pairUsbPrinterDevice(): Promise<DetectedPrinterDevice> {
  const nav = navigator as NavigatorWithDevices;
  if (!nav.usb || typeof nav.usb.requestDevice !== 'function') {
    throw new Error(
      'Direct WebUSB pairing is unavailable in this browser context. Add a wired/wireless printer below or use the System Print Queue.'
    );
  }
  const dev = await nav.usb.requestDevice({ filters: [{ classCode: 7 }, {}] });
  const label =
    [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') ||
    `USB Printer (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
  return {
    id: `usb-${dev.vendorId}-${dev.productId}`,
    name: label,
    connectionType: 'USB / Wired',
    status: 'Connected',
    details: `USB VID:${dev.vendorId.toString(16).toUpperCase()} PID:${dev.productId.toString(16).toUpperCase()}`,
  };
}

export async function pairSerialPrinterDevice(): Promise<DetectedPrinterDevice> {
  const nav = navigator as NavigatorWithDevices;
  if (!nav.serial || typeof nav.serial.requestPort !== 'function') {
    throw new Error(
      'Direct Serial port pairing is unavailable in this browser context. Add a printer manually or use the System Print Queue.'
    );
  }
  const port = await nav.serial.requestPort();
  const info = port.getInfo ? port.getInfo() : {};
  return {
    id: `serial-${info.usbVendorId || Date.now()}-${info.usbProductId || 0}`,
    name: info.usbVendorId
      ? `Serial POS Printer (${info.usbVendorId.toString(16).toUpperCase()})`
      : 'Serial POS Printer',
    connectionType: 'USB / Wired',
    status: 'Connected',
    details: 'Serial COM Port',
  };
}
