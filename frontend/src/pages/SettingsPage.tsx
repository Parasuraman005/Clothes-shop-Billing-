import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bluetooth,
  Check,
  CheckCircle2,
  Eye,
  Keyboard,
  LayoutTemplate,
  Palette,
  Plus,
  Power,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Store,
  Trash2,
  Type,
  Upload,
  Usb,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_DASHBOARD_CARDS,
  DEFAULT_SHORTCUTS,
} from '../../../shared/settingsDefaults.ts';
import { apiService } from '../lib/api.ts';
import { getTodayISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import {
  pairBluetoothPrinterDevice,
  pairSerialPrinterDevice,
  pairUsbPrinterDevice,
} from '../lib/printers.ts';
import { usePrintQueue } from '../lib/printQueue.tsx';
import { eventToShortcutCombo } from '../lib/shortcuts.ts';
import {
  applyFontToDocument,
  applyThemeToDocument,
  FONT_PRESETS,
  getFontPreset,
  getThemePreset,
  THEME_PRESETS,
} from '../lib/themes.ts';
import type {
  AuthUser,
  Bill,
  HardwarePrinterDevice,
  LabelCommandProtocol,
  LabelTemplateType,
  ModuleKey,
  PrinterConnectionType,
  PrinterDensity,
  PrinterHardwareStatus,
  PrinterMarginPreset,
  ReceiptTableColumnsConfig,
  SavedPrinterEntry,
  StoreSettings,
} from '../types.ts';
import { ReceiptDocument } from '../components/ThermalReceipt.tsx';

type SettingsSectionId =
  | 'profile'
  | 'printer'
  | 'themes'
  | 'receipt'
  | 'pages'
  | 'shortcuts';

interface SettingsPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  onSettingsUpdated: (updated: StoreSettings) => void;
}

const SECTION_NAV: Array<{
  id: SettingsSectionId;
  number: string;
  label: string;
  description: string;
  icon: typeof Store;
}> = [
  { id: 'profile', number: '1', label: 'Profile Settings', description: 'Logo, store info & contacts', icon: Store },
  { id: 'printer', number: '2', label: 'Printer Settings', description: 'Billing & label printers', icon: Printer },
  { id: 'themes', number: '3', label: 'Themes & Appearance', description: 'Global themes & typography', icon: Palette },
  { id: 'receipt', number: '4', label: 'Receipt Settings', description: 'Layout, columns & preview', icon: Receipt },
  { id: 'pages', number: '5', label: 'Page Settings', description: 'Navbar, landing & dashboard', icon: LayoutTemplate },
  { id: 'shortcuts', number: '6', label: 'Shortcut Settings', description: 'Global keyboard hotkeys', icon: Keyboard },
];

const LANDING_OPTIONS: Array<{ key: ModuleKey; label: string }> = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'billing', label: 'Billing POS' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'invoices', label: 'Invoice Entry' },
  { key: 'sales', label: 'Sales History' },
  { key: 'users', label: 'Users & Sales Reps' },
  { key: 'reports', label: 'Reports' },
  { key: 'barcodes', label: 'Barcodes' },
  { key: 'settings', label: 'Settings' },
];

const LABEL_TYPES: LabelTemplateType[] = [
  '50x25mm Thermal Tag',
  '38x25mm Apparel Sticker',
  '40x30mm Hang Tag',
  'A4 24-Up Sheet',
];

function createSamplePreviewBill(): Bill {
  const today = getTodayISO();
  return {
    id: 0,
    billNumber: `BILL-${today.replace(/-/g, '')}-0042`,
    billDate: today,
    billTimestamp: new Date().toISOString(),
    customerId: 1,
    customerName: 'Ananya Krishnan',
    customerPhone: '9840112233',
    customerAddress: '14 Boat Club Road, Chennai',
    subtotal: 3998,
    taxAmount: 199.9,
    discountAmount: 0,
    totalAmount: 4197.9,
    paymentMode: 'UPI',
    salesRepId: 1,
    salesRepName: 'Karthik',
    createdBy: 'admin123',
    items: [
      {
        productId: 1,
        barcode: '890100100101',
        productName: 'Classic Oxford Button-Down Shirt',
        category: 'Shirts',
        gstRate: '5',
        size: 'L',
        colour: 'Ivory White',
        rate: 1499,
        quantity: 1,
        amount: 1499,
      },
      {
        productId: 3,
        barcode: '890100100103',
        productName: 'Selvedge Slim Tapered Denim',
        category: 'Trousers & Denim',
        gstRate: '12',
        size: '32',
        colour: 'Raw Indigo',
        rate: 2499,
        quantity: 1,
        amount: 2499,
      },
    ],
  };
}

export function SettingsPage({ token, user, settings, onSettingsUpdated }: SettingsPageProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('profile');
  const [form, setForm] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');

  const {
    devices: detectedPrinters,
    scanning: scanningPrinters,
    spoolerAvailable,
    platform,
    autoMonitor,
    setAutoMonitor,
    jobs: printJobs,
    refreshPrinters,
    testPrinter,
    disconnectPrinter,
    enqueueTestPrint,
    retryJob,
    dismissJob,
    clearCompletedJobs,
  } = usePrintQueue();

  // Printer detection & test print state
  const [printerNotice, setPrinterNotice] = useState('');
  const [newPrinterName, setNewPrinterName] = useState('');
  const [newPrinterConn, setNewPrinterConn] = useState<PrinterConnectionType>('Network / Wireless');
  const [newPrinterAddr, setNewPrinterAddr] = useState('');
  const [newPrinterRole, setNewPrinterRole] = useState<'billing' | 'label' | 'both'>('both');
  const [testPrintMode, setTestPrintMode] = useState<'billing' | 'label' | null>(null);
  const [testingDeviceId, setTestingDeviceId] = useState<string | null>(null);

  // Shortcut capture state
  const [capturingId, setCapturingId] = useState<string | null>(null);

  // Themes & Appearance state
  const [appearanceSubTab, setAppearanceSubTab] = useState<'themes' | 'typography' | 'preview'>('themes');
  const [themeCategoryFilter, setThemeCategoryFilter] = useState<string>('All');
  const [fontCategoryFilter, setFontCategoryFilter] = useState<string>('All');
  const [customFontSample, setCustomFontSample] = useState<string>('');

  const canModify = hasPermission(user, 'modifySettings');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  // Live theme & font preview when user switches theme or typography; revert on unmount if unsaved
  useEffect(() => {
    applyThemeToDocument(form.themeId);
    applyFontToDocument(form.fontId);
    return () => {
      applyThemeToDocument(settings.themeId);
      applyFontToDocument(settings.fontId);
    };
  }, [form.themeId, form.fontId, settings.themeId, settings.fontId]);

  async function scanPrinters(settingsOverride?: StoreSettings) {
    setPrinterNotice('');
    const list = await refreshPrinters(settingsOverride ?? form);
    setPrinterNotice(`Detected ${list.length} printer endpoint(s) across OS spooler, LAN & browser hardware.`);
  }

  useEffect(() => {
    if (activeSection === 'printer') {
      void scanPrinters();
    }
  }, [activeSection]);

  const shortcutConflicts = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of form.shortcuts) {
      const c = s.combo.trim().toLowerCase();
      if (!c) continue;
      map.set(c, [...(map.get(c) || []), s.id]);
    }
    const conflictedIds = new Set<string>();
    for (const ids of map.values()) {
      if (ids.length > 1) {
        ids.forEach((id) => conflictedIds.add(id));
      }
    }
    return conflictedIds;
  }, [form.shortcuts]);

  async function persistSettings(successLabel: string) {
    if (!canModify) return;
    setError('');
    setSavedMessage('');

    if (!form.shopName.trim() || !form.shopAddress.trim()) {
      setError('Shop Name and Shop Address are required.');
      return;
    }
    if (shortcutConflicts.size > 0) {
      setError('Resolve duplicate keyboard shortcut combinations before saving.');
      setActiveSection('shortcuts');
      return;
    }

    setSaving(true);
    try {
      const payload: StoreSettings = {
        ...form,
        printerWidth: form.printerConfig.billingPrinter.paperWidth,
      };
      const res = await apiService.settings.update(token, payload);
      onSettingsUpdated(res.settings);
      setForm(res.settings);
      setSavedMessage(successLabel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const validMime = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml'];
    const validExt = /\.(png|jpe?g|svg)$/i.test(file.name);
    if (!validMime.includes(file.type) && !validExt) {
      setError('Please upload a PNG, JPG, or SVG logo file.');
      return;
    }
    if (file.size > 900 * 1024) {
      setError('Logo file must be under 900 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function statusBadgeClass(status: PrinterHardwareStatus): string {
    switch (status) {
      case 'Connected':
      case 'Ready':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Printing':
      case 'Busy':
        return 'bg-sky-50 text-[#2878B5] border-[#C7DFF2]';
      case 'Error':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'Offline':
      case 'Disconnected':
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  }

  async function addPairedDeviceToSettings(dev: HardwarePrinterDevice, label: string) {
    const entry: SavedPrinterEntry = {
      id: dev.id,
      name: dev.name,
      model: dev.model,
      connectionType: dev.connectionType,
      role: 'both',
      addressOrPort: dev.addressOrPort || dev.details,
      host: dev.host,
      port: dev.port,
      queueName: dev.queueName,
    };
    const nextForm: StoreSettings = {
      ...form,
      printerConfig: {
        ...form.printerConfig,
        savedPrinters: [
          ...form.printerConfig.savedPrinters.filter((p) => p.id !== dev.id),
          entry,
        ],
      },
    };
    setForm(nextForm);
    await refreshPrinters(nextForm);
    setPrinterNotice(`${label}: ${dev.name}. Click Update Printer Settings to save.`);
  }

  async function handlePairUsb() {
    setPrinterNotice('');
    setError('');
    try {
      const dev = await pairUsbPrinterDevice();
      await addPairedDeviceToSettings(dev, 'Paired USB printer');
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'USB pairing cancelled.');
    }
  }

  async function handlePairSerial() {
    setPrinterNotice('');
    setError('');
    try {
      const dev = await pairSerialPrinterDevice();
      await addPairedDeviceToSettings(dev, 'Paired Serial printer');
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'Serial pairing cancelled.');
    }
  }

  async function handlePairBluetooth() {
    setPrinterNotice('');
    setError('');
    try {
      const dev = await pairBluetoothPrinterDevice();
      await addPairedDeviceToSettings(dev, 'Paired Bluetooth printer');
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'Bluetooth pairing cancelled.');
    }
  }

  async function handleAddManualPrinter(e: FormEvent) {
    e.preventDefault();
    if (!newPrinterName.trim()) return;
    setError('');

    const rawAddr = newPrinterAddr.trim();
    let host: string | undefined;
    let port: number | undefined;
    let formattedAddr = rawAddr;

    if (newPrinterConn === 'Network / Wireless' && rawAddr) {
      const match = /^(?:\[([^\]]+)\]|([^:\s]+))(?::(\d{1,5}))?$/.exec(rawAddr.replace(/^socket:\/\//i, ''));
      if (!match) {
        setError('Enter a valid IP or host:port (e.g. 192.168.1.80 or 192.168.1.80:9100).');
        return;
      }
      host = (match[1] || match[2] || '').trim();
      port = match[3] ? Number(match[3]) : 9100;
      formattedAddr = `${host}:${port}`;
    }

    const id = `custom-${Date.now()}`;
    const entry: SavedPrinterEntry = {
      id,
      name: newPrinterName.trim(),
      model: newPrinterName.trim(),
      connectionType: newPrinterConn,
      role: newPrinterRole,
      addressOrPort: formattedAddr || newPrinterConn,
      host,
      port,
    };

    const nextForm: StoreSettings = {
      ...form,
      printerConfig: {
        ...form.printerConfig,
        savedPrinters: [...form.printerConfig.savedPrinters, entry],
      },
    };
    setForm(nextForm);
    setNewPrinterName('');
    setNewPrinterAddr('');
    await refreshPrinters(nextForm);
    setPrinterNotice(`Added printer "${entry.name}". Probed hardware connectivity—click Update Printer Settings to save.`);
  }

  async function handleRemoveSavedPrinter(id: string) {
    const nextForm: StoreSettings = {
      ...form,
      printerConfig: {
        ...form.printerConfig,
        savedPrinters: form.printerConfig.savedPrinters.filter((p) => p.id !== id),
      },
    };
    setForm(nextForm);
    await refreshPrinters(nextForm);
    setPrinterNotice('Removed printer from saved hardware list.');
  }

  async function handleTestPrinter(dev: HardwarePrinterDevice) {
    setTestingDeviceId(dev.id);
    try {
      const res = await testPrinter(dev);
      setPrinterNotice(
        `${dev.name}: ${res.status}${res.latencyMs ? ` (${res.latencyMs}ms)` : ''} — ${res.message}`
      );
    } finally {
      setTestingDeviceId(null);
    }
  }

  async function handleDisconnectPrinter(dev: HardwarePrinterDevice) {
    await disconnectPrinter(dev);
    setPrinterNotice(`Disconnected "${dev.name}". Click Test / Reconnect when ready.`);
  }

  async function triggerTestPrint(mode: 'billing' | 'label') {
    setTestPrintMode(mode);
    const job = await enqueueTestPrint(mode, form);
    if (job.status === 'failed') {
      setPrinterNotice(
        `Test print failed (${job.printerName}): ${job.errorMessage || 'Hardware unreachable'}. Use Retry in the queue below.`
      );
    } else {
      setPrinterNotice(
        `Test ${mode} print sent to "${job.printerName}" via ${job.transportUsed || job.connectionType}.`
      );
    }
  }

  function moveDashboardCard(index: number, direction: -1 | 1) {
    setForm((prev) => {
      const cards = [...prev.pageConfig.dashboardCards];
      const target = index + direction;
      if (target < 0 || target >= cards.length) return prev;
      const [moved] = cards.splice(index, 1);
      cards.splice(target, 0, moved);
      return {
        ...prev,
        pageConfig: { ...prev.pageConfig, dashboardCards: cards },
      };
    });
  }

  function toggleReceiptColumn(col: keyof ReceiptTableColumnsConfig) {
    setForm((prev) => ({
      ...prev,
      receiptConfig: {
        ...prev.receiptConfig,
        columns: {
          ...prev.receiptConfig.columns,
          [col]: !prev.receiptConfig.columns[col],
        },
      },
    }));
  }

  return (
    <div className="h-full w-full flex flex-col gap-2">
      {/* Compact Page Header */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2 flex flex-wrap items-center justify-between gap-2 no-print">
        <div>
          <h2 className="text-base font-bold text-[#173B57]">Application Settings &amp; Customization</h2>
          <p className="text-[11px] text-[#5A6B7F]">
            Configure store identity, printers, global themes, receipts, dashboard layout, and keyboard shortcuts
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!canModify && (
            <span className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-orange-700">
              View-Only Access
            </span>
          )}
          {canModify && (
            <button
              type="button"
              disabled={saving}
              onClick={() => persistSettings('Settings saved and applied across the application.')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60 shadow-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Updating...' : 'Update All Settings'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-medium text-red-700 flex items-center gap-2 no-print">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedMessage && (
        <div className="shrink-0 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3.5 py-1.5 text-xs font-medium text-green-700 no-print">
          <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
          <span>{savedMessage}</span>
        </div>
      )}

      {/* Main Layout: Compact Left Sidebar (6 Sections) + Right Content Panel */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1.5 no-print">
        {/* Compact Left Vertical Sidebar */}
        <aside
          aria-label="Settings sections"
          className="lg:w-48 xl:w-52 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-1.5 flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto shrink-0"
        >
          {SECTION_NAV.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                title={sec.description}
                onClick={() => {
                  setActiveSection(sec.id);
                  setError('');
                  setSavedMessage('');
                }}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors shrink-0 lg:w-full ${
                  active
                    ? 'bg-[#173B57] text-white shadow-xs'
                    : 'text-[#263445] hover:bg-[#EAF3FA]'
                }`}
              >
                <div
                  className={`flex h-5 w-5 items-center justify-center rounded-md shrink-0 ${
                    active ? 'bg-[#2878B5] text-white' : 'bg-[#EAF3FA] text-[#173B57]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <span className="text-[11px] font-semibold truncate">
                  {sec.number}. {sec.label}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Section Panel */}
        <section className="flex-1 min-w-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] flex flex-col min-h-0 overflow-hidden">
          {/* 1. PROFILE SETTINGS */}
          {activeSection === 'profile' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                persistSettings('Profile settings updated across header, login, and receipts.');
              }}
              className="flex-1 min-h-0 flex flex-col"
            >
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#173B57]">1. Profile Settings</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Shop branding, logo, address, phone numbers, social links, and store tax defaults
                  </p>
                </div>
              </div>

              <fieldset
                disabled={!canModify}
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 disabled:opacity-75"
              >
                {/* Logo Upload Card */}
                <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="h-16 w-16 rounded-xl border border-[#DCE3EC] bg-white flex items-center justify-center overflow-hidden shrink-0">
                      {form.logoDataUrl ? (
                        <img
                          src={form.logoDataUrl}
                          alt="Store logo preview"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <Store className="h-7 w-7 text-[#5A6B7F]" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#173B57]">Shop Logo Upload</div>
                      <p className="text-[11px] text-[#5A6B7F]">
                        Supports PNG, SVG, and JPG formats (max 900 KB). Syncs to header, login, and receipts.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Logo</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                        onChange={handleLogoUpload}
                        className="sr-only"
                      />
                    </label>
                    {form.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Store Details Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Shop Name *
                    </label>
                    <input
                      type="text"
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Shop Address *
                    </label>
                    <input
                      type="text"
                      value={form.shopAddress}
                      onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Phone Number 1
                    </label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 44 2815 4920"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Phone Number 2
                    </label>
                    <input
                      type="text"
                      value={form.phone2}
                      onChange={(e) => setForm({ ...form, phone2: e.target.value })}
                      placeholder="Optional secondary number"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Instagram ID
                    </label>
                    <input
                      type="text"
                      value={form.instagramId}
                      onChange={(e) => setForm({ ...form, instagramId: e.target.value })}
                      placeholder="@threadline.studio"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      WhatsApp Number
                    </label>
                    <input
                      type="text"
                      value={form.whatsappNumber}
                      onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                      placeholder="+91 98400 12345"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Website URL
                    </label>
                    <input
                      type="text"
                      value={form.websiteUrl}
                      onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
                      placeholder="https://threadlinestudio.in"
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      GSTIN / Tax ID
                    </label>
                    <input
                      type="text"
                      value={form.gstin}
                      onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Currency Symbol &amp; Billing Tax Rate (%)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={4}
                        value={form.currencySymbol}
                        onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                        className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={form.taxRate}
                        onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
                        className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#263445] mb-1">
                      Low Stock Threshold
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={form.lowStockThreshold}
                      onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })}
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    />
                  </div>
                </div>
              </fieldset>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Updating...' : 'Update Profile'}</span>
                  </button>
                </div>
              )}
            </form>
          )}

          {/* 2. PRINTER SETTINGS */}
          {activeSection === 'printer' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#173B57]">2. Printer Hardware &amp; Queue Settings</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Real-time USB, LAN TCP 9100, OS Spooler ({platform}{spoolerAvailable ? ' active' : ''}), Serial &amp; Bluetooth thermal/label printer control
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2 py-1 text-[11px] font-medium text-[#173B57] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoMonitor}
                      onChange={(e) => setAutoMonitor(e.target.checked)}
                      className="h-3 w-3 rounded text-[#2878B5]"
                    />
                    <Activity className="h-3 w-3 text-[#2878B5]" />
                    <span>Live Monitor</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void scanPrinters()}
                    disabled={scanningPrinters}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-xs font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningPrinters ? 'animate-spin' : ''}`} />
                    <span>Detect Printers</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePairUsb()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <Usb className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Pair USB</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePairSerial()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <Wifi className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Pair Serial</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePairBluetooth()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <Bluetooth className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Pair Bluetooth</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
                {printerNotice && (
                  <div className="rounded-lg border border-[#C7DFF2] bg-[#EAF3FA] px-3 py-1.5 text-xs font-medium text-[#173B57]">
                    {printerNotice}
                  </div>
                )}

                {/* Detected & Saved Printers Strip */}
                <div className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#173B57]">
                      Detected &amp; Registered Printers ({detectedPrinters.length})
                    </span>
                    <span className="text-[10px] text-[#5A6B7F]">
                      Local USB &amp; LAN 9100 printers operate offline without internet access
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {detectedPrinters.map((dev) => {
                      const isSaved = form.printerConfig.savedPrinters.some((p) => p.id === dev.id);
                      const isBillingAssigned = form.printerConfig.billingPrinter.deviceId === dev.id;
                      const isLabelAssigned = form.printerConfig.labelPrinter.deviceId === dev.id;
                      return (
                        <div
                          key={dev.id}
                          className="rounded-lg border border-[#DCE3EC] bg-white p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#173B57] truncate">
                                  {dev.name}
                                </div>
                                <div className="text-[10px] text-[#5A6B7F] truncate">
                                  {dev.connectionType} · {dev.model}
                                </div>
                              </div>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${statusBadgeClass(dev.status)}`}
                              >
                                {dev.status}
                                {typeof dev.latencyMs === 'number' && dev.latencyMs > 0 ? ` · ${dev.latencyMs}ms` : ''}
                              </span>
                            </div>

                            <div className="text-[10px] font-mono text-[#5A6B7F] truncate">
                              {dev.details}
                            </div>

                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {dev.capabilities.escPos && (
                                <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 text-[9px] font-semibold text-[#173B57]">
                                  ESC/POS
                                </span>
                              )}
                              {dev.capabilities.tspl && (
                                <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 text-[9px] font-semibold text-[#173B57]">
                                  TSPL
                                </span>
                              )}
                              {dev.capabilities.zpl && (
                                <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 text-[9px] font-semibold text-[#173B57]">
                                  ZPL
                                </span>
                              )}
                              {dev.capabilities.autoCut && (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
                                  Auto-Cut
                                </span>
                              )}
                              {isBillingAssigned && (
                                <span className="rounded bg-[#2878B5] px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                  Billing Default
                                </span>
                              )}
                              {isLabelAssigned && (
                                <span className="rounded bg-[#173B57] px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                  Label Default
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1 pt-1.5 border-t border-[#EEF2F6]">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={testingDeviceId === dev.id}
                                onClick={() => void handleTestPrinter(dev)}
                                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-[#DCE3EC] px-1.5 py-0.5 text-[10px] font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
                              >
                                <RefreshCw className={`h-2.5 w-2.5 ${testingDeviceId === dev.id ? 'animate-spin' : ''}`} />
                                <span>{dev.status === 'Disconnected' || dev.status === 'Offline' ? 'Reconnect' : 'Test Link'}</span>
                              </button>
                              {dev.transport !== 'browser_dialog' && dev.status !== 'Disconnected' && (
                                <button
                                  type="button"
                                  onClick={() => void handleDisconnectPrinter(dev)}
                                  className="inline-flex items-center gap-1 rounded border border-[#DCE3EC] px-1.5 py-0.5 text-[10px] font-medium text-[#5A6B7F] hover:bg-red-50 hover:text-red-600"
                                  title="Disconnect printer"
                                >
                                  <Power className="h-2.5 w-2.5" />
                                  <span>Disconnect</span>
                                </button>
                              )}
                              {canModify && isSaved && (
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveSavedPrinter(dev.id)}
                                  className="rounded border border-[#DCE3EC] p-1 text-[#5A6B7F] hover:bg-red-50 hover:text-red-600"
                                  title="Remove saved printer"
                                  aria-label={`Remove ${dev.name}`}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canModify}
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    printerConfig: {
                                      ...prev.printerConfig,
                                      billingPrinter: {
                                        ...prev.printerConfig.billingPrinter,
                                        deviceId: dev.id,
                                        printerName: dev.name,
                                        connectionType: dev.connectionType,
                                        addressOrPort: dev.addressOrPort || dev.queueName || dev.details,
                                      },
                                    },
                                  }))
                                }
                                className="flex-1 rounded border border-[#DCE3EC] px-2 py-0.5 text-[10px] font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
                              >
                                Use for Billing
                              </button>
                              <button
                                type="button"
                                disabled={!canModify}
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    printerConfig: {
                                      ...prev.printerConfig,
                                      labelPrinter: {
                                        ...prev.printerConfig.labelPrinter,
                                        deviceId: dev.id,
                                        printerName: dev.name,
                                        connectionType: dev.connectionType,
                                        addressOrPort: dev.addressOrPort || dev.queueName || dev.details,
                                      },
                                    },
                                  }))
                                }
                                className="flex-1 rounded border border-[#DCE3EC] px-2 py-0.5 text-[10px] font-semibold text-[#173B57] hover:bg-[#EAF3FA]"
                              >
                                Use for Labels
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Wired/Wireless/Network Printer */}
                  {canModify && (
                    <form
                      onSubmit={(e) => void handleAddManualPrinter(e)}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#DCE3EC]"
                    >
                      <input
                        type="text"
                        value={newPrinterName}
                        onChange={(e) => setNewPrinterName(e.target.value)}
                        placeholder="Add printer name (e.g. Epson TM-T82 WiFi / TSC TE244)"
                        className="sm:col-span-4 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                      <select
                        value={newPrinterConn}
                        onChange={(e) => setNewPrinterConn(e.target.value as PrinterConnectionType)}
                        className="sm:col-span-3 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-xs text-[#263445]"
                      >
                        <option value="Network / Wireless">Network / Wireless (TCP 9100)</option>
                        <option value="USB / Wired">USB / Wired</option>
                        <option value="Bluetooth">Bluetooth</option>
                        <option value="System Print Dialog">System Print Dialog</option>
                      </select>
                      <input
                        type="text"
                        value={newPrinterAddr}
                        onChange={(e) => setNewPrinterAddr(e.target.value)}
                        placeholder="IP:Port (e.g. 192.168.1.80:9100)"
                        className="sm:col-span-2 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                      <select
                        value={newPrinterRole}
                        onChange={(e) =>
                          setNewPrinterRole(e.target.value as 'billing' | 'label' | 'both')
                        }
                        className="sm:col-span-2 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-xs text-[#263445]"
                      >
                        <option value="both">Both Roles</option>
                        <option value="billing">Billing Only</option>
                        <option value="label">Labels Only</option>
                      </select>
                      <button
                        type="submit"
                        className="sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#2878B5] px-2 py-1 text-xs font-semibold text-white hover:bg-[#1f6397]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                  )}
                </div>

                {/* Billing Printer & Label Printer Configuration Cards */}
                <fieldset
                  disabled={!canModify}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-3 disabled:opacity-75"
                >
                  {/* Billing Printer */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-[#173B57]">Billing Receipt Printer (ESC/POS)</h4>
                        <p className="text-[10px] text-[#5A6B7F]">Default printer for checkout receipts &amp; reprints</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void triggerTestPrint('billing')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Test Billing Print</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Printer Name
                          </label>
                          <input
                            type="text"
                            value={form.printerConfig.billingPrinter.printerName}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    printerName: e.target.value,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Address / Port / Queue
                          </label>
                          <input
                            type="text"
                            value={form.printerConfig.billingPrinter.addressOrPort || ''}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    addressOrPort: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder="192.168.1.80:9100 or CUPS queue"
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs font-mono text-[#263445]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Printer Type
                          </label>
                          <select
                            value={form.printerConfig.billingPrinter.connectionType}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    connectionType: e.target.value as PrinterConnectionType,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1.5 text-xs text-[#263445]"
                          >
                            <option value="System Print Dialog">System Print Dialog</option>
                            <option value="USB / Wired">USB / Wired</option>
                            <option value="Network / Wireless">Network / Wireless</option>
                            <option value="Bluetooth">Bluetooth</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Paper Width
                          </label>
                          <select
                            value={form.printerConfig.billingPrinter.paperWidth}
                            onChange={(e) => {
                              const w = e.target.value === '58mm' ? '58mm' : '80mm';
                              setForm((prev) => ({
                                ...prev,
                                printerWidth: w,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    paperWidth: w,
                                  },
                                },
                              }));
                            }}
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1.5 text-xs text-[#263445]"
                          >
                            <option value="80mm">80mm Thermal</option>
                            <option value="58mm">58mm Thermal</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Copies
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={form.printerConfig.billingPrinter.copies}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    copies: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Print Density
                          </label>
                          <select
                            value={form.printerConfig.billingPrinter.printDensity || 'normal'}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    printDensity: e.target.value as PrinterDensity,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs text-[#263445]"
                          >
                            <option value="light">Light</option>
                            <option value="normal">Normal</option>
                            <option value="dark">Dark</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Margins
                          </label>
                          <select
                            value={form.printerConfig.billingPrinter.marginPreset || 'compact'}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    marginPreset: e.target.value as PrinterMarginPreset,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs text-[#263445]"
                          >
                            <option value="compact">Compact</option>
                            <option value="normal">Normal</option>
                            <option value="wide">Wide</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.billingPrinter.isDefault}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    isDefault: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Default Billing Printer</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.billingPrinter.autoPrintOnCheckout}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    autoPrintOnCheckout: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Auto-Print on Checkout</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.billingPrinter.escPosEnabled !== false}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    escPosEnabled: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>ESC/POS Direct Commands</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.billingPrinter.autoCut !== false}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  billingPrinter: {
                                    ...prev.printerConfig.billingPrinter,
                                    autoCut: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Auto-Cut Paper</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Label Printer */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-[#173B57]">Barcode &amp; Label Printer (TSPL / ZPL)</h4>
                        <p className="text-[10px] text-[#5A6B7F]">Default printer for garment tags &amp; barcode labels</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void triggerTestPrint('label')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Test Label Print</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Printer Name
                          </label>
                          <input
                            type="text"
                            value={form.printerConfig.labelPrinter.printerName}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    printerName: e.target.value,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Address / Port / Queue
                          </label>
                          <input
                            type="text"
                            value={form.printerConfig.labelPrinter.addressOrPort || ''}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    addressOrPort: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder="192.168.1.90:9100 or USB queue"
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs font-mono text-[#263445]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Printer Type
                          </label>
                          <select
                            value={form.printerConfig.labelPrinter.connectionType}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    connectionType: e.target.value as PrinterConnectionType,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1.5 text-xs text-[#263445]"
                          >
                            <option value="System Print Dialog">System Print Dialog</option>
                            <option value="USB / Wired">USB / Wired</option>
                            <option value="Network / Wireless">Network / Wireless</option>
                            <option value="Bluetooth">Bluetooth</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Label Type
                          </label>
                          <select
                            value={form.printerConfig.labelPrinter.labelType}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    labelType: e.target.value as LabelTemplateType,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1.5 text-xs text-[#263445]"
                          >
                            {LABEL_TYPES.map((lt) => (
                              <option key={lt} value={lt}>
                                {lt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Command Language
                          </label>
                          <select
                            value={form.printerConfig.labelPrinter.barcodeFormat || 'System Sheet'}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    barcodeFormat: e.target.value as LabelCommandProtocol,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1.5 text-xs text-[#263445]"
                          >
                            <option value="System Sheet">System Sheet (SVG)</option>
                            <option value="TSPL">TSPL (TSC / Xprinter)</option>
                            <option value="ZPL">ZPL (Zebra)</option>
                            <option value="ESC/POS">ESC/POS Thermal</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Default Copies
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={form.printerConfig.labelPrinter.copiesPerLabel}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    copiesPerLabel: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Print Density
                          </label>
                          <select
                            value={form.printerConfig.labelPrinter.printDensity || 'normal'}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    printDensity: e.target.value as PrinterDensity,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs text-[#263445]"
                          >
                            <option value="light">Light</option>
                            <option value="normal">Normal</option>
                            <option value="dark">Dark</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Margins
                          </label>
                          <select
                            value={form.printerConfig.labelPrinter.marginPreset || 'compact'}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    marginPreset: e.target.value as PrinterMarginPreset,
                                  },
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs text-[#263445]"
                          >
                            <option value="compact">Compact</option>
                            <option value="normal">Normal</option>
                            <option value="wide">Wide</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <label className="flex items-center gap-1.5 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.labelPrinter.isDefault}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    isDefault: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Default Label</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.labelPrinter.showShopNameOnLabel}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    showShopNameOnLabel: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Shop Name</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-[#263445] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.printerConfig.labelPrinter.showPriceOnLabel}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                printerConfig: {
                                  ...prev.printerConfig,
                                  labelPrinter: {
                                    ...prev.printerConfig.labelPrinter,
                                    showPriceOnLabel: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>Show Price</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </fieldset>

                {/* Live Print Queue Monitor */}
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-1.5">
                    <div>
                      <h4 className="text-xs font-bold text-[#173B57]">
                        Real-Time Print Queue ({printJobs.length})
                      </h4>
                      <p className="text-[10px] text-[#5A6B7F]">
                        Tracks receipt &amp; label jobs, enforces duplicate print suppression, and enables instant retry on failure
                      </p>
                    </div>
                    {printJobs.some((j) => j.status === 'completed') && (
                      <button
                        type="button"
                        onClick={clearCompletedJobs}
                        className="rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                      >
                        Clear Completed
                      </button>
                    )}
                  </div>

                  {printJobs.length === 0 ? (
                    <div className="py-3 text-center text-xs text-[#5A6B7F]">
                      No print jobs queued in this session yet. Use Test Billing Print or checkout from POS to monitor live jobs.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EEF2F6]">
                      {printJobs.slice(0, 8).map((job) => (
                        <div key={job.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#173B57] truncate">{job.title}</div>
                            <div className="text-[10px] text-[#5A6B7F] truncate">
                              {job.printerName} · {job.transportUsed || job.connectionType} · Attempt #{job.attempts}
                              {job.errorMessage ? ` · ${job.errorMessage}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                job.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : job.status === 'failed'
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-sky-50 text-[#2878B5]'
                              }`}
                            >
                              {job.status}
                            </span>
                            {job.status === 'failed' && (
                              <button
                                type="button"
                                onClick={() => void retryJob(job.id)}
                                className="rounded border border-[#2878B5] bg-[#EAF3FA] px-2 py-0.5 text-[10px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                              >
                                Retry
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => dismissJob(job.id)}
                              className="text-[#5A6B7F] hover:text-red-600"
                              title="Dismiss job"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistSettings('Printer settings saved.')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Updating...' : 'Update Printer Settings'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 3. THEMES & APPEARANCE */}
          {activeSection === 'themes' && (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Header Bar */}
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
                <div>
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-[var(--theme-accent,#2878B5)]" />
                    <h3 className="text-sm font-bold text-[#173B57]">3. Themes &amp; Appearance Settings</h3>
                    {(form.themeId !== settings.themeId || form.fontId !== settings.fontId) && (
                      <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-semibold">
                        Previewing Unsaved Changes
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#5A6B7F] mt-0.5">
                    Customize the global color palette and typography across POS billing, dashboard, navigation, tables, and receipts.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {(form.themeId !== settings.themeId || form.fontId !== settings.fontId) && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          themeId: settings.themeId,
                          fontId: settings.fontId,
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#263445] hover:bg-[#EAF3FA]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Revert Preview</span>
                    </button>
                  )}

                  {/* Sub-tab Switcher */}
                  <div className="flex items-center rounded-lg border border-[#DCE3EC] p-0.5 bg-[#F5F7FA]">
                    <button
                      type="button"
                      onClick={() => setAppearanceSubTab('themes')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                        appearanceSubTab === 'themes'
                          ? 'bg-white text-[#173B57] shadow-xs'
                          : 'text-[#5A6B7F] hover:text-[#173B57]'
                      }`}
                    >
                      <Palette className="h-3.5 w-3.5" />
                      <span>Themes ({THEME_PRESETS.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppearanceSubTab('typography')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                        appearanceSubTab === 'typography'
                          ? 'bg-white text-[#173B57] shadow-xs'
                          : 'text-[#5A6B7F] hover:text-[#173B57]'
                      }`}
                    >
                      <Type className="h-3.5 w-3.5" />
                      <span>Typography ({FONT_PRESETS.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppearanceSubTab('preview')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                        appearanceSubTab === 'preview'
                          ? 'bg-white text-[#173B57] shadow-xs'
                          : 'text-[#5A6B7F] hover:text-[#173B57]'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Live Sandbox</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Sub-tab 1: Application Themes */}
              {appearanceSubTab === 'themes' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Category Filter Pills */}
                  <div className="shrink-0 border-b border-[#DCE3EC] bg-[#FAFBFD] px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[11px] font-semibold text-[#5A6B7F] uppercase tracking-wider mr-1">
                        Category:
                      </span>
                      {[
                        'All',
                        'Modern & Corporate',
                        'Luxury & Boutique',
                        'Heritage & Artisanal',
                        'Minimalist & Tech',
                      ].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setThemeCategoryFilter(cat)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            themeCategoryFilter === cat
                              ? 'bg-[#173B57] text-white shadow-xs'
                              : 'bg-white border border-[#DCE3EC] text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#5A6B7F] shrink-0">
                      Active: <strong className="text-[#173B57]">{getThemePreset(form.themeId).name}</strong>
                    </span>
                  </div>

                  {/* Themes Grid */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 content-start">
                    {THEME_PRESETS.filter(
                      (theme) =>
                        themeCategoryFilter === 'All' || theme.category === themeCategoryFilter
                    ).map((theme) => {
                      const selected = form.themeId === theme.id;
                      return (
                        <div
                          key={theme.id}
                          onClick={() => {
                            if (canModify) {
                              setForm((prev) => ({ ...prev, themeId: theme.id }));
                            }
                          }}
                          className={`rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                            selected
                              ? 'border-[#2878B5] ring-2 ring-[#2878B5]/25 bg-white shadow-sm'
                              : 'border-[#DCE3EC] bg-white hover:border-[#2878B5]/60 hover:shadow-xs'
                          }`}
                        >
                          {/* Miniature Live UI Preview Mockup */}
                          <div
                            className="rounded-lg border overflow-hidden shadow-xs"
                            style={{ backgroundColor: theme.bg, borderColor: theme.border }}
                          >
                            {/* App Header simulation */}
                            <div
                              className="px-2.5 py-1.5 flex items-center justify-between"
                              style={{ backgroundColor: theme.primary, color: '#ffffff' }}
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: theme.accent }}
                                />
                                <span className="text-[10px] font-bold tracking-tight">
                                  {form.shopName || 'Store Navigation'}
                                </span>
                              </div>
                              <span
                                className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                                style={{ backgroundColor: theme.accent, color: '#ffffff' }}
                              >
                                POS Counter
                              </span>
                            </div>

                            {/* Body & Table simulation */}
                            <div className="p-2.5 space-y-1.5">
                              <div
                                className="rounded px-2 py-1 text-[10px] font-semibold flex items-center justify-between"
                                style={{
                                  backgroundColor: theme.surfaceTint,
                                  color: theme.primary,
                                  borderColor: theme.surfaceTintBorder,
                                }}
                              >
                                <span>Linen Shirt · Navy / L</span>
                                <span className="font-mono">₹1,850</span>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span className="text-[10px]" style={{ color: theme.muted }}>
                                  Subtotal &amp; Tax Active
                                </span>
                                <span
                                  className="rounded px-2 py-0.5 text-[10px] font-bold text-white shadow-xs"
                                  style={{ backgroundColor: theme.accent }}
                                >
                                  Complete Bill
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Theme Details & Swatches */}
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <h4 className="text-xs font-bold text-[#173B57]">{theme.name}</h4>
                                  <span className="rounded px-1.5 py-0.5 text-[9px] font-medium bg-[#F0F4F8] text-[#5A6B7F]">
                                    {theme.category}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#5A6B7F] leading-snug mt-0.5">
                                  {theme.subtitle}
                                </p>
                              </div>
                              {selected && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#2878B5] px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                                  <Check className="h-3 w-3" />
                                  <span>Selected</span>
                                </span>
                              )}
                            </div>

                            {/* Swatches Bar */}
                            <div className="flex items-center justify-between pt-1 border-t border-[#EEF2F6]">
                              <div className="flex items-center gap-1.5">
                                {[
                                  { label: 'Primary', color: theme.primary },
                                  { label: 'Primary Dark', color: theme.primaryDark },
                                  { label: 'Accent', color: theme.accent },
                                  { label: 'Surface', color: theme.surfaceTint },
                                  { label: 'Background', color: theme.bg },
                                ].map((swatch, i) => (
                                  <span
                                    key={i}
                                    className="h-4 w-4 rounded-full border border-black/15 shadow-xs"
                                    style={{ backgroundColor: swatch.color }}
                                    title={`${swatch.label}: ${swatch.color}`}
                                  />
                                ))}
                              </div>
                              <button
                                type="button"
                                disabled={!canModify}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setForm((prev) => ({ ...prev, themeId: theme.id }));
                                }}
                                className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  selected
                                    ? 'bg-[#EAF3FA] text-[#2878B5]'
                                    : 'border border-[#DCE3EC] text-[#263445] hover:bg-[#EAF3FA]'
                                }`}
                              >
                                {selected ? 'Active' : 'Apply Theme'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sub-tab 2: Typography & Fonts */}
              {appearanceSubTab === 'typography' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Category Filter Pills & Custom Specimen Input */}
                  <div className="shrink-0 border-b border-[#DCE3EC] bg-[#FAFBFD] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-[11px] font-semibold text-[#5A6B7F] uppercase tracking-wider mr-1">
                          Font Style:
                        </span>
                        {[
                          'All',
                          'Geometric Sans',
                          'Neo-Grotesque',
                          'Humanist',
                          'Contemporary Studio',
                          'High-Density',
                        ].map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setFontCategoryFilter(cat)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                              fontCategoryFilter === cat
                                ? 'bg-[#173B57] text-white shadow-xs'
                                : 'bg-white border border-[#DCE3EC] text-[#5A6B7F] hover:bg-[#EAF3FA] hover:text-[#173B57]'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] text-[#5A6B7F]">
                        Active Font: <strong className="text-[#173B57]">{getFontPreset(form.fontId).name}</strong>
                      </span>
                    </div>

                    {/* Custom Specimen Tester */}
                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={customFontSample}
                          onChange={(e) => setCustomFontSample(e.target.value)}
                          placeholder="Type custom text to preview across all 12 fonts (e.g. ThreadLine Retail · Linen Oxford Shirt ₹1,850.00)..."
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-[#263445] placeholder-[#94A3B8] focus:border-[#2878B5] focus:outline-none"
                        />
                      </div>
                      {customFontSample && (
                        <button
                          type="button"
                          onClick={() => setCustomFontSample('')}
                          className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5A6B7F] hover:bg-[#F5F7FA]"
                        >
                          Clear Specimen
                        </button>
                      )}
                      <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#5A6B7F]">
                        <span>Try:</span>
                        <button
                          type="button"
                          onClick={() => setCustomFontSample('ThreadLine Retail Boutique')}
                          className="rounded border border-[#DCE3EC] bg-white px-1.5 py-0.5 text-[10px] hover:bg-[#EAF3FA]"
                        >
                          Store Brand
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomFontSample('QTY 3 · NET TOTAL ₹4,850.00')}
                          className="rounded border border-[#DCE3EC] bg-white px-1.5 py-0.5 text-[10px] hover:bg-[#EAF3FA]"
                        >
                          POS Price
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Fonts Grid */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 content-start">
                    {FONT_PRESETS.filter(
                      (font) =>
                        fontCategoryFilter === 'All' || font.category === fontCategoryFilter
                    ).map((font) => {
                      const selected = form.fontId === font.id;
                      return (
                        <div
                          key={font.id}
                          onClick={() => {
                            if (canModify) {
                              setForm((prev) => ({ ...prev, fontId: font.id }));
                            }
                          }}
                          className={`rounded-xl border p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                            selected
                              ? 'border-[#2878B5] ring-2 ring-[#2878B5]/25 bg-white shadow-sm'
                              : 'border-[#DCE3EC] bg-white hover:border-[#2878B5]/60 hover:shadow-xs'
                          }`}
                        >
                          {/* Font Header */}
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <h4
                                    className="text-sm font-bold text-[#173B57]"
                                    style={{ fontFamily: font.fontFamily }}
                                  >
                                    {font.name}
                                  </h4>
                                  <span className="rounded px-1.5 py-0.5 text-[9px] font-medium bg-[#F0F4F8] text-[#5A6B7F]">
                                    {font.category}
                                  </span>
                                </div>
                                <p className="text-[10px] text-[#8C9AA8] mt-0.5">
                                  {font.designer}
                                </p>
                              </div>
                              {selected && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#2878B5] px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                                  <Check className="h-3 w-3" />
                                  <span>Selected</span>
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#5A6B7F] leading-snug mt-1.5">
                              {font.description}
                            </p>
                          </div>

                          {/* Live Specimen Preview Box */}
                          <div
                            className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2 select-text"
                            style={{ fontFamily: font.fontFamily }}
                          >
                            {/* Headline Specimen */}
                            <div className="text-base font-bold text-[#0F172A] leading-tight">
                              {customFontSample || font.sampleHeadline}
                            </div>

                            {/* Alphabet & Number Specimen */}
                            <div className="text-xs text-[#475569] tracking-wide font-medium">
                              ABCDEFGHIJKLMNOPQRSTUVWXYZ
                              <br />
                              abcdefghijklmnopqrstuvwxyz 0123456789
                              <span className="text-[#94A3B8] ml-2">₹ $ € % &amp; #</span>
                            </div>

                            {/* Retail POS snippet specimen */}
                            <div className="pt-1.5 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
                              <span className="font-medium text-[#1E293B]">
                                {font.sampleBody}
                              </span>
                              <span className="shrink-0 font-bold text-[#2878B5] font-mono ml-2">
                                ₹1,850.00
                              </span>
                            </div>
                          </div>

                          {/* Metadata & Apply Button */}
                          <div className="pt-2 border-t border-[#EEF2F6] flex items-center justify-between gap-2">
                            <div className="text-[10px] text-[#5A6B7F] truncate" title={font.bestFor}>
                              <strong className="text-[#173B57]">Best for:</strong> {font.bestFor}
                            </div>
                            <button
                              type="button"
                              disabled={!canModify}
                              onClick={(e) => {
                                e.stopPropagation();
                                setForm((prev) => ({ ...prev, fontId: font.id }));
                              }}
                              className={`rounded px-2.5 py-1 text-[11px] font-semibold shrink-0 transition-colors ${
                                selected
                                  ? 'bg-[#EAF3FA] text-[#2878B5]'
                                  : 'border border-[#DCE3EC] text-[#263445] hover:bg-[#EAF3FA]'
                              }`}
                            >
                              {selected ? 'Active' : 'Apply Font'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sub-tab 3: Live Store Sandbox */}
              {appearanceSubTab === 'preview' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                  {/* Quick Switcher Controls */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-[#173B57]">Theme:</label>
                        <select
                          value={form.themeId}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, themeId: e.target.value as any }))
                          }
                          className="rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-xs font-medium text-[#263445] focus:outline-none"
                        >
                          {THEME_PRESETS.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.category})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-[#173B57]">Typography:</label>
                        <select
                          value={form.fontId}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, fontId: e.target.value as any }))
                          }
                          className="rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-xs font-medium text-[#263445] focus:outline-none"
                        >
                          {FONT_PRESETS.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.category})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="text-xs text-[#5A6B7F]">
                      Simulating:{' '}
                      <strong className="text-[#173B57]">{getThemePreset(form.themeId).name}</strong> +{' '}
                      <strong className="text-[#173B57]">{getFontPreset(form.fontId).name}</strong>
                    </div>
                  </div>

                  {/* Sandbox Preview: App Navigation Header */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white overflow-hidden shadow-xs">
                    <div className="border-b border-[#DCE3EC] bg-[#FAFBFD] px-3.5 py-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#173B57]">
                        Simulation A: Global Navigation Header
                      </span>
                      <span className="text-[11px] text-[#5A6B7F]">
                        Uses Primary &amp; Accent theme tokens
                      </span>
                    </div>
                    <div
                      className="px-4 py-2.5 flex items-center justify-between text-white"
                      style={{ backgroundColor: getThemePreset(form.themeId).primary }}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="h-8 w-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-xs"
                          style={{
                            backgroundColor: getThemePreset(form.themeId).accent,
                            color: '#ffffff',
                          }}
                        >
                          TL
                        </div>
                        <div>
                          <div className="text-sm font-bold tracking-tight">
                            {form.shopName || 'ThreadLine Retail Studio'}
                          </div>
                          <div className="text-[10px] opacity-80">
                            Counter 01 · POS Terminal Online
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-md px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: getThemePreset(form.themeId).accent,
                            color: '#ffffff',
                          }}
                        >
                          Billing POS (F1)
                        </span>
                        <span className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90">
                          Inventory (F2)
                        </span>
                        <span className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90">
                          Reports (F7)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Sandbox Preview: POS Checkout Cart Terminal */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white overflow-hidden shadow-xs">
                    <div className="border-b border-[#DCE3EC] bg-[#FAFBFD] px-3.5 py-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#173B57]">
                        Simulation B: POS Checkout Counter &amp; Line Items
                      </span>
                      <span className="text-[11px] text-[#5A6B7F]">
                        Uses font-family, surface tints &amp; button accents
                      </span>
                    </div>

                    <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Left: Cart Items Table */}
                      <div className="lg:col-span-8 space-y-3">
                        <div className="rounded-lg border border-[#DCE3EC] overflow-hidden">
                          <table className="w-full text-left text-xs">
                            <thead
                              style={{
                                backgroundColor: getThemePreset(form.themeId).surfaceTint,
                                color: getThemePreset(form.themeId).primary,
                              }}
                            >
                              <tr className="border-b border-[#DCE3EC]">
                                <th className="px-3 py-2 font-bold">Item Description</th>
                                <th className="px-3 py-2 font-bold text-center">HSN</th>
                                <th className="px-3 py-2 font-bold text-center">Qty</th>
                                <th className="px-3 py-2 font-bold text-right">Price</th>
                                <th className="px-3 py-2 font-bold text-right">Line Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0]">
                              <tr>
                                <td className="px-3 py-2 font-semibold text-[#1E293B]">
                                  Pure Linen Oxford Shirt · Navy / 42
                                </td>
                                <td className="px-3 py-2 text-center text-[#64748B] font-mono">6205</td>
                                <td className="px-3 py-2 text-center font-bold">1</td>
                                <td className="px-3 py-2 text-right font-mono">₹1,850.00</td>
                                <td className="px-3 py-2 text-right font-bold font-mono text-[#1E293B]">
                                  ₹1,850.00
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3 py-2 font-semibold text-[#1E293B]">
                                  Cotton Chino Trouser · Khaki / 34
                                </td>
                                <td className="px-3 py-2 text-center text-[#64748B] font-mono">6203</td>
                                <td className="px-3 py-2 text-center font-bold">2</td>
                                <td className="px-3 py-2 text-right font-mono">₹1,200.00</td>
                                <td className="px-3 py-2 text-right font-bold font-mono text-[#1E293B]">
                                  ₹2,400.00
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        <div className="flex items-center justify-between text-xs text-[#5A6B7F]">
                          <span>Customer: <strong>Ananya Krishnan (+91 98401 12233)</strong></span>
                          <span>Items in Cart: <strong>2 lines (3 pcs)</strong></span>
                        </div>
                      </div>

                      {/* Right: Cart Summary Box */}
                      <div
                        className="lg:col-span-4 rounded-xl border p-4 space-y-3 flex flex-col justify-between"
                        style={{
                          backgroundColor: getThemePreset(form.themeId).bg,
                          borderColor: getThemePreset(form.themeId).border,
                        }}
                      >
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between text-[#64748B]">
                            <span>Subtotal:</span>
                            <span className="font-mono">₹4,250.00</span>
                          </div>
                          <div className="flex justify-between text-[#64748B]">
                            <span>CGST (2.5%):</span>
                            <span className="font-mono">₹106.25</span>
                          </div>
                          <div className="flex justify-between text-[#64748B]">
                            <span>SGST (2.5%):</span>
                            <span className="font-mono">₹106.25</span>
                          </div>
                          <div className="border-t border-[#DCE3EC] pt-2 flex justify-between text-sm font-bold text-[#0F172A]">
                            <span>Total Payable:</span>
                            <span
                              className="font-mono text-base"
                              style={{ color: getThemePreset(form.themeId).accent }}
                            >
                              ₹4,462.50
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 space-y-1.5">
                          <button
                            type="button"
                            className="w-full rounded-lg py-2 text-xs font-bold text-white shadow-xs"
                            style={{ backgroundColor: getThemePreset(form.themeId).accent }}
                          >
                            Complete Checkout (F12)
                          </button>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              className="rounded-lg border border-[#DCE3EC] bg-white py-1.5 text-xs font-semibold text-[#1E293B]"
                            >
                              UPI / QR
                            </button>
                            <button
                              type="button"
                              className="rounded-lg border border-[#DCE3EC] bg-white py-1.5 text-xs font-semibold text-[#1E293B]"
                            >
                              Cash
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Sticky Action Bar */}
              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#5A6B7F]">Current Selection:</span>
                    <span className="rounded-md bg-white border border-[#DCE3EC] px-2 py-0.5 font-bold text-[#173B57]">
                      {getThemePreset(form.themeId).name}
                    </span>
                    <span className="text-[#8C9AA8]">+</span>
                    <span className="rounded-md bg-white border border-[#DCE3EC] px-2 py-0.5 font-bold text-[#173B57]">
                      {getFontPreset(form.fontId).name}
                    </span>
                    {(form.themeId !== settings.themeId || form.fontId !== settings.fontId) && (
                      <span className="text-[11px] text-amber-700 font-semibold ml-1">
                        (Unsaved changes active)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {(form.themeId !== settings.themeId || form.fontId !== settings.fontId) && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            themeId: settings.themeId,
                            fontId: settings.fontId,
                          }))
                        }
                        className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#5A6B7F] hover:bg-[#EAF3FA]"
                      >
                        Reset to Saved
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        persistSettings('Application theme and typography updated globally across all pages.')
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60 shadow-xs"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{saving ? 'Applying Globally...' : 'Apply & Save Appearance'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. RECEIPT SETTINGS */}
          {activeSection === 'receipt' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5">
                <h3 className="text-sm font-bold text-[#173B57]">4. Receipt Settings &amp; Live Preview</h3>
                <p className="text-[11px] text-[#5A6B7F]">
                  Toggle receipt header fields, footer note, and invoice table columns with instant live preview
                </p>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                {/* Left Configuration Controls */}
                <fieldset
                  disabled={!canModify}
                  className="lg:col-span-6 overflow-y-auto p-4 space-y-4 border-b lg:border-b-0 lg:border-r border-[#DCE3EC] disabled:opacity-75"
                >
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                      Header &amp; Contact Sections
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['showLogo', 'Show Shop Logo'],
                          ['showAddress', 'Show Shop Address'],
                          ['showPhone', 'Show Phone Numbers'],
                          ['showGstDetails', 'Show GST Details'],
                          ['showInstagram', 'Show Instagram ID'],
                          ['showWhatsapp', 'Show WhatsApp Number'],
                          ['showWebsite', 'Show Website URL'],
                          ['showFooter', 'Show Billing Footer'],
                        ] as const
                      ).map(([field, label]) => (
                        <label
                          key={field}
                          className="flex items-center gap-2 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-2 text-xs text-[#263445] cursor-pointer hover:bg-[#EAF3FA]/60"
                        >
                          <input
                            type="checkbox"
                            checked={form.receiptConfig[field]}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                receiptConfig: {
                                  ...prev.receiptConfig,
                                  [field]: e.target.checked,
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                      Receipt Table Columns
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['serialNumber', 'Serial Number (#)'],
                          ['itemName', 'Item Name'],
                          ['category', 'Category'],
                          ['rate', 'Rate'],
                          ['quantity', 'Quantity'],
                          ['gstCalculation', 'GST Calculation'],
                          ['amount', 'Amount'],
                        ] as const
                      ).map(([colKey, label]) => (
                        <label
                          key={colKey}
                          className="flex items-center gap-2 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-2 text-xs text-[#263445] cursor-pointer hover:bg-[#EAF3FA]/60"
                        >
                          <input
                            type="checkbox"
                            checked={form.receiptConfig.columns[colKey]}
                            onChange={() => toggleReceiptColumn(colKey)}
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#173B57] mb-1">
                      Footer Information
                    </label>
                    <textarea
                      rows={2}
                      value={form.receiptFooter}
                      onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                      placeholder="Thank you for shopping with us! Exchange within 7 days..."
                      className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none resize-none"
                    />
                  </div>
                </fieldset>

                {/* Right Live Receipt Preview */}
                <div className="lg:col-span-6 overflow-y-auto bg-[#F5F7FA] p-4 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between mb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#173B57]">
                      <Eye className="h-3.5 w-3.5 text-[#2878B5]" />
                      <span>Live Receipt Preview</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#5A6B7F]">
                      {form.printerConfig.billingPrinter.paperWidth}
                    </span>
                  </div>
                  <ReceiptDocument bill={createSamplePreviewBill()} settings={form} />
                </div>
              </div>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistSettings('Receipt customization updated for all future bills.')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Updating...' : 'Update'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 5. PAGE SETTINGS */}
          {activeSection === 'pages' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#173B57]">5. Page &amp; Dashboard Settings</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Control navigation visibility, default post-login landing page, and customize Dashboard cards
                  </p>
                </div>
                {canModify && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        pageConfig: {
                          ...prev.pageConfig,
                          dashboardCards: DEFAULT_DASHBOARD_CARDS.map((c) => ({ ...c })),
                        },
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore Default Cards</span>
                  </button>
                )}
              </div>

              <fieldset
                disabled={!canModify}
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 disabled:opacity-75"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-[#DCE3EC] bg-[#F5F7FA] p-3.5">
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#173B57]">Navigation &amp; Global Chrome</div>
                    <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.pageConfig.showNavbar}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            pageConfig: { ...prev.pageConfig, showNavbar: e.target.checked },
                          }))
                        }
                        className="h-3.5 w-3.5 rounded text-[#2878B5]"
                      />
                      <span>Show Top Navigation Bar</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.pageConfig.showFooter}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            pageConfig: { ...prev.pageConfig, showFooter: e.target.checked },
                          }))
                        }
                        className="h-3.5 w-3.5 rounded text-[#2878B5]"
                      />
                      <span>Show Global Footer</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.pageConfig.autoNavigateToDefault}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            pageConfig: {
                              ...prev.pageConfig,
                              autoNavigateToDefault: e.target.checked,
                            },
                          }))
                        }
                        className="h-3.5 w-3.5 rounded text-[#2878B5]"
                      />
                      <span>Auto-navigate to Default Landing Page on Login</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#173B57] mb-1">
                      Default Landing Page After Login
                    </label>
                    <select
                      value={form.pageConfig.defaultLandingPage}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          pageConfig: {
                            ...prev.pageConfig,
                            defaultLandingPage: e.target.value as ModuleKey,
                          },
                        }))
                      }
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                    >
                      {LANDING_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 text-[11px] text-[#5A6B7F]">
                      Automatically falls back to the user&apos;s first authorized module if they lack permission for the selected default page.
                    </p>
                  </div>
                </div>

                {/* Dashboard Menu Customization */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                      Dashboard Menu Cards (Show / Hide, Edit &amp; Rearrange)
                    </h4>
                    <span className="text-[11px] text-[#5A6B7F]">
                      {form.pageConfig.dashboardCards.filter((c) => c.visible).length} of{' '}
                      {form.pageConfig.dashboardCards.length} visible
                    </span>
                  </div>

                  <div className="space-y-2">
                    {form.pageConfig.dashboardCards.map((card, idx) => (
                      <div
                        key={card.key}
                        className={`rounded-xl border p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center ${
                          card.visible
                            ? 'border-[#DCE3EC] bg-white'
                            : 'border-[#DCE3EC]/60 bg-[#F5F7FA] opacity-75'
                        }`}
                      >
                        <div className="md:col-span-3 flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={card.visible}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                pageConfig: {
                                  ...prev.pageConfig,
                                  dashboardCards: prev.pageConfig.dashboardCards.map((c, i) =>
                                    i === idx ? { ...c, visible: e.target.checked } : c
                                  ),
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded text-[#2878B5]"
                            aria-label={`Toggle ${card.title}`}
                          />
                          <input
                            type="text"
                            value={card.title}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                pageConfig: {
                                  ...prev.pageConfig,
                                  dashboardCards: prev.pageConfig.dashboardCards.map((c, i) =>
                                    i === idx ? { ...c, title: e.target.value } : c
                                  ),
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-xs font-semibold text-[#173B57]"
                          />
                        </div>

                        <div className="md:col-span-6">
                          <input
                            type="text"
                            value={card.description}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                pageConfig: {
                                  ...prev.pageConfig,
                                  dashboardCards: prev.pageConfig.dashboardCards.map((c, i) =>
                                    i === idx ? { ...c, description: e.target.value } : c
                                  ),
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs text-[#263445]"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <input
                            type="text"
                            value={card.shortcutHint || ''}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                pageConfig: {
                                  ...prev.pageConfig,
                                  dashboardCards: prev.pageConfig.dashboardCards.map((c, i) =>
                                    i === idx ? { ...c, shortcutHint: e.target.value } : c
                                  ),
                                },
                              }))
                            }
                            placeholder="Badge hint"
                            className="w-full rounded-lg border border-[#DCE3EC] px-2 py-1 text-[11px] font-mono text-[#5A6B7F]"
                          />
                        </div>

                        <div className="md:col-span-1 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDashboardCard(idx, -1)}
                            className="rounded border border-[#DCE3EC] p-1 text-[#173B57] hover:bg-[#EAF3FA] disabled:opacity-35"
                            aria-label="Move card up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === form.pageConfig.dashboardCards.length - 1}
                            onClick={() => moveDashboardCard(idx, 1)}
                            className="rounded border border-[#DCE3EC] p-1 text-[#173B57] hover:bg-[#EAF3FA] disabled:opacity-35"
                            aria-label="Move card down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </fieldset>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistSettings('Page & dashboard layout settings updated.')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Updating...' : 'Update'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 6. SHORTCUT SETTINGS */}
          {activeSection === 'shortcuts' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#173B57]">6. Keyboard Shortcut Settings</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Click any shortcut box and press a key combination (e.g. Alt+B, Ctrl+Shift+P, F2) to assign
                  </p>
                </div>
                {canModify && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        shortcuts: DEFAULT_SHORTCUTS.map((s) => ({ ...s })),
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Defaults</span>
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                {shortcutConflicts.size > 0 && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Duplicate shortcut combination detected. Each active action must have a unique key combination.
                    </span>
                  </div>
                )}

                {(['Navigation', 'Billing & Carts', 'Actions'] as const).map((cat) => {
                  const items = form.shortcuts.filter((s) => s.category === cat);
                  return (
                    <div key={cat} className="space-y-2">
                      <h4 className="text-xs font-bold text-[#173B57] uppercase tracking-wider">
                        {cat}
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {items.map((shortcut) => {
                          const isConflicted = shortcutConflicts.has(shortcut.id);
                          const isCapturing = capturingId === shortcut.id;
                          return (
                            <div
                              key={shortcut.id}
                              className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                                isConflicted
                                  ? 'border-red-400 bg-red-50/60'
                                  : 'border-[#DCE3EC] bg-[#F5F7FA]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#263445] truncate">
                                  {shortcut.label}
                                </div>
                                {isConflicted && (
                                  <div className="text-[10px] font-semibold text-red-600">
                                    Duplicate key assignment
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="text"
                                  readOnly
                                  data-shortcut-recorder="true"
                                  disabled={!canModify}
                                  value={isCapturing ? 'Press keys...' : shortcut.combo || 'Unassigned'}
                                  onFocus={() => canModify && setCapturingId(shortcut.id)}
                                  onBlur={() => setCapturingId((cur) => (cur === shortcut.id ? null : cur))}
                                  onKeyDown={(e) => {
                                    if (!canModify) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (e.key === 'Backspace' || e.key === 'Delete') {
                                      setForm((prev) => ({
                                        ...prev,
                                        shortcuts: prev.shortcuts.map((s) =>
                                          s.id === shortcut.id ? { ...s, combo: '' } : s
                                        ),
                                      }));
                                      return;
                                    }
                                    const combo = eventToShortcutCombo(e.nativeEvent);
                                    if (!combo) return;
                                    setForm((prev) => ({
                                      ...prev,
                                      shortcuts: prev.shortcuts.map((s) =>
                                        s.id === shortcut.id ? { ...s, combo } : s
                                      ),
                                    }));
                                    setCapturingId(null);
                                  }}
                                  className={`w-28 text-center rounded-lg border px-2 py-1 text-xs font-mono font-semibold cursor-pointer focus:outline-none ${
                                    isCapturing
                                      ? 'border-[#2878B5] bg-[#EAF3FA] text-[#173B57] ring-2 ring-[#2878B5]/25'
                                      : isConflicted
                                        ? 'border-red-400 bg-white text-red-600'
                                        : 'border-[#DCE3EC] bg-white text-[#173B57]'
                                  }`}
                                />
                                {canModify && shortcut.combo && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm((prev) => ({
                                        ...prev,
                                        shortcuts: prev.shortcuts.map((s) =>
                                          s.id === shortcut.id ? { ...s, combo: '' } : s
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DCE3EC] bg-white px-1.5 py-1 text-[10px] font-medium text-[#5A6B7F] hover:text-red-600"
                                    title="Clear shortcut"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex justify-end">
                  <button
                    type="button"
                    disabled={saving || shortcutConflicts.size > 0}
                    onClick={() => persistSettings('Keyboard shortcuts saved and active globally.')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Updating...' : 'Update Shortcuts'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Hidden Printable Test Slip for Billing / Label Test Prints */}
      {testPrintMode && (
        <div id="settings-test-print-area" className="hidden print:block bg-white text-black p-4 font-mono text-xs">
          {testPrintMode === 'billing' ? (
            <div className="space-y-1 text-center">
              <div className="font-bold text-sm uppercase">{form.shopName}</div>
              <div>PRINTER CONNECTIVITY TEST (BILLING)</div>
              <div>Printer: {form.printerConfig.billingPrinter.printerName}</div>
              <div>Type: {form.printerConfig.billingPrinter.connectionType}</div>
              <div>Width: {form.printerConfig.billingPrinter.paperWidth}</div>
              <div className="border-t border-dashed border-black pt-1 mt-1">Status: READY</div>
            </div>
          ) : (
            <div className="space-y-1 text-center border border-black p-2">
              <div className="font-bold text-xs uppercase">{form.shopName}</div>
              <div className="text-[11px]">TEST GARMENT LABEL</div>
              <div className="text-[10px]">Type: {form.printerConfig.labelPrinter.labelType}</div>
              <div className="font-bold text-xs">890100100101 · {form.currencySymbol}1,499.00</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
