import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { apiService } from '../lib/api.ts';
import {
  PAGE_PERMISSION_ITEMS,
  formatRepCode,
  formatUserCode,
  hasPermission,
} from '../lib/permissions.ts';
import type { AuthUser, SalesRepresentative, UserRole } from '../types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { UserFormPage } from './UserFormPage.tsx';
import { SalesRepFormPage } from './SalesRepFormPage.tsx';

interface UsersPageProps {
  token: string;
  currentUser: AuthUser;
  onUsersChanged: () => void;
}

type SubView =
  | { kind: 'list' }
  | { kind: 'user-form'; mode: 'create' | 'edit' | 'view'; user: AuthUser | null }
  | { kind: 'rep-form'; mode: 'create' | 'edit' | 'view'; rep: SalesRepresentative | null };

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  manager: 'Store Manager',
  sales_rep: 'Sales / Cashier',
};

export function UsersPage({ token, currentUser, onUsersChanged }: UsersPageProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [salesReps, setSalesReps] = useState<SalesRepresentative[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [subView, setSubView] = useState<SubView>({ kind: 'list' });

  const [deletingUser, setDeletingUser] = useState<AuthUser | null>(null);
  const [deletingRep, setDeletingRep] = useState<SalesRepresentative | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canAddUser = hasPermission(currentUser, 'addUsers');
  const canEditUser = hasPermission(currentUser, 'editUsers');
  const canDeleteUser = hasPermission(currentUser, 'deleteUsers');

  const canAddRep = hasPermission(currentUser, 'addSalesReps');
  const canEditRep = hasPermission(currentUser, 'editSalesReps');
  const canDeleteRep = hasPermission(currentUser, 'deleteSalesReps');

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [usersRes, repsRes] = await Promise.all([
        apiService.users.list(token),
        apiService.salesReps.listManaged(token),
      ]);
      setUsers(usersRes.users);
      setSalesReps(repsRes.salesReps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users and sales representatives.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const code = formatUserCode(u.id).toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        code.includes(q) ||
        String(u.id) === q ||
        u.salesRepName.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery]);

  const filteredReps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return salesReps;
    return salesReps.filter((r) => {
      const code = formatRepCode(r.id).toLowerCase();
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.repName.toLowerCase().includes(q) ||
        code.includes(q) ||
        String(r.id) === q
      );
    });
  }, [salesReps, searchQuery]);

  async function handleConfirmDeleteUser() {
    if (!deletingUser) return;
    setDeleting(true);
    try {
      await apiService.users.remove(token, deletingUser.id);
      setDeletingUser(null);
      await loadAll();
      onUsersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete user account.');
      setDeletingUser(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleConfirmDeleteRep() {
    if (!deletingRep) return;
    setDeleting(true);
    try {
      await apiService.salesReps.remove(token, deletingRep.id);
      setDeletingRep(null);
      await loadAll();
      onUsersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete sales representative.');
      setDeletingRep(null);
    } finally {
      setDeleting(false);
    }
  }

  if (subView.kind === 'user-form') {
    return (
      <UserFormPage
        token={token}
        mode={subView.mode}
        initialUser={subView.user}
        onCancel={() => setSubView({ kind: 'list' })}
        onSaved={async () => {
          setSubView({ kind: 'list' });
          await loadAll();
          onUsersChanged();
        }}
      />
    );
  }

  if (subView.kind === 'rep-form') {
    return (
      <SalesRepFormPage
        token={token}
        mode={subView.mode}
        initialRep={subView.rep}
        onCancel={() => setSubView({ kind: 'list' })}
        onSaved={async () => {
          setSubView({ kind: 'list' });
          await loadAll();
          onUsersChanged();
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-1.5">
      {/* Page Header: Title Left, Search Right */}
      <div className="shrink-0 bg-white rounded-xl border border-[#DCE3EC] px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-bold text-[#173B57]">User & Sales Rep Management</h2>
          <span className="hidden lg:inline text-[11px] font-normal text-[#5A6B7F]">
            Manage system login accounts, granular permissions, and billing-only sales representatives
          </span>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5A6B7F]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Name, User ID (USR-001), or Rep ID (REP-001)..."
            aria-label="Search by Name, User ID, or Sales Representative ID"
            className="w-full rounded-lg border border-[#DCE3EC] bg-white pl-8 pr-7 py-1.5 text-xs text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5A6B7F] hover:text-[#173B57]"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Two Separate Sections stacked cleanly to fit desktop */}
      <div className="flex-1 min-h-0 flex flex-col gap-1.5">
        {/* A. User Management Section */}
        <section
          aria-label="User Management"
          className="flex-[1.2] min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col"
        >
          <div className="shrink-0 border-b border-[#DCE3EC] bg-[#F5F7FA] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#173B57]" />
              <h3 className="text-xs font-bold text-[#173B57]">
                A. User Management ({filteredUsers.length})
              </h3>
              <span className="hidden md:inline text-[11px] text-[#5A6B7F]">
                System login accounts & optional POS credentials
              </span>
            </div>

            {canAddUser && (
              <button
                type="button"
                onClick={() => setSubView({ kind: 'user-form', mode: 'create', user: null })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2878B5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f6397] transition-colors shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add User</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                  <th className="py-1.5 px-3">User ID</th>
                  <th className="py-1.5 px-3">Full Name</th>
                  <th className="py-1.5 px-3">Username</th>
                  <th className="py-1.5 px-3">Phone</th>
                  <th className="py-1.5 px-3">Role</th>
                  <th className="py-1.5 px-3">Sales Rep Identity</th>
                  <th className="py-1.5 px-3">Page Access</th>
                  <th className="py-1.5 px-3">Status</th>
                  <th className="py-1.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-xs text-[#5A6B7F]">
                      Loading application users...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-xs text-[#5A6B7F]">
                      No matching application users found.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const enabledPages = PAGE_PERMISSION_ITEMS.filter(
                      (p) => u.role === 'admin' || u.permissions[p.key]
                    ).map((p) => p.label.replace('Users & Sales Representatives', 'Users'));
                    return (
                      <tr key={u.id} className="hover:bg-[#F5F7FA]/80">
                        <td className="py-1.5 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                          {formatUserCode(u.id)}
                        </td>
                        <td className="py-1.5 px-3 font-medium text-[#263445]">{u.fullName}</td>
                        <td className="py-1.5 px-3 font-mono text-[#5A6B7F]">@{u.username}</td>
                        <td className="py-1.5 px-3 tabular-nums text-[#5A6B7F]">{u.phone || '—'}</td>
                        <td className="py-1.5 px-3 font-semibold text-[#173B57] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3.5 w-3.5 text-[#2878B5]" />
                            <span>{ROLE_LABELS[u.role]}</span>
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-[#263445]">
                          {u.salesRepName ? (
                            <span>
                              {u.salesRepName}
                              {u.hasSalesPassword && (
                                <span className="ml-1.5 text-[10px] font-medium text-[#2878B5]">
                                  (PIN set)
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-[#5A6B7F] max-w-xs truncate" title={enabledPages.join(', ')}>
                          {u.role === 'admin' ? 'All pages & actions' : enabledPages.join(', ') || 'None'}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          {u.isActive ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-green-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Active</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#94A3B8]">
                              <UserX className="h-3.5 w-3.5" />
                              <span>Inactive</span>
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSubView({ kind: 'user-form', mode: 'view', user: u })}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View</span>
                            </button>
                            {canEditUser && (
                              <button
                                type="button"
                                onClick={() => setSubView({ kind: 'user-form', mode: 'edit', user: u })}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                            )}
                            {canDeleteUser && u.id !== currentUser.id && (
                              <button
                                type="button"
                                onClick={() => setDeletingUser(u)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* B. Sales Representative Management Section */}
        <section
          aria-label="Sales Representative Management"
          className="flex-1 min-h-0 bg-white rounded-xl border border-[#DCE3EC] shadow-[0_1px_3px_rgba(23,59,87,0.06)] overflow-hidden flex flex-col"
        >
          <div className="shrink-0 border-b border-[#DCE3EC] bg-[#F5F7FA] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#2878B5]" />
              <h3 className="text-xs font-bold text-[#173B57]">
                B. Sales Representative Management ({filteredReps.length})
              </h3>
              <span className="hidden md:inline text-[11px] text-[#5A6B7F]">
                Billing-only staff authentication (no system login access)
              </span>
            </div>

            {canAddRep && (
              <button
                type="button"
                onClick={() => setSubView({ kind: 'rep-form', mode: 'create', rep: null })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#173B57] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123047] transition-colors shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add New Rep</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-[#DCE3EC] bg-[#EAF3FA] text-xs font-semibold text-[#173B57]">
                  <th className="py-1.5 px-3">Sales Rep ID</th>
                  <th className="py-1.5 px-3">Full Name</th>
                  <th className="py-1.5 px-3">Sales Representative Name</th>
                  <th className="py-1.5 px-3">Authentication Scope</th>
                  <th className="py-1.5 px-3">Status</th>
                  <th className="py-1.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-xs font-normal">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-[#5A6B7F]">
                      Loading sales representatives...
                    </td>
                  </tr>
                ) : filteredReps.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-[#5A6B7F]">
                      No standalone sales representatives registered yet. Click &ldquo;Add New Rep&rdquo; to register billing-only staff.
                    </td>
                  </tr>
                ) : (
                  filteredReps.map((rep) => (
                    <tr key={rep.id} className="hover:bg-[#F5F7FA]/80">
                      <td className="py-1.5 px-3 font-mono font-semibold text-[#173B57] whitespace-nowrap">
                        {formatRepCode(rep.id)}
                      </td>
                      <td className="py-1.5 px-3 font-medium text-[#263445]">{rep.fullName}</td>
                      <td className="py-1.5 px-3 font-semibold text-[#2878B5]">{rep.repName}</td>
                      <td className="py-1.5 px-3 text-[#5A6B7F]">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173B57]">
                          <Lock className="h-3 w-3 text-[#2878B5]" />
                          <span>Billing Authorization Only (No App Login)</span>
                        </span>
                      </td>
                      <td className="py-1.5 px-3 whitespace-nowrap">
                        {rep.isActive ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-green-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#94A3B8]">
                            <UserX className="h-3.5 w-3.5" />
                            <span>Inactive</span>
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSubView({ kind: 'rep-form', mode: 'view', rep })}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#263445] hover:bg-[#EAF3FA]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          {canEditRep && (
                            <button
                              type="button"
                              onClick={() => setSubView({ kind: 'rep-form', mode: 'edit', rep })}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2 py-1 text-[11px] font-medium text-[#173B57] hover:bg-[#EAF3FA]"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canDeleteRep && (
                            <button
                              type="button"
                              onClick={() => setDeletingRep(rep)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Delete User Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="Delete User Account"
        message={
          deletingUser
            ? `Delete user "${deletingUser.fullName}" (${formatUserCode(deletingUser.id)} · @${deletingUser.username})? They will no longer be able to log in.`
            : ''
        }
        confirmLabel="Delete User"
        loading={deleting}
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeletingUser(null)}
      />

      {/* Delete Sales Rep Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingRep)}
        title="Delete Sales Representative"
        message={
          deletingRep
            ? `Delete sales representative "${deletingRep.fullName}" (${formatRepCode(deletingRep.id)} · ${deletingRep.repName})? They will no longer be able to authorize billing transactions.`
            : ''
        }
        confirmLabel="Delete Sales Rep"
        loading={deleting}
        onConfirm={handleConfirmDeleteRep}
        onCancel={() => setDeletingRep(null)}
      />
    </div>
  );
}
