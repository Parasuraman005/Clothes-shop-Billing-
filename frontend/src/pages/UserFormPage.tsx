import { useState, type FormEvent } from 'react';
import { ArrowLeft, CheckSquare, Eye, EyeOff, Save, Shield, Square } from 'lucide-react';
import { apiService } from '../lib/api.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  FUNCTIONAL_PERMISSION_GROUPS,
  PAGE_PERMISSION_ITEMS,
  formatUserCode,
} from '../lib/permissions.ts';
import type { AuthUser, UserPermissions, UserRole } from '../types.ts';

interface UserFormPageProps {
  token: string;
  mode: 'create' | 'edit' | 'view';
  initialUser: AuthUser | null;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}

export function UserFormPage({
  token,
  mode,
  initialUser,
  onSaved,
  onCancel,
}: UserFormPageProps) {
  const isView = mode === 'view';
  const isEdit = mode === 'edit';

  const [fullName, setFullName] = useState(initialUser?.fullName ?? '');
  const [phone, setPhone] = useState(initialUser?.phone ?? '');
  const [email, setEmail] = useState(initialUser?.email ?? '');
  const [role, setRole] = useState<UserRole>(initialUser?.role ?? 'sales_rep');
  const [username, setUsername] = useState(initialUser?.username ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [salesRepName, setSalesRepName] = useState(initialUser?.salesRepName ?? '');
  const [salesPassword, setSalesPassword] = useState('');
  const [showSalesPassword, setShowSalesPassword] = useState(false);

  const [isActive, setIsActive] = useState(initialUser?.isActive ?? true);
  const [permissions, setPermissions] = useState<UserPermissions>(
    initialUser ? { ...initialUser.permissions } : { ...DEFAULT_ROLE_PERMISSIONS.sales_rep }
  );

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleRoleChange(nextRole: UserRole) {
    setRole(nextRole);
    setPermissions({ ...DEFAULT_ROLE_PERMISSIONS[nextRole] });
  }

  function setAllPermissions(value: boolean) {
    const updated = { ...permissions };
    for (const key of Object.keys(updated) as Array<keyof UserPermissions>) {
      updated[key] = value;
    }
    setPermissions(updated);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isView) return;
    setError('');

    if (!fullName.trim() || !username.trim()) {
      setError('Full Name and Username are required.');
      return;
    }
    if (!isEdit && password.length < 4) {
      setError('Login Password must be at least 4 characters.');
      return;
    }
    if (isEdit && password && password.length < 4) {
      setError('New Login Password must be at least 4 characters.');
      return;
    }
    if (salesPassword && salesPassword.length < 4) {
      setError('Sales Password must be at least 4 characters when provided.');
      return;
    }
    if (salesPassword && !salesRepName.trim()) {
      setError('Provide a Sales Representative Name when setting a Sales Password.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        role,
        username: username.trim(),
        salesRepName: salesRepName.trim(),
        isActive,
        permissions: role === 'admin' ? DEFAULT_ROLE_PERMISSIONS.admin : permissions,
      };
      if (password) {
        payload.password = password;
      }
      if (salesPassword) {
        payload.salesPassword = salesPassword;
      }

      if (isEdit && initialUser) {
        await apiService.users.update(token, initialUser.id, payload);
      } else {
        await apiService.users.create(token, payload);
      }

      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save user account.');
    } finally {
      setSaving(false);
    }
  }

  const pageTitle = isView
    ? `User Profile · ${initialUser ? formatUserCode(initialUser.id) : ''}`
    : isEdit
      ? `Edit User · ${initialUser ? formatUserCode(initialUser.id) : ''}`
      : 'Add New User';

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
              Configure system login credentials, optional billing rep identity, and page/function permissions.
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

      {/* Main Split Form Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5 overflow-y-auto">
        {/* Left: User Details & Credentials */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 flex flex-col gap-3">
          <div>
            <h3 className="text-xs font-bold text-[#173B57] border-b border-[#EAF3FA] pb-1.5 mb-2.5">
              Personal & System Login Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Full Name *</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={isView}
                  placeholder="e.g. Karthik Sundaram"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={isView}
                  placeholder="e.g. 9876543210"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Role Preset</label>
                <select
                  value={role}
                  onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                  disabled={isView}
                  className="w-full rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                >
                  <option value="sales_rep">Sales / Cashier User</option>
                  <option value="manager">Store Manager</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Username *</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isView}
                  placeholder="e.g. karthik_pos"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-mono text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                  {isEdit ? 'Login Password (leave blank to keep)' : isView ? 'Login Password' : 'Password *'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={isView ? '••••••••' : password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isView}
                    placeholder={isEdit ? 'Unchanged' : 'System login password'}
                    className="w-full rounded-lg border border-[#DCE3EC] pl-3 pr-8 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                    required={!isEdit && !isView}
                  />
                  {!isView && (
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                      aria-label={showPassword ? 'Hide login password' : 'Show login password'}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isView}
                  placeholder="Optional staff email"
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-[#DCE3EC] pt-3">
            <h3 className="text-xs font-bold text-[#173B57] mb-1">
              Billing Sales Representative Credentials (Optional)
            </h3>
            <p className="text-[11px] text-[#5A6B7F] mb-2.5">
              Assign a separate Sales Representative identity and billing password for POS checkout authorization.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                  Sales Representative Name
                </label>
                <input
                  type="text"
                  value={salesRepName}
                  onChange={(e) => setSalesRepName(e.target.value)}
                  disabled={isView}
                  placeholder="e.g. Karthik S."
                  className="w-full rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#263445] mb-1">
                  {isEdit && initialUser?.hasSalesPassword
                    ? 'Sales Password (leave blank to keep)'
                    : 'Sales Password'}
                </label>
                <div className="relative">
                  <input
                    type={showSalesPassword ? 'text' : 'password'}
                    value={isView ? (initialUser?.hasSalesPassword ? '••••••••' : '—') : salesPassword}
                    onChange={(e) => setSalesPassword(e.target.value)}
                    disabled={isView}
                    placeholder={
                      isEdit && initialUser?.hasSalesPassword
                        ? 'Unchanged'
                        : 'Separate billing password'
                    }
                    className="w-full rounded-lg border border-[#DCE3EC] pl-3 pr-8 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none disabled:bg-[#F5F7FA]"
                  />
                  {!isView && (
                    <button
                      type="button"
                      onClick={() => setShowSalesPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
                      aria-label={showSalesPassword ? 'Hide sales password' : 'Show sales password'}
                    >
                      {showSalesPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#263445] pt-1 border-t border-[#EAF3FA] cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              disabled={isView}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-[#DCE3EC] text-[#2878B5]"
            />
            <span>Account Active (permitted to sign in to system)</span>
          </label>
        </div>

        {/* Right: Page Accessibility & Functional Permissions */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] p-3.5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAF3FA] pb-1.5">
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-[#2878B5]" />
              <h3 className="text-xs font-bold text-[#173B57]">
                Page Accessibility & Granular Functional Permissions
              </h3>
            </div>

            {!isView && role !== 'admin' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAllPermissions(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#EAF3FA]/60 px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                >
                  <CheckSquare className="h-3 w-3" />
                  <span>Select All</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAllPermissions(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#5A6B7F] hover:bg-[#F5F7FA]"
                >
                  <Square className="h-3 w-3" />
                  <span>Clear All</span>
                </button>
              </div>
            )}
          </div>

          {role === 'admin' && (
            <div className="rounded-lg border border-[#C7DFF2] bg-[#EAF3FA] px-3 py-1.5 text-[11px] font-medium text-[#173B57]">
              Administrator role automatically grants full access to all pages and operational actions.
            </div>
          )}

          {/* Page Accessibilities */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6B7F] mb-1.5">
              Page Accessibilities
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-[#DCE3EC] bg-[#EAF3FA]/45 p-2.5">
              {PAGE_PERMISSION_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 text-xs font-medium text-[#263445] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={role === 'admin' ? true : permissions[item.key]}
                    disabled={isView || role === 'admin'}
                    onChange={(e) =>
                      setPermissions((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-[#DCE3EC] text-[#2878B5]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Functional Permissions */}
          <div className="flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6B7F] mb-1.5">
              Functional Action Permissions
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {FUNCTIONAL_PERMISSION_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="rounded-xl border border-[#DCE3EC] bg-[#F5F7FA]/75 p-2.5 space-y-1.5"
                >
                  <div className="text-[11px] font-bold text-[#173B57] border-b border-[#DCE3EC] pb-1">
                    {group.title}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-[11px] text-[#263445] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={role === 'admin' ? true : permissions[item.key]}
                          disabled={isView || role === 'admin'}
                          onChange={(e) =>
                            setPermissions((prev) => ({ ...prev, [item.key]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 rounded border-[#DCE3EC] text-[#2878B5]"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
