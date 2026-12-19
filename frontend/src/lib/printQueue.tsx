import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  buildEscPosReceiptBytes,
  buildEscPosReturnReceiptBytes,
  buildEscPosTestSlipBytes,
  buildLabelCommandBytes,
  type LabelPrintPayloadItem,
} from '../../../shared/escpos.ts';
import { apiService } from './api.ts';
import {
  bytesToBase64,
  detectConnectedPrinters,
  disconnectHardwarePrinter,
  testAndReconnectPrinter,
  writeBytesToBrowserHardware,
} from './printers.ts';
import type {
  Bill,
  HardwarePrinterDevice,
  PrintJobKind,
  PrintQueueJob,
  PrinterHardwareStatus,
  ReturnBill,
  StoreSettings,
} from '../types.ts';

interface PrintDispatchRequest {
  kind: PrintJobKind;
  title: string;
  dedupeKey: string;
  copies: number;
  settings: StoreSettings;
  bill?: Bill;
  returnBill?: ReturnBill;
  labels?: LabelPrintPayloadItem[];
  allowBrowserFallback?: boolean;
}

interface PrintQueueContextValue {
  devices: HardwarePrinterDevice[];
  scanning: boolean;
  spoolerAvailable: boolean;
  platform: string;
  usbSupported: boolean;
  serialSupported: boolean;
  bluetoothSupported: boolean;
  autoMonitor: boolean;
  setAutoMonitor: (enabled: boolean) => void;
  jobs: PrintQueueJob[];
  refreshPrinters: (settingsOverride?: StoreSettings) => Promise<HardwarePrinterDevice[]>;
  testPrinter: (device: HardwarePrinterDevice) => Promise<{
    ok: boolean;
    status: PrinterHardwareStatus;
    latencyMs: number;
    message: string;
  }>;
  disconnectPrinter: (device: HardwarePrinterDevice) => Promise<void>;
  enqueueReceiptPrint: (
    bill: Bill,
    settings: StoreSettings,
    options?: { reason?: 'auto' | 'manual' | 'reprint'; allowBrowserFallback?: boolean }
  ) => Promise<PrintQueueJob>;
  enqueueReturnReceiptPrint: (
    returnBill: ReturnBill,
    settings: StoreSettings,
    options?: { reason?: 'auto' | 'manual' | 'reprint'; allowBrowserFallback?: boolean }
  ) => Promise<PrintQueueJob>;
  enqueueLabelPrint: (
    items: LabelPrintPayloadItem[],
    settings: StoreSettings,
    options?: { title?: string; dedupeKey?: string; allowBrowserFallback?: boolean }
  ) => Promise<PrintQueueJob>;
  enqueueTestPrint: (
    mode: 'billing' | 'label',
    settings: StoreSettings
  ) => Promise<PrintQueueJob>;
  retryJob: (jobId: string) => Promise<void>;
  dismissJob: (jobId: string) => void;
  clearCompletedJobs: () => void;
}

const PrintQueueContext = createContext<PrintQueueContextValue | null>(null);

interface StoredPayload {
  request: PrintDispatchRequest;
}

function resolveTargetPrinter(
  kind: PrintJobKind,
  settings: StoreSettings,
  devices: HardwarePrinterDevice[]
): HardwarePrinterDevice {
  const isLabel = kind === 'label' || kind === 'test_label';
  const cfg = isLabel ? settings.printerConfig.labelPrinter : settings.printerConfig.billingPrinter;
  const matched =
    devices.find((d) => d.id === cfg.deviceId) ||
    devices.find((d) => d.name.toLowerCase() === cfg.printerName.toLowerCase());

  if (matched) return matched;

  const isNetwork = cfg.connectionType === 'Network / Wireless' && Boolean(cfg.addressOrPort);
  return {
    id: cfg.deviceId || (isLabel ? 'sys-default-label' : 'sys-default-billing'),
    name: cfg.printerName || 'System Default Print Queue',
    model: cfg.printerName || 'Configured Printer',
    connectionType: cfg.connectionType,
    transport: isNetwork ? 'tcp_9100' : 'browser_dialog',
    status: isNetwork ? 'Offline' : 'Ready',
    details: cfg.addressOrPort || cfg.connectionType,
    addressOrPort: cfg.addressOrPort,
    host: isNetwork ? cfg.addressOrPort?.split(':')[0] : undefined,
    port: isNetwork ? Number(cfg.addressOrPort?.split(':')[1] || 9100) : undefined,
    lastCheckedAt: new Date().toISOString(),
    capabilities: {
      escPos: cfg.connectionType !== 'System Print Dialog',
      tspl: isLabel && cfg.connectionType !== 'System Print Dialog',
      zpl: false,
      autoCut: true,
      barcodeNative: true,
      paperWidths: isLabel ? ['Label', 'A4'] : ['80mm', '58mm'],
    },
  };
}

export function PrintQueueProvider({
  token,
  settings,
  children,
}: {
  token: string | null;
  settings: StoreSettings;
  children: ReactNode;
}) {
  const [devices, setDevices] = useState<HardwarePrinterDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [spoolerAvailable, setSpoolerAvailable] = useState(false);
  const [platform, setPlatform] = useState('browser');
  const [usbSupported, setUsbSupported] = useState(false);
  const [serialSupported, setSerialSupported] = useState(false);
  const [bluetoothSupported, setBluetoothSupported] = useState(false);
  const [autoMonitor, setAutoMonitor] = useState(true);
  const [jobs, setJobs] = useState<PrintQueueJob[]>([]);

  const payloadMapRef = useRef<Map<string, StoredPayload>>(new Map());
  const devicesRef = useRef<HardwarePrinterDevice[]>([]);
  devicesRef.current = devices;
  const jobsRef = useRef<PrintQueueJob[]>([]);
  jobsRef.current = jobs;

  const refreshPrinters = useCallback(
    async (settingsOverride?: StoreSettings) => {
      const targetSettings = settingsOverride ?? settings;
      setScanning(true);
      try {
        const res = await detectConnectedPrinters(
          targetSettings.printerConfig?.savedPrinters ?? [],
          token
        );
        setDevices(res.devices);
        setSpoolerAvailable(res.spoolerAvailable);
        setPlatform(res.platform);
        setUsbSupported(res.usbSupported);
        setSerialSupported(res.serialSupported);
        setBluetoothSupported(res.bluetoothSupported);
        return res.devices;
      } finally {
        setScanning(false);
      }
    },
    [token, settings]
  );

  useEffect(() => {
    if (!token) {
      setDevices([]);
      setJobs([]);
      return;
    }
    refreshPrinters();
  }, [token, refreshPrinters]);

  // Real-time background hardware status monitor while logged in
  useEffect(() => {
    if (!token || !autoMonitor) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshPrinters();
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [token, autoMonitor, refreshPrinters]);

  const setDeviceStatus = useCallback((deviceId: string, status: PrinterHardwareStatus, details?: string) => {
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, status, details: details ?? d.details, lastCheckedAt: new Date().toISOString() }
          : d
      )
    );
  }, []);

  const testPrinter = useCallback(
    async (device: HardwarePrinterDevice) => {
      setDeviceStatus(device.id, 'Busy');
      const res = await testAndReconnectPrinter(device, token);
      setDevices((prev) =>
        prev.map((d) =>
          d.id === device.id
            ? {
                ...d,
                status: res.status,
                latencyMs: res.latencyMs,
                details: res.message,
                lastCheckedAt: new Date().toISOString(),
              }
            : d
        )
      );
      return res;
    },
    [token, setDeviceStatus]
  );

  const disconnectPrinter = useCallback(
    async (device: HardwarePrinterDevice) => {
      await disconnectHardwarePrinter(device);
      setDeviceStatus(device.id, 'Disconnected', 'Disconnected by user');
    },
    [setDeviceStatus]
  );

  const executeJob = useCallback(
    async (job: PrintQueueJob, req: PrintDispatchRequest): Promise<PrintQueueJob> => {
      const target = resolveTargetPrinter(req.kind, req.settings, devicesRef.current);

      const updateJob = (patch: Partial<PrintQueueJob>) => {
        setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, ...patch } : j)));
      };

      updateJob({ status: 'printing', attempts: job.attempts + 1, errorMessage: undefined });
      if (target.transport !== 'browser_dialog') {
        setDeviceStatus(target.id, 'Printing');
      }

      try {
        const isBillingRole =
          req.kind === 'receipt' || req.kind === 'return_receipt' || req.kind === 'test_billing';
        const escPosDisabled = isBillingRole && req.settings.printerConfig.billingPrinter.escPosEnabled === false;
        const isSystemLabelSheet =
          !isBillingRole &&
          (req.settings.printerConfig.labelPrinter.barcodeFormat === 'System Sheet' ||
            req.settings.printerConfig.labelPrinter.labelType === 'A4 24-Up Sheet');

        if (target.transport === 'browser_dialog' || escPosDisabled || isSystemLabelSheet) {
          await new Promise<void>((resolve) => {
            window.setTimeout(() => {
              window.print();
              resolve();
            }, 90);
          });
          const completed: PrintQueueJob = {
            ...job,
            status: 'completed',
            attempts: job.attempts + 1,
            completedAt: new Date().toISOString(),
            transportUsed: 'browser_dialog',
          };
          updateJob(completed);
          return completed;
        }

        let payloadBytes: Uint8Array;
        if (req.kind === 'receipt' && req.bill) {
          payloadBytes = buildEscPosReceiptBytes(req.bill, req.settings);
        } else if (req.kind === 'return_receipt' && req.returnBill) {
          payloadBytes = buildEscPosReturnReceiptBytes(req.returnBill, req.settings);
        } else if (req.kind === 'test_billing') {
          payloadBytes = buildEscPosTestSlipBytes(
            req.settings,
            target.name,
            target.connectionType
          );
        } else if (req.kind === 'label' && req.labels) {
          payloadBytes = buildLabelCommandBytes(req.labels, req.settings);
        } else {
          payloadBytes = buildLabelCommandBytes(
            [
              {
                barcode: '890100100101',
                name: 'TEST GARMENT LABEL',
                size: 'L',
                colour: 'Navy',
                price: 1499,
                copies: 1,
              },
            ],
            req.settings
          );
        }

        if (
          target.transport === 'webusb' ||
          target.transport === 'webserial' ||
          target.transport === 'webbluetooth'
        ) {
          const hwRes = await writeBytesToBrowserHardware(target, payloadBytes);
          setDeviceStatus(target.id, 'Connected');
          const completed: PrintQueueJob = {
            ...job,
            status: 'completed',
            attempts: job.attempts + 1,
            completedAt: new Date().toISOString(),
            transportUsed: hwRes.transportUsed,
          };
          updateJob(completed);
          return completed;
        }

        if (!token) {
          throw new Error('Sign in required to send jobs through server print spooler.');
        }

        const serverRes = await apiService.printers.print(
          token,
          {
            kind: req.kind,
            title: req.title,
            transport: target.transport,
            host: target.host,
            port: target.port,
            queueName: target.queueName,
            addressOrPort: target.addressOrPort,
            rawBase64: bytesToBase64(payloadBytes),
          },
          req.dedupeKey
        );
        setDeviceStatus(target.id, 'Connected');
        const completed: PrintQueueJob = {
          ...job,
          status: 'completed',
          attempts: job.attempts + 1,
          completedAt: new Date().toISOString(),
          transportUsed: serverRes.transportUsed,
        };
        updateJob(completed);
        return completed;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Printing failed.';
        setDeviceStatus(target.id, 'Error', msg);

        if (req.allowBrowserFallback) {
          window.setTimeout(() => window.print(), 120);
        }

        const failed: PrintQueueJob = {
          ...job,
          status: 'failed',
          attempts: job.attempts + 1,
          errorMessage: msg,
        };
        updateJob(failed);
        return failed;
      }
    },
    [token, setDeviceStatus]
  );

  const enqueueRequest = useCallback(
    async (req: PrintDispatchRequest): Promise<PrintQueueJob> => {
      // Duplicate prevention: ignore active or already-completed auto-checkout prints with same dedupeKey
      const existing = jobsRef.current.find(
        (j) =>
          j.dedupeKey === req.dedupeKey &&
          (j.status === 'queued' || j.status === 'printing' || j.status === 'completed')
      );
      if (existing) {
        return existing;
      }

      const target = resolveTargetPrinter(req.kind, req.settings, devicesRef.current);
      const newJob: PrintQueueJob = {
        id: `pj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        dedupeKey: req.dedupeKey,
        kind: req.kind,
        title: req.title,
        printerId: target.id,
        printerName: target.name,
        connectionType: target.connectionType,
        copies: req.copies,
        status: 'queued',
        attempts: 0,
        createdAt: new Date().toISOString(),
      };

      payloadMapRef.current.set(newJob.id, { request: req });
      setJobs((prev) => [newJob, ...prev].slice(0, 25));
      return executeJob(newJob, req);
    },
    [executeJob]
  );

  const enqueueReceiptPrint = useCallback(
    async (
      bill: Bill,
      settingsArg: StoreSettings,
      options?: { reason?: 'auto' | 'manual' | 'reprint'; allowBrowserFallback?: boolean }
    ) => {
      const reason = options?.reason || 'manual';
      const dedupeKey =
        reason === 'auto'
          ? `bill:${bill.id}:auto`
          : `bill:${bill.id}:${reason}:${Math.floor(Date.now() / 3000)}`;
      return enqueueRequest({
        kind: 'receipt',
        title: `Receipt ${bill.billNumber} (${bill.customerName})`,
        dedupeKey,
        copies: settingsArg.printerConfig?.billingPrinter?.copies || 1,
        settings: settingsArg,
        bill,
        allowBrowserFallback: options?.allowBrowserFallback ?? true,
      });
    },
    [enqueueRequest]
  );

  const enqueueReturnReceiptPrint = useCallback(
    async (
      returnBill: ReturnBill,
      settingsArg: StoreSettings,
      options?: { reason?: 'auto' | 'manual' | 'reprint'; allowBrowserFallback?: boolean }
    ) => {
      const reason = options?.reason || 'manual';
      const dedupeKey =
        reason === 'auto'
          ? `return:${returnBill.id}:auto`
          : `return:${returnBill.id}:${reason}:${Math.floor(Date.now() / 3000)}`;
      return enqueueRequest({
        kind: 'return_receipt',
        title: `Return Bill ${returnBill.returnBillNumber} (${returnBill.customerName})`,
        dedupeKey,
        copies: settingsArg.printerConfig?.billingPrinter?.copies || 1,
        settings: settingsArg,
        returnBill,
        allowBrowserFallback: options?.allowBrowserFallback ?? true,
      });
    },
    [enqueueRequest]
  );

  const enqueueLabelPrint = useCallback(
    async (
      items: LabelPrintPayloadItem[],
      settingsArg: StoreSettings,
      options?: { title?: string; dedupeKey?: string; allowBrowserFallback?: boolean }
    ) => {
      const totalCopies = items.reduce((s, x) => s + x.copies, 0);
      return enqueueRequest({
        kind: 'label',
        title: options?.title || `${totalCopies} Barcode Label(s)`,
        dedupeKey: options?.dedupeKey || `labels:${Date.now()}`,
        copies: totalCopies,
        settings: settingsArg,
        labels: items,
        allowBrowserFallback: options?.allowBrowserFallback ?? true,
      });
    },
    [enqueueRequest]
  );

  const enqueueTestPrint = useCallback(
    async (mode: 'billing' | 'label', settingsArg: StoreSettings) => {
      return enqueueRequest({
        kind: mode === 'billing' ? 'test_billing' : 'test_label',
        title: mode === 'billing' ? 'Billing Printer Test Slip' : 'Barcode Label Printer Test',
        dedupeKey: `test:${mode}:${Date.now()}`,
        copies: 1,
        settings: settingsArg,
        allowBrowserFallback: true,
      });
    },
    [enqueueRequest]
  );

  const retryJob = useCallback(
    async (jobId: string) => {
      const existing = jobsRef.current.find((j) => j.id === jobId);
      const stored = payloadMapRef.current.get(jobId);
      if (!existing || !stored) return;
      await executeJob(existing, stored.request);
    },
    [executeJob]
  );

  const dismissJob = useCallback((jobId: string) => {
    payloadMapRef.current.delete(jobId);
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const clearCompletedJobs = useCallback(() => {
    setJobs((prev) => {
      const kept = prev.filter((j) => j.status === 'queued' || j.status === 'printing' || j.status === 'failed');
      for (const j of prev) {
        if (j.status === 'completed') payloadMapRef.current.delete(j.id);
      }
      return kept;
    });
  }, []);

  return (
    <PrintQueueContext.Provider
      value={{
        devices,
        scanning,
        spoolerAvailable,
        platform,
        usbSupported,
        serialSupported,
        bluetoothSupported,
        autoMonitor,
        setAutoMonitor,
        jobs,
        refreshPrinters,
        testPrinter,
        disconnectPrinter,
        enqueueReceiptPrint,
        enqueueReturnReceiptPrint,
        enqueueLabelPrint,
        enqueueTestPrint,
        retryJob,
        dismissJob,
        clearCompletedJobs,
      }}
    >
      {children}
    </PrintQueueContext.Provider>
  );
}

export function usePrintQueue(): PrintQueueContextValue {
  const ctx = useContext(PrintQueueContext);
  if (!ctx) {
    throw new Error('usePrintQueue must be used within PrintQueueProvider');
  }
  return ctx;
}
