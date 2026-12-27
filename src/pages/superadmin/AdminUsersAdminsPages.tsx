import React, { useMemo, useState } from 'react';
import { Plus, Search, ShieldCheck } from 'lucide-react';
import { StatusText } from '../../components/superAdminShared.tsx';
import { Button, EmptyState, Field, Modal, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import { savePlatformAdministrator, toggleUserAccountStatus } from '../../db/adminRepository.ts';
import { getAdminRoleLabel } from '../../lib/adminPermissions.ts';
import { formatDateTime } from '../../lib/money.ts';
import type { PlatformAdminRole, PublicPlatformAdmin } from '../../types/superAdmin.ts';

export const AdminUsersPage: React.FC = () => {
  const { admin, snapshot, navigate, refresh, can, notify } = useSuperAdmin();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pendingToggle, setPendingToggle] = useState<{ id: string; name: string; nextActive: boolean } | null>(null);
  const [reason, setReason] = useState('');

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.globalUsers.filter((u) => {
      if (
        q &&
        !u.fullName.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !u.businessName.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      return true;
    });
  }, [snapshot, search, roleFilter, statusFilter]);

  if (!snapshot) return null;

  const handleToggleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !pendingToggle) return;
    try {
      await toggleUserAccountStatus(admin, pendingToggle.id, pendingToggle.nextActive, reason);
      await refresh();
      setPendingToggle(null);
      setReason('');
      notify('success', `User ${pendingToggle.nextActive ? 'restored' : 'suspended'}`);
    } catch (err) {
      notify('error', 'Action restricted', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Global Users</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Directory of shop owners and employees across all registered businesses. Passwords and secrets are never visible.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search user, email, business..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className={inputCls} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="all">All Shop Roles</option>
          <option value="owner">Shop Owner</option>
          <option value="manager">Manager</option>
          <option value="cashier">Cashier</option>
        </select>
        <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Suspended</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState title="No users found" description="Adjust your search or filters to view matching accounts." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Business</th>
                  <th className="px-4 py-3 font-semibold">Shop Role</th>
                  <th className="px-4 py-3 font-semibold">Subscription</th>
                  <th className="px-4 py-3 font-semibold">Account</th>
                  <th className="px-4 py-3 font-semibold">Last Login</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
                      <p className="text-[11px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => navigate('business_detail', u.shopId)}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {u.businessName}
                      </button>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">{u.role}</td>
                    <td className="px-4 py-3">
                      <StatusText status={u.subscriptionStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={u.active ? 'active' : 'suspended'} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {can('admin.users.manage') && !u.id.startsWith('usr_') ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setPendingToggle({ id: u.id, name: u.fullName, nextActive: !u.active })}
                        >
                          {u.active ? 'Suspend' : 'Restore'}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Tenant owner</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(pendingToggle)}
        onClose={() => setPendingToggle(null)}
        title={pendingToggle?.nextActive ? 'Restore User Account' : 'Suspend User Account'}
        subtitle={pendingToggle?.name}
      >
        <form onSubmit={handleToggleConfirm} className="space-y-4">
          <Field label="Reason" required>
            <textarea
              className={inputCls}
              rows={3}
              required
              placeholder="Reason recorded in platform audit logs..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPendingToggle(null)}>
              Cancel
            </Button>
            <Button type="submit" variant={pendingToggle?.nextActive ? 'emerald' : 'danger'}>
              Confirm
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AdminManagementPage: React.FC = () => {
  const { admin: currentAdmin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PublicPlatformAdmin | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    role: 'support_admin' as PlatformAdminRole,
    password: '',
    active: true,
    twoFactorEnabled: false,
    twoFactorSecret: '123456',
  });

  if (!snapshot) return null;

  const openCreate = () => {
    setEditing(null);
    setForm({
      fullName: '',
      username: '',
      email: '',
      phone: '',
      role: 'support_admin',
      password: '',
      active: true,
      twoFactorEnabled: false,
      twoFactorSecret: '123456',
    });
    setModalOpen(true);
  };

  const openEdit = (a: PublicPlatformAdmin) => {
    setEditing(a);
    setForm({
      fullName: a.fullName,
      username: a.username,
      email: a.email,
      phone: a.phone,
      role: a.role,
      password: '',
      active: a.active,
      twoFactorEnabled: a.twoFactorEnabled,
      twoFactorSecret: '123456',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAdmin) return;
    try {
      await savePlatformAdministrator(currentAdmin, {
        id: editing?.id,
        ...form,
        password: form.password || undefined,
      });
      await refresh();
      setModalOpen(false);
      notify('success', editing ? 'Administrator updated' : 'Administrator provisioned');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Administrator Management</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage platform administrators, RBAC roles, two-factor authentication, active sessions, and login monitoring.
          </p>
        </div>
        {can('admin.admins.manage') && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Administrator
          </Button>
        )}
      </div>

      {/* Admins Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Administrator</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">2FA</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Last Login</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.admins.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{a.fullName}</p>
                    <p className="text-[11px] text-slate-500">
                      {a.email} · <span className="font-mono">{a.username}</span>
                    </p>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{getAdminRoleLabel(a.role)}</td>
                  <td className="px-4 py-3">
                    <span className={a.twoFactorEnabled ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                      {a.twoFactorEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText status={a.active ? 'active' : 'suspended'} />
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                    {a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Never'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {can('admin.admins.manage') && (
                      <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                        Edit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sessions & Login History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Sessions</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {snapshot.sessions.slice(0, 8).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-4 px-5 py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{s.adminName}</p>
                  <p className="text-slate-500">
                    {s.deviceLabel} · {getAdminRoleLabel(s.adminRole)}
                  </p>
                </div>
                <div className="text-right">
                  <span className={s.active ? 'font-semibold text-emerald-700' : 'text-slate-400'}>
                    {s.active ? 'Active' : 'Ended'}
                  </span>
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">{formatDateTime(s.startedAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Login Attempt Monitor</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {snapshot.loginEvents.slice(0, 8).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-4 px-5 py-3 text-xs">
                <div>
                  <p className="font-medium text-slate-900">{ev.adminName ?? ev.identifier}</p>
                  <p className={ev.success ? 'text-slate-500' : 'text-red-600'}>{ev.reason}</p>
                </div>
                <div className="text-right">
                  <StatusText status={ev.success ? 'successful' : 'failed'} />
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">{formatDateTime(ev.createdAt)}</p>
                </div>
              </div>
            ))}
            {snapshot.loginEvents.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-slate-500">No login events recorded yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Administrator' : 'Provision New Administrator'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <Field label="Full Name" required>
            <input
              className={inputCls}
              required
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Username" required>
              <input
                className={inputCls}
                required
                disabled={Boolean(editing)}
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              />
            </Field>
            <Field label="Phone">
              <input
                className={inputCls}
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Email" required>
            <input
              className={inputCls}
              type="email"
              required
              disabled={Boolean(editing)}
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </Field>
          <Field label="Administrator Role" required>
            <select
              className={inputCls}
              value={form.role}
              disabled={editing?.role === 'platform_owner'}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as PlatformAdminRole }))}
            >
              <option value="platform_owner">Platform Owner</option>
              <option value="platform_admin">Platform Administrator</option>
              <option value="billing_admin">Billing Administrator</option>
              <option value="support_admin">Support Administrator</option>
              <option value="read_only_admin">Read-Only Administrator</option>
            </select>
          </Field>
          <Field
            label={editing ? 'New Password (leave blank to keep current)' : 'Initial Password'}
            required={!editing}
          >
            <input
              className={inputCls}
              type="password"
              required={!editing}
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.twoFactorEnabled}
                onChange={(e) => setForm((f) => ({ ...f, twoFactorEnabled: e.target.checked }))}
              />
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Require Two-Factor Code
            </label>
            {editing && editing.role !== 'platform_owner' && (
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                />
                Account Active
              </label>
            )}
          </div>
          {form.twoFactorEnabled && (
            <Field label="Verification Code (6 digits)" hint="In production this should be backed by TOTP authenticator secrets.">
              <input
                className={`${inputCls} font-mono`}
                maxLength={6}
                value={form.twoFactorSecret}
                onChange={(e) => setForm((f) => ({ ...f, twoFactorSecret: e.target.value }))}
              />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Administrator</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
