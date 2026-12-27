import React, { useRef, useState } from 'react';
import { Bell, CheckCheck, Download, Plus, Shield, Trash2, Upload } from 'lucide-react';
import { Button, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  createOrUpdateEmployee,
  exportFullBackup,
  markAllNotificationsRead,
  markNotificationRead,
  restoreFullBackup,
  saveShopSettings,
  updateOwnProfile,
  wipeDatabaseForFreshStart,
} from '../db/repository.ts';
import { downloadJson } from '../lib/csv.ts';
import { formatDateTime, getPaymentMethodLabel, getRoleLabel } from '../lib/money.ts';
import { userCreateSchema } from '../lib/validation.ts';
import type { PaymentMethod, PublicUser, UserRole } from '../types/pos.ts';

// ==============================
// 1. EMPLOYEES & USER MANAGEMENT
// ==============================
export const EmployeesPage: React.FC = () => {
  const { user, snapshot, refresh, notify } = useStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PublicUser | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '+234 ',
    role: 'cashier' as UserRole,
    password: '',
    active: true,
    canAuthorizeReturns: false,
  });

  if (!snapshot || !user) return null;

  const openModal = (u?: PublicUser) => {
    setEditing(u ?? null);
    setForm({
      fullName: u?.fullName ?? '',
      username: u?.username ?? '',
      email: u?.email ?? '',
      phone: u?.phone ?? '+234 ',
      role: u?.role ?? 'cashier',
      password: '',
      active: u?.active ?? true,
      canAuthorizeReturns: u?.canAuthorizeReturns ?? false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) {
      const parsed = userCreateSchema.safeParse(form);
      if (!parsed.success) {
        notify('error', 'Validation Error', parsed.error.issues[0]?.message);
        return;
      }
    }
    try {
      await createOrUpdateEmployee(user, { id: editing?.id, ...form });
      await refresh(user);
      setModalOpen(false);
      notify('success', editing ? 'Employee Updated' : 'Employee Added', form.fullName);
    } catch (err) {
      notify('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save staff account.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees &amp; Users</h1>
          <p className="text-sm text-slate-500">Manage staff accounts, roles, and return authorization permissions</p>
        </div>
        <Button variant="emerald" size="sm" onClick={() => openModal()}>
          <Plus className="h-3.5 w-3.5" /> Add Employee
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Staff Member</th>
                <th className="px-4 py-3 font-medium">Username</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Returns Access</th>
                <th className="px-4 py-3 font-medium">Last Login</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.fullName}</div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">{u.username}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{getRoleLabel(u.role)}</td>
                  <td className="px-4 py-3 text-slate-600">{u.canAuthorizeReturns || u.role !== 'cashier' ? 'Authorized' : 'No'}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {u.lastLoginAt ? formatDateTime(u.lastLoginAt, snapshot.settings.dateFormat) : 'Never'}
                  </td>
                  <td className={`px-4 py-3 font-medium ${u.active ? 'text-emerald-700' : 'text-red-700'}`}>
                    {u.active ? 'Active' : 'Disabled'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openModal(u)} className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Employee' : 'Add Employee'}>
        <form onSubmit={handleSave} className="space-y-3">
          <Field label="Full Name" required>
            <input className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Username" required>
              <input className={inputCls} value={form.username} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
            </Field>
            <Field label="Role" required>
              <select className={inputCls} value={form.role} disabled={editing?.role === 'owner'} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
                <option value="cashier">Cashier / Sales Attendant</option>
                <option value="manager">Manager</option>
                {editing?.role === 'owner' && <option value="owner">Shop Owner</option>}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email" required>
              <input type="email" className={inputCls} value={form.email} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </Field>
            <Field label="Phone">
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
          </div>
          <Field label={editing ? 'Reset Password (optional)' : 'Password'} required={!editing}>
            <input type="password" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Minimum 6 characters" required={!editing} />
          </Field>
          <div className="flex flex-wrap gap-4 pt-1 text-xs">
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={form.canAuthorizeReturns} onChange={(e) => setForm({ ...form, canAuthorizeReturns: e.target.checked })} />
              Can authorize returns
            </label>
            {editing?.role !== 'owner' && (
              <label className="flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                Account active
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald">Save Account</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ==============================
// 2. NOTIFICATIONS
// ==============================
export const NotificationsPage: React.FC = () => {
  const { user, snapshot, refresh, navigate } = useStore();
  if (!snapshot || !user) return null;

  const handleMarkAll = async () => {
    await markAllNotificationsRead();
    await refresh(user);
  };

  const handleOpen = async (id: string, entityType?: string) => {
    await markNotificationRead(id);
    await refresh(user);
    if (entityType === 'product') navigate('inventory');
    else if (entityType === 'supplier') navigate('suppliers');
    else if (entityType === 'expense') navigate('expenses');
    else if (entityType === 'shift') navigate('shifts');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications &amp; Alerts</h1>
          <p className="text-sm text-slate-500">Low stock, expiry warnings, large discounts, expenses, and register discrepancies</p>
        </div>
        <Button variant="secondary" size="sm" onClick={handleMarkAll}>
          <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
        </Button>
      </div>

      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {snapshot.notifications.map((n) => (
          <button
            key={n.id}
            onClick={() => handleOpen(n.id, n.entityType)}
            className={`flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50 ${
              !n.isRead ? 'bg-blue-50/40' : ''
            }`}
          >
            <div className="flex items-start gap-3">
              <Bell
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  n.severity === 'critical' ? 'text-red-600' : n.severity === 'warning' ? 'text-amber-600' : 'text-blue-600'
                }`}
              />
              <div>
                <p className={`text-sm ${!n.isRead ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>
                  {n.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  {formatDateTime(n.createdAt, snapshot.settings.dateFormat)}
                </p>
              </div>
            </div>
            {!n.isRead && <span className="shrink-0 text-[11px] font-semibold text-blue-700">Unread</span>}
          </button>
        ))}
        {snapshot.notifications.length === 0 && (
          <p className="py-12 text-center text-sm text-slate-500">All clear — no notifications yet.</p>
        )}
      </div>
    </div>
  );
};

// ==============================
// 3. SHOP SETTINGS & DATA MANAGEMENT
// ==============================
export const SettingsPage: React.FC = () => {
  const { user, snapshot, refresh, notify, logout } = useStore();
  const [form, setForm] = useState(snapshot?.settings ?? null);
  const [saving, setSaving] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);

  if (!snapshot || !user || !form) return null;

  const toggleMethod = (m: PaymentMethod) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.enabledPaymentMethods.includes(m);
      const next = exists
        ? prev.enabledPaymentMethods.filter((x) => x !== m)
        : [...prev.enabledPaymentMethods, m];
      return { ...prev, enabledPaymentMethods: next.length > 0 ? next : ['cash'] };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveShopSettings(user, form);
      await refresh(user);
      notify('success', 'Settings Saved', 'Shop configuration updated.');
    } catch (err) {
      notify('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportFullBackup(user);
      downloadJson(`nairatill-backup-${new Date().toISOString().slice(0, 10)}`, payload);
      notify('success', 'Backup Exported', 'Full local database JSON downloaded.');
    } catch (err) {
      notify('error', 'Backup Failed', err instanceof Error ? err.message : 'Unable to export backup.');
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.confirm('Restoring a backup replaces current local records. Continue?')) {
      e.target.value = '';
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      await restoreFullBackup(user, parsed);
      await refresh(user);
      notify('success', 'Backup Restored', 'All validated records have been restored.');
    } catch (err) {
      notify('error', 'Restore Failed', err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleFreshReset = async () => {
    if (!window.confirm('Erase all local records (including sample data) and start a fresh real shop setup?')) return;
    await wipeDatabaseForFreshStart();
    logout();
    window.location.reload();
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Shop Settings &amp; Data</h1>
          <p className="text-sm text-slate-500">Defaults set for Nigerian retail operations (NGN ₦ · Africa/Lagos · DD/MM/YYYY)</p>
        </div>
        <Button type="submit" variant="emerald" disabled={saving}>{saving ? 'Saving...' : 'Save Settings'}</Button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Business Profile</h2>
          <Field label="Shop Name"><input className={inputCls} value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} /></Field>
          <Field label="Tagline"><input className={inputCls} value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} /></Field>
          <Field label="Address"><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Email"><input className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <Field label="Operating Hours"><input className={inputCls} value={form.operatingHours} onChange={(e) => setForm({ ...form, operatingHours: e.target.value })} /></Field>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Locale, Currency &amp; Receipts</h2>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Symbol"><input className={inputCls} value={form.currencySymbol} onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })} /></Field>
            <Field label="Code"><input className={inputCls} value={form.currencyCode} onChange={(e) => setForm({ ...form, currencyCode: e.target.value })} /></Field>
            <Field label="Receipt Prefix"><input className={inputCls} value={form.receiptPrefix} onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Time Zone"><input className={inputCls} value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })} /></Field>
            <Field label="Date Format">
              <select className={inputCls} value={form.dateFormat} onChange={(e) => setForm({ ...form, dateFormat: e.target.value as typeof form.dateFormat })}>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Thermal Printer Width">
              <select className={inputCls} value={form.thermalPaperWidth} onChange={(e) => setForm({ ...form, thermalPaperWidth: e.target.value as '58' | '80' })}>
                <option value="80">80mm Thermal</option>
                <option value="58">58mm Thermal</option>
              </select>
            </Field>
            <Field label="Default Tax / VAT (%)">
              <input type="number" min="0" max="50" step="0.1" className={`${inputCls} font-mono`} value={form.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: Number(e.target.value) || 0 })} />
            </Field>
          </div>
          <Field label="Receipt Footer Message">
            <textarea className={inputCls} rows={2} value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} />
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">POS Rules &amp; Alert Thresholds</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Max Cashier Discount (%)">
              <input type="number" min="0" max="100" className={`${inputCls} font-mono`} value={form.maxCashierDiscountPercent} onChange={(e) => setForm({ ...form, maxCashierDiscountPercent: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Low-Stock Default">
              <input type="number" min="0" className={`${inputCls} font-mono`} value={form.defaultLowStockThreshold} onChange={(e) => setForm({ ...form, defaultLowStockThreshold: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="High-Expense Alert">
              <input type="number" min="0" className={`${inputCls} font-mono`} value={form.highExpenseAlertAmount} onChange={(e) => setForm({ ...form, highExpenseAlertAmount: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Expiry Warning (Days)">
              <input type="number" min="1" className={`${inputCls} font-mono`} value={form.expiryWarningDays} onChange={(e) => setForm({ ...form, expiryWarningDays: Number(e.target.value) || 30 })} />
            </Field>
          </div>
          <div className="space-y-2 pt-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.taxInclusive} onChange={(e) => setForm({ ...form, taxInclusive: e.target.checked })} />
              Prices are tax-inclusive (VAT included in shelf price)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.allowCreditSales} onChange={(e) => setForm({ ...form, allowCreditSales: e.target.checked })} />
              Allow partial &amp; credit sales for registered customers
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.allowNegativeStock} onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })} />
              Allow selling below zero stock (owner override)
            </label>
          </div>
          <div className="pt-2">
            <p className="mb-1.5 text-xs font-medium text-slate-700">Enabled Payment Methods</p>
            <div className="flex flex-wrap gap-2">
              {(['cash', 'bank_transfer', 'pos_terminal', 'credit', 'other'] as PaymentMethod[]).map((m) => (
                <label key={m} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                  <input type="checkbox" checked={form.enabledPaymentMethods.includes(m)} onChange={() => toggleMethod(m)} />
                  {getPaymentMethodLabel(m)}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Data Management &amp; Recovery</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Export a complete JSON snapshot of all 30 local database stores or restore from a verified backup.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={handleExportBackup}>
              <Download className="h-3.5 w-3.5" /> Export Full Backup (JSON)
            </Button>
            <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={handleRestoreBackup} />
            <Button type="button" variant="secondary" size="sm" onClick={() => restoreRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Restore Backup
            </Button>
          </div>
          <div className="border-t border-slate-200 pt-4">
            <p className="text-xs font-semibold text-red-700">Start Fresh (Clear Local Data)</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Removes all local records including demo sample data and opens the first-run shop owner setup wizard.
            </p>
            <Button type="button" variant="danger" size="sm" className="mt-3" onClick={handleFreshReset}>
              <Trash2 className="h-3.5 w-3.5" /> Erase Data &amp; Start Fresh
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
};

// ==============================
// 4. USER PROFILE
// ==============================
export const ProfilePage: React.FC = () => {
  const { user, refresh, notify } = useStore();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateOwnProfile(user, {
        fullName,
        phone,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      await refresh(updated);
      setCurrentPassword('');
      setNewPassword('');
      notify('success', 'Profile Updated', newPassword ? 'Password changed securely.' : 'Details saved.');
    } catch (err) {
      notify('error', 'Update Failed', err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500">{user.email} · {getRoleLabel(user.role)}</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <Field label="Full Name" required>
          <input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </Field>
        <Field label="Phone Number">
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <div className="border-t border-slate-200 pt-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Change Password (optional)</h2>
          <div className="space-y-3">
            <Field label="Current Password">
              <input type="password" className={inputCls} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </Field>
            <Field label="New Password" hint="Minimum 6 characters">
              <input type="password" className={inputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
        </div>
      </form>
    </div>
  );
};

// ==============================
// 5. AUDIT LOGS
// ==============================
export const AuditLogsPage: React.FC = () => {
  const { snapshot } = useStore();
  const [search, setSearch] = useState('');
  if (!snapshot) return null;

  const filtered = snapshot.auditLogs.filter(
    (a) =>
      !search.trim() ||
      a.summary.toLowerCase().includes(search.toLowerCase()) ||
      a.userName.toLowerCase().includes(search.toLowerCase()) ||
      a.action.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Shield className="h-5 w-5 text-slate-700" /> Audit Logs
          </h1>
          <p className="text-sm text-slate-500">Immutable history of sensitive inventory, sales, financial, and account actions</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions, staff member, or details..." className={inputCls} />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">User / Role</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(a.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{a.userName}</div>
                    <div className="text-[11px] capitalize text-slate-500">{a.userRole}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{a.action}</td>
                  <td className="px-4 py-3 text-slate-700">{a.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
