import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Save, UserCheck } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import { formatRepCode } from '../lib/permissions.ts';
import type { SalesRepresentative } from '../types.ts';

interface SalesRepFormPageProps {
  token: string;
  mode: 'create' | 'edit' | 'view';
  initialRep: SalesRepresentative | null;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}

export function SalesRepFormPage({
  token,
  mode,
  initialRep,
  onSaved,
  onCancel,
}: SalesRepFormPageProps) {
  const isView = mode === 'view';
  const isEdit = mode === 'edit';

  const [fullName, setFullName] = useState(initialRep?.fullName ?? '');
  const [repName, setRepName] = useState(initialRep?.repName ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isActive, setIsActive] = useState(initialRep?.isActive ?? true);

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isView) return;
    setError('');

    if (!fullName.trim() || !repName.trim()) {
      setError('Full Name and Sales Representative Name are required.');
      return;
    }
    if (!isEdit && password.length < 4) {
      setError('Sales Representative Password must be at least 4 characters.');
      return;
    }
    if (isEdit && password && password.length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: fullName.trim(),
        repName: repName.trim(),
        isActive,
      };
      if (password) {
        payload.password = password;
      }

      if (isEdit && initialRep) {
        await apiService.salesReps.update(token, initialRep.id, payload);
      } else {
        await apiService.salesReps.create(token, payload);
      }

      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save sales representative.');
    } finally {
      setSaving(false);
    }
  }

  const pageTitle = isView
    ? `Sales Representative · ${initialRep ? formatRepCode(initialRep.id) : ''}`
    : isEdit
      ? `Edit Sales Representative · ${initialRep ? formatRepCode(initialRep.id) : ''}`
      : 'Add New Sales Representative';

  return (
    <form onSubmit={handleSubmit} className="h-full w-full flex flex-col gap-1.5">
      {/* Compact Header Bar */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#F5F7FA] px-2.5 py-1 text-xs font-medium text-[#173B57] hover:bg-[#EAF3FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <div>
            <h2 className="text-base font-bold text-[#173B57]">{pageTitle}</h2>
            <p className="text-[11px] text-[#5A6B7F]">
              Dedicated billing authentication credentials for floor sales staff (no system login access).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-1.5 text-xs font-medium text-[#263445] hover:bg-[#EAF3FA]/60"
          >
            {isView ? 'Close' : 'Cancel'}
          </button>
          {!isView && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60 shadow-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5">
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-4 space-y-3.5">
          <div className="flex items-center gap-2 border-b border-[#EAF3FA] pb-2">
            <UserCheck className="h-4 w-4 text-[#2878B5]" />
            <h3 className="text-xs font-bold text-[#173B57]">Sales Representative Registration Details</h3>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">Full Name *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isView}
                placeholder="e.g. Priya Narayanan"
                className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                Sales Representative Name *
              </label>
              <input
                type="text"
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                disabled={isView}
                placeholder="Display name / code shown during billing checkout (e.g. Priya N.)"
                className="w-full rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                {isEdit
                  ? 'Sales Representative Password (leave blank to keep current)'
                  : isView
                    ? 'Sales Representative Password'
                    : 'Sales Representative Password *'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={isView ? '••••••••' : password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isView}
                  placeholder={isEdit ? 'Unchanged' : 'Enter billing authorization password'}
                  className="w-full rounded-lg border border-[#DCE3EC] pl-3 pr-9 py-2 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                  required={!isEdit && !isView}
                />
                {!isView && (
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#263445] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                disabled={isView}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-[#DCE3EC] text-[#2878B5]"
              />
              <span>Representative Active (permitted to authorize POS billing transactions)</span>
            </label>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#EAF3FA]/65 rounded-xl border border-[#C7DFF2] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[#173B57]">
              <Lock className="h-4 w-4 text-[#2878B5]" />
              <h3 className="text-xs font-bold">Billing-Only Authentication Policy</h3>
            </div>
            <ul className="space-y-2 text-xs text-[#263445] list-disc pl-4 leading-relaxed">
              <li>
                Sales Representative accounts are stored in an isolated table strictly for POS transaction verification.
              </li>
              <li>
                Representatives cannot sign in to the main application login screen using these credentials.
              </li>
              <li>
                Passwords are salted and hashed securely on the server before storage and are never exposed in responses.
              </li>
              <li>
                When confirming a sale on the Billing page, the cashier selects the Sales Representative and enters this password to record the sale under their name.
              </li>
            </ul>
          </div>

          {initialRep && (
            <div className="rounded-lg bg-white border border-[#DCE3EC] p-3 text-xs space-y-1">
              <div className="text-[11px] text-[#5A6B7F]">Sales Representative ID</div>
              <div className="font-mono font-bold text-[#173B57]">{formatRepCode(initialRep.id)}</div>
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
