import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { hasPermission } from '../lib/permissions.ts';
import type { AuthUser, StoreSettings } from '../types.ts';

interface SettingsPageProps {
  token: string;
  user: AuthUser;
  settings: StoreSettings;
  onSettingsUpdated: (updated: StoreSettings) => void;
}

export function SettingsPage({ token, user, settings, onSettingsUpdated }: SettingsPageProps) {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);
  const canModify = hasPermission(user, 'modifySettings');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canModify) return;
    setError('');
    setSavedBanner(false);

    if (!form.shopName.trim() || !form.shopAddress.trim()) {
      setError('Shop Name and Shop Address are required.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiService.settings.update(token, form);
      onSettingsUpdated(res.settings);
      setSavedBanner(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="h-full w-full flex flex-col gap-1.5">
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] px-4 py-2 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#173B57]">Store & POS Settings</h2>
          <p className="text-[11px] font-normal text-[#5A6B7F]">
            Updates to Shop Name and Address automatically sync across the Global Header and thermal receipts.
          </p>
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {savedBanner && (
        <div className="shrink-0 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700">
          <CheckCircle2 className="h-4 w-4 text-green-600" />
          <span>Settings saved and applied across the application.</span>
        </div>
      )}

      {!canModify && (
        <div className="shrink-0 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-800">
          View-only access: your account does not have permission to modify application settings.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-4 flex flex-col justify-between gap-3 overflow-y-auto"
      >
        <fieldset disabled={!canModify} className="grid grid-cols-1 lg:grid-cols-2 gap-4 disabled:opacity-75">
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#173B57] border-b border-[#EAF3FA] pb-1.5">
              Store Identity (Displayed in Global Header & Receipts)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Shop Name</label>
                <input
                  type="text"
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Shop Address</label>
                <input
                  type="text"
                  value={form.shopAddress}
                  onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Store Phone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">GSTIN / Tax ID</label>
                <input
                  type="text"
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#173B57] border-b border-[#EAF3FA] pb-1.5">
              Billing, Tax & Thermal Printer Configuration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Currency Symbol</label>
                <input
                  type="text"
                  maxLength={4}
                  value={form.currencySymbol}
                  onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Tax Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Printer Paper Width</label>
                <select
                  value={form.printerWidth}
                  onChange={(e) =>
                    setForm({ ...form, printerWidth: e.target.value === '58mm' ? '58mm' : '80mm' })
                  }
                  className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                >
                  <option value="80mm">80mm Thermal</option>
                  <option value="58mm">58mm Thermal</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Low Stock Threshold</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={form.lowStockThreshold}
                  onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs tabular-nums text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                  Thermal Receipt Footer Note
                </label>
                <input
                  type="text"
                  value={form.receiptFooter}
                  onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
                />
              </div>
            </div>
          </div>
        </fieldset>

        {canModify && (
          <div className="shrink-0 flex justify-end border-t border-[#DCE3EC] pt-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors disabled:opacity-60 shadow-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving Settings...' : 'Save Settings'}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
