import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  Keyboard,
  LayoutTemplate,
  Palette,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Usb,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_DASHBOARD_CARDS,
  DEFAULT_SHORTCUTS,
} from '../../../shared/settingsDefaults.ts';
import { apiService } from '../lib/api.ts';
import { getTodayISO } from '../lib/format.ts';
import { hasPermission } from '../lib/permissions.ts';
import {
  detectConnectedPrinters,
  pairSerialPrinterDevice,
  pairUsbPrinterDevice,
  type DetectedPrinterDevice,
} from '../lib/printers.ts';
import { eventToShortcutCombo } from '../lib/shortcuts.ts';
import { applyThemeToDocument, THEME_PRESETS } from '../lib/themes.ts';
import type {
  AuthUser,
  Bill,
  LabelTemplateType,
  ModuleKey,
  PrinterConnectionType,
  ReceiptTableColumnsConfig,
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
  { id: 'themes', number: '3', label: 'Themes', description: 'Global store appearance', icon: Palette },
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

  // Printer detection & test print state
  const [detectedPrinters, setDetectedPrinters] = useState<DetectedPrinterDevice[]>([]);
  const [scanningPrinters, setScanningPrinters] = useState(false);
  const [printerNotice, setPrinterNotice] = useState('');
  const [newPrinterName, setNewPrinterName] = useState('');
  const [newPrinterConn, setNewPrinterConn] = useState<PrinterConnectionType>('Network / Wireless');
  const [newPrinterAddr, setNewPrinterAddr] = useState('');
  const [newPrinterRole, setNewPrinterRole] = useState<'billing' | 'label' | 'both'>('both');
  const [testPrintMode, setTestPrintMode] = useState<'billing' | 'label' | null>(null);

  // Shortcut capture state
  const [capturingId, setCapturingId] = useState<string | null>(null);

  const canModify = hasPermission(user, 'modifySettings');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  // Live theme preview when user switches theme in Themes tab; revert on unmount if unsaved
  useEffect(() => {
    applyThemeToDocument(form.themeId);
    return () => {
      applyThemeToDocument(settings.themeId);
    };
  }, [form.themeId, settings.themeId]);

  async function scanPrinters() {
    setScanningPrinters(true);
    setPrinterNotice('');
    try {
      const res = await detectConnectedPrinters(form.printerConfig.savedPrinters);
      setDetectedPrinters(res.devices);
      setPrinterNotice(`Detected ${res.devices.length} available printer option(s).`);
    } finally {
      setScanningPrinters(false);
    }
  }

  useEffect(() => {
    if (activeSection === 'printer') {
      scanPrinters();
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

  async function handlePairUsb() {
    setPrinterNotice('');
    setError('');
    try {
      const dev = await pairUsbPrinterDevice();
      setForm((prev) => ({
        ...prev,
        printerConfig: {
          ...prev.printerConfig,
          savedPrinters: [
            ...prev.printerConfig.savedPrinters.filter((p) => p.id !== dev.id),
            {
              id: dev.id,
              name: dev.name,
              connectionType: dev.connectionType,
              role: 'both',
              addressOrPort: dev.details,
            },
          ],
        },
      }));
      setDetectedPrinters((prev) => [...prev.filter((d) => d.id !== dev.id), dev]);
      setPrinterNotice(`Paired USB printer: ${dev.name}`);
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'USB pairing cancelled.');
    }
  }

  async function handlePairSerial() {
    setPrinterNotice('');
    setError('');
    try {
      const dev = await pairSerialPrinterDevice();
      setForm((prev) => ({
        ...prev,
        printerConfig: {
          ...prev.printerConfig,
          savedPrinters: [
            ...prev.printerConfig.savedPrinters.filter((p) => p.id !== dev.id),
            {
              id: dev.id,
              name: dev.name,
              connectionType: dev.connectionType,
              role: 'both',
              addressOrPort: dev.details,
            },
          ],
        },
      }));
      setDetectedPrinters((prev) => [...prev.filter((d) => d.id !== dev.id), dev]);
      setPrinterNotice(`Paired Serial printer: ${dev.name}`);
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'Serial pairing cancelled.');
    }
  }

  function handleAddManualPrinter(e: FormEvent) {
    e.preventDefault();
    if (!newPrinterName.trim()) return;
    const id = `custom-${Date.now()}`;
    const created: DetectedPrinterDevice = {
      id,
      name: newPrinterName.trim(),
      connectionType: newPrinterConn,
      status: 'Saved',
      details: newPrinterAddr.trim() || newPrinterConn,
    };
    setForm((prev) => ({
      ...prev,
      printerConfig: {
        ...prev.printerConfig,
        savedPrinters: [
          ...prev.printerConfig.savedPrinters,
          {
            id,
            name: created.name,
            connectionType: newPrinterConn,
            role: newPrinterRole,
            addressOrPort: newPrinterAddr.trim(),
          },
        ],
      },
    }));
    setDetectedPrinters((prev) => [...prev, created]);
    setNewPrinterName('');
    setNewPrinterAddr('');
    setPrinterNotice(`Added printer "${created.name}". Click Update to save.`);
  }

  function triggerTestPrint(mode: 'billing' | 'label') {
    setTestPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 80);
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
                  <h3 className="text-sm font-bold text-[#173B57]">2. Printer Settings</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Detect wired/wireless printers and assign separate defaults for billing receipts and barcode labels
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={scanPrinters}
                    disabled={scanningPrinters}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-xs font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningPrinters ? 'animate-spin' : ''}`} />
                    <span>Detect Printers</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePairUsb}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <Usb className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Pair USB</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePairSerial}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                  >
                    <Wifi className="h-3.5 w-3.5 text-[#2878B5]" />
                    <span>Pair Serial</span>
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
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#173B57]">
                      Connected &amp; Registered Printers ({detectedPrinters.length})
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {detectedPrinters.map((dev) => (
                      <div
                        key={dev.id}
                        className="rounded-lg border border-[#DCE3EC] bg-white p-2.5 flex flex-col justify-between gap-1.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-[#173B57] truncate">
                              {dev.name}
                            </span>
                            <span className="rounded bg-[#EAF3FA] px-1.5 py-0.5 text-[10px] font-semibold text-[#2878B5] shrink-0">
                              {dev.status}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#5A6B7F] truncate">
                            {dev.connectionType} · {dev.details}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 pt-1 border-t border-[#EEF2F6]">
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
                    ))}
                  </div>

                  {/* Add Wired/Wireless Printer */}
                  {canModify && (
                    <form
                      onSubmit={handleAddManualPrinter}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#DCE3EC]"
                    >
                      <input
                        type="text"
                        value={newPrinterName}
                        onChange={(e) => setNewPrinterName(e.target.value)}
                        placeholder="Add printer name (e.g. Epson TM-T82 WiFi)"
                        className="sm:col-span-4 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none"
                      />
                      <select
                        value={newPrinterConn}
                        onChange={(e) => setNewPrinterConn(e.target.value as PrinterConnectionType)}
                        className="sm:col-span-3 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-xs text-[#263445]"
                      >
                        <option value="Network / Wireless">Network / Wireless</option>
                        <option value="USB / Wired">USB / Wired</option>
                        <option value="System Print Dialog">System Print Dialog</option>
                      </select>
                      <input
                        type="text"
                        value={newPrinterAddr}
                        onChange={(e) => setNewPrinterAddr(e.target.value)}
                        placeholder="IP / Port (e.g. 192.168.1.80)"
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
                        <h4 className="text-xs font-bold text-[#173B57]">Billing Receipt Printer</h4>
                        <p className="text-[10px] text-[#5A6B7F]">Default printer for POS checkout slips</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerTestPrint('billing')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Test Billing Print</span>
                      </button>
                    </div>

                    <div className="space-y-2">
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

                      <div className="grid grid-cols-2 gap-2 items-center">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Copies per Bill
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
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1 pt-3">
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
                            <span>Auto-open Print on Checkout</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Label Printer */}
                  <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-[#173B57]">Barcode &amp; Label Printer</h4>
                        <p className="text-[10px] text-[#5A6B7F]">Default printer for garment tags &amp; stickers</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerTestPrint('label')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA] px-2.5 py-1 text-[11px] font-semibold text-[#173B57] hover:bg-[#d8eaf8]"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Test Label Print</span>
                      </button>
                    </div>

                    <div className="space-y-2">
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

                      <div className="grid grid-cols-2 gap-2">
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
                      </div>

                      <div className="grid grid-cols-2 gap-2 items-center">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#263445] mb-0.5">
                            Default Label Copies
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
                            className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1 pt-3">
                          <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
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
                            <span>Default Label Printer</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs text-[#263445] cursor-pointer">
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
                            <span>Show Price on Garment Tag</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                </fieldset>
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

          {/* 3. THEMES */}
          {activeSection === 'themes' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 border-b border-[#DCE3EC] px-4 py-2.5 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#173B57]">3. Application Themes</h3>
                  <p className="text-[11px] text-[#5A6B7F]">
                    Select a theme to preview live across navigation, headers, buttons, tables, and login screen
                  </p>
                </div>
                {form.themeId !== settings.themeId && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, themeId: settings.themeId }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-xs font-medium text-[#263445] hover:bg-[#EAF3FA]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Revert Preview</span>
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 content-start">
                {THEME_PRESETS.map((theme) => {
                  const selected = form.themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      disabled={!canModify}
                      onClick={() => setForm((prev) => ({ ...prev, themeId: theme.id }))}
                      className={`text-left rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-3 ${
                        selected
                          ? 'border-[#2878B5] ring-2 ring-[#2878B5]/25 bg-white shadow-sm'
                          : 'border-[#DCE3EC] bg-white hover:border-[#2878B5]/60'
                      }`}
                    >
                      {/* Miniature Live UI Preview */}
                      <div
                        className="rounded-lg border overflow-hidden shadow-xs"
                        style={{ backgroundColor: theme.bg, borderColor: theme.border }}
                      >
                        <div
                          className="px-2.5 py-1.5 flex items-center justify-between"
                          style={{ backgroundColor: theme.primary, color: '#ffffff' }}
                        >
                          <span className="text-[10px] font-bold tracking-tight">
                            {form.shopName || 'Store Header'}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                            style={{ backgroundColor: theme.accent }}
                          >
                            POS Active
                          </span>
                        </div>
                        <div className="p-2.5 space-y-1.5">
                          <div
                            className="rounded px-2 py-1 text-[10px] font-semibold"
                            style={{
                              backgroundColor: theme.surfaceTint,
                              color: theme.primary,
                            }}
                          >
                            Table Header · Summary Tint
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="text-[10px]" style={{ color: theme.muted }}>
                              Body &amp; Muted Copy
                            </span>
                            <span
                              className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: theme.accent }}
                            >
                              Button
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#173B57]">{theme.name}</span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#2878B5] px-2 py-0.5 text-[10px] font-bold text-white">
                              <Check className="h-3 w-3" />
                              <span>Selected</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#5A6B7F] leading-snug">{theme.subtitle}</p>
                        <div className="flex items-center gap-1.5 pt-1">
                          {[theme.primary, theme.accent, theme.surfaceTint, theme.bg].map((hex, i) => (
                            <span
                              key={i}
                              className="h-4 w-4 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {canModify && (
                <div className="shrink-0 border-t border-[#DCE3EC] bg-[#F5F7FA] px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-[#5A6B7F]">
                    Previewing live across the app. Click Update to save this theme permanently.
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistSettings('Application theme updated globally.')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{saving ? 'Applying...' : 'Update Theme'}</span>
                  </button>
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
