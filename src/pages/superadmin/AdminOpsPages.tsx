import React, { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { StatusText } from '../../components/superAdminShared.tsx';
import { Button, Field, Modal, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import {
  replyAndUpdateSupportTicket,
  saveAnnouncement,
  savePlatformSettings,
} from '../../db/adminRepository.ts';
import { formatDateTime } from '../../lib/money.ts';
import type {
  ExpiredPolicy,
  PaymentProvider,
  PlatformAnnouncement,
  PlatformSettings,
  SupportTicket,
} from '../../types/superAdmin.ts';

export const AdminAnnouncementsPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformAnnouncement | null>(null);
  const [form, setForm] = useState({
    title: '',
    message: '',
    type: 'general' as PlatformAnnouncement['type'],
    targetScope: 'all' as PlatformAnnouncement['targetScope'],
    targetPlanId: '',
    status: 'published' as PlatformAnnouncement['status'],
    scheduledFor: '',
  });

  if (!snapshot) return null;

  const openNew = () => {
    setEditing(null);
    setForm({
      title: '',
      message: '',
      type: 'general',
      targetScope: 'all',
      targetPlanId: '',
      status: 'published',
      scheduledFor: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: PlatformAnnouncement) => {
    setEditing(a);
    setForm({
      title: a.title,
      message: a.message,
      type: a.type,
      targetScope: a.targetScope,
      targetPlanId: a.targetPlanId ?? '',
      status: a.status,
      scheduledFor: a.scheduledFor ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    try {
      await saveAnnouncement(admin, {
        id: editing?.id,
        title: form.title,
        message: form.message,
        type: form.type,
        targetScope: form.targetScope,
        targetPlanId: form.targetScope === 'plan' ? form.targetPlanId : undefined,
        status: form.status,
        scheduledFor: form.status === 'scheduled' ? form.scheduledFor : undefined,
      });
      await refresh();
      setModalOpen(false);
      notify('success', editing ? 'Announcement updated' : 'Announcement saved');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Notifications</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Broadcast maintenance alerts, feature releases, and billing notices directly to shop POS dashboards.
          </p>
        </div>
        {can('admin.announcements.manage') && (
          <Button size="sm" onClick={openNew}>
            <Plus className="h-4 w-4" />
            New Announcement
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {snapshot.announcements.map((a) => (
          <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-sm font-bold text-slate-900">{a.title}</h2>
                  <StatusText status={a.status} />
                  <span className="text-[11px] font-medium capitalize text-slate-500">
                    {a.type.replace(/_/g, ' ')} · Target: {a.targetScope}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{a.message}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  By {a.createdBy} · {formatDateTime(a.publishedAt ?? a.updatedAt)}
                </p>
              </div>
              {can('admin.announcements.manage') && (
                <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                  Edit
                </Button>
              )}
            </div>
          </div>
        ))}
        {snapshot.announcements.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-xs text-slate-500">
            No announcements published yet.
          </p>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Announcement' : 'Create Announcement'}>
        <form onSubmit={handleSave} className="space-y-3.5">
          <Field label="Title" required>
            <input className={inputCls} required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          </Field>
          <Field label="Message" required>
            <textarea className={inputCls} rows={4} required value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select className={inputCls} value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as PlatformAnnouncement['type'] }))}>
                <option value="general">General</option>
                <option value="maintenance">Maintenance</option>
                <option value="new_feature">New Feature</option>
                <option value="subscription">Subscription</option>
                <option value="security">Security</option>
                <option value="payment">Payment</option>
              </select>
            </Field>
            <Field label="Status">
              <select className={inputCls} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as PlatformAnnouncement['status'] }))}>
                <option value="published">Published (Live)</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Audience">
              <select className={inputCls} value={form.targetScope} onChange={(e) => setForm((f) => ({ ...f, targetScope: e.target.value as PlatformAnnouncement['targetScope'] }))}>
                <option value="all">All Businesses</option>
                <option value="plan">Specific Plan Tier</option>
              </select>
            </Field>
            {form.targetScope === 'plan' && (
              <Field label="Target Plan">
                <select className={inputCls} value={form.targetPlanId} onChange={(e) => setForm((f) => ({ ...f, targetPlanId: e.target.value }))}>
                  {snapshot.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Announcement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AdminSupportPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [statusFilter, setStatusFilter] = useState('all');
  const [active, setActive] = useState<SupportTicket | null>(null);
  const [nextStatus, setNextStatus] = useState<SupportTicket['status']>('in_progress');
  const [reply, setReply] = useState('');

  if (!snapshot) return null;

  const filtered = snapshot.tickets.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  const openTicket = (t: SupportTicket) => {
    setActive(t);
    setNextStatus(t.status);
    setReply('');
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !active) return;
    try {
      await replyAndUpdateSupportTicket(admin, active.id, nextStatus, reply);
      await refresh();
      setActive(null);
      notify('success', 'Support ticket updated');
    } catch (err) {
      notify('error', 'Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Support Center</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Respond to shop owner billing, technical, and account requests.
          </p>
        </div>
        <select className={`${inputCls} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Tickets</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Ticket #</th>
                <th className="px-4 py-3 font-semibold">Subject</th>
                <th className="px-4 py-3 font-semibold">Business</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Priority</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{t.ticketNumber}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{t.subject}</td>
                  <td className="px-4 py-3 text-slate-700">{t.businessName}</td>
                  <td className="px-4 py-3 capitalize text-slate-600">{t.category.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3">
                    <StatusText status={t.priority} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusText status={t.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{formatDateTime(t.updatedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="secondary" size="sm" onClick={() => openTicket(t)}>
                      View
                    </Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No support tickets found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title={active ? `${active.ticketNumber}: ${active.subject}` : ''}
        subtitle={active ? `${active.businessName} · ${active.requesterName} (${active.requesterEmail})` : ''}
        maxWidth="max-w-2xl"
      >
        {active && (
          <div className="space-y-4">
            <div className="max-h-64 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4">
              {active.replies.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-lg border p-3 text-xs ${
                    r.authorType === 'admin'
                      ? 'ml-6 border-emerald-200 bg-white'
                      : 'mr-6 border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {r.authorName} {r.authorType === 'admin' ? '(Platform Support)' : '(Shop)'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">{formatDateTime(r.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-700">{r.message}</p>
                </div>
              ))}
            </div>

            {can('admin.support.manage') && (
              <form onSubmit={handleReply} className="space-y-3">
                <Field label="Ticket Status">
                  <select className={inputCls} value={nextStatus} onChange={(e) => setNextStatus(e.target.value as SupportTicket['status'])}>
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </Field>
                <Field label="Reply Message">
                  <textarea className={inputCls} rows={3} placeholder="Type a response for the business owner..." value={reply} onChange={(e) => setReply(e.target.value)} />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setActive(null)}>
                    Close
                  </Button>
                  <Button type="submit">Update Ticket</Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export const AdminAuditLogsPage: React.FC = () => {
  const { snapshot } = useSuperAdmin();
  const [search, setSearch] = useState('');

  if (!snapshot) return null;
  const q = search.trim().toLowerCase();
  const filtered = snapshot.auditLogs.filter(
    (l) =>
      !q ||
      l.adminName.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.targetEntity.toLowerCase().includes(q) ||
      l.reason.toLowerCase().includes(q) ||
      l.correlationId.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Audit Logs</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Immutable administrative action log with correlation IDs, state diffs, and documented reasons.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className={`${inputCls} pl-9`} placeholder="Search admin, action, entity, reason..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Correlation ID</th>
                <th className="px-4 py-3 font-semibold">Administrator</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Reason</th>
                <th className="px-4 py-3 font-semibold">New State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(l.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">{l.correlationId}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{l.adminName}</td>
                  <td className="px-4 py-3 font-mono text-slate-800">{l.action}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {l.targetEntity} · <span className="font-mono text-[11px]">{l.targetId}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{l.reason || '—'}</td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-slate-500" title={l.newState}>
                    {l.newState ?? '—'}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No matching audit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [form, setForm] = useState<PlatformSettings | null>(snapshot?.settings ?? null);
  const [saving, setSaving] = useState(false);

  if (!snapshot || !form) return null;
  const editable = can('admin.settings.manage');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    setSaving(true);
    try {
      await savePlatformSettings(admin, form);
      await refresh();
      notify('success', 'Platform settings saved');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Settings</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Configure SaaS defaults, trial duration, expiration policy, billing providers, and notification rules.
          </p>
        </div>
        {editable && (
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Platform Settings'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* General */}
        <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">General Platform Identity</h2>
          <Field label="Platform Name">
            <input className={inputCls} disabled={!editable} value={form.platformName} onChange={(e) => setForm({ ...form, platformName: e.target.value })} />
          </Field>
          <Field label="Description">
            <input className={inputCls} disabled={!editable} value={form.platformDescription} onChange={(e) => setForm({ ...form, platformDescription: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Email">
              <input className={inputCls} disabled={!editable} value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
            </Field>
            <Field label="Support Phone">
              <input className={inputCls} disabled={!editable} value={form.supportPhone} onChange={(e) => setForm({ ...form, supportPhone: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Currency Symbol">
              <input className={inputCls} disabled={!editable} value={form.defaultCurrencySymbol} onChange={(e) => setForm({ ...form, defaultCurrencySymbol: e.target.value })} />
            </Field>
            <Field label="Currency Code">
              <input className={inputCls} disabled={!editable} value={form.defaultCurrencyCode} onChange={(e) => setForm({ ...form, defaultCurrencyCode: e.target.value })} />
            </Field>
            <Field label="Time Zone">
              <input className={inputCls} disabled={!editable} value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })} />
            </Field>
          </div>
        </div>

        {/* Registration & Subscription Policy */}
        <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Trial & Expiration Policy</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Default Plan on Signup">
              <select className={inputCls} disabled={!editable} value={form.defaultPlanId} onChange={(e) => setForm({ ...form, defaultPlanId: e.target.value })}>
                {snapshot.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Expired Subscription Policy">
              <select className={inputCls} disabled={!editable} value={form.expiredPolicy} onChange={(e) => setForm({ ...form, expiredPolicy: e.target.value as ExpiredPolicy })}>
                <option value="grace_period">Grace Period (then restricted)</option>
                <option value="read_only">Read-Only Access</option>
                <option value="restricted">Restricted Features</option>
                <option value="suspended">Suspend Access (preserve data)</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Default Free Trial Days">
              <input className={`${inputCls} font-mono`} type="number" min={0} disabled={!editable} value={form.defaultTrialDays} onChange={(e) => setForm({ ...form, defaultTrialDays: Number(e.target.value) })} />
            </Field>
            <Field label="Grace Period Days">
              <input className={`${inputCls} font-mono`} type="number" min={0} disabled={!editable} value={form.defaultGracePeriodDays} onChange={(e) => setForm({ ...form, defaultGracePeriodDays: Number(e.target.value) })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.registrationEnabled} onChange={(e) => setForm({ ...form, registrationEnabled: e.target.checked })} />
              Public Business Registration
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.freeTrialsEnabled} onChange={(e) => setForm({ ...form, freeTrialsEnabled: e.target.checked })} />
              Enable Free Trials
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.autoRenewEnabled} onChange={(e) => setForm({ ...form, autoRenewEnabled: e.target.checked })} />
              Allow Auto-Renewal
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.allowCancellation} onChange={(e) => setForm({ ...form, allowCancellation: e.target.checked })} />
              Allow Self-Service Cancellation
            </label>
          </div>
        </div>

        {/* Billing Providers */}
        <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Billing & Provider Architecture</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Active Provider">
              <select className={inputCls} disabled={!editable} value={form.activeProvider} onChange={(e) => setForm({ ...form, activeProvider: e.target.value as PaymentProvider })}>
                <option value="paystack">Paystack</option>
                <option value="flutterwave">Flutterwave</option>
                <option value="manual_bank">Manual Bank Transfer</option>
              </select>
            </Field>
            <Field label="Platform Tax / VAT (%)">
              <input className={`${inputCls} font-mono`} type="number" step="0.1" min={0} disabled={!editable} value={form.platformTaxRatePercent} onChange={(e) => setForm({ ...form, platformTaxRatePercent: Number(e.target.value) })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invoice Prefix">
              <input className={`${inputCls} font-mono`} disabled={!editable} value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} />
            </Field>
            <Field label="Next Invoice #">
              <input className={`${inputCls} font-mono`} type="number" disabled={!editable} value={form.nextInvoiceNumber} onChange={(e) => setForm({ ...form, nextInvoiceNumber: Number(e.target.value) })} />
            </Field>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">Production Payment Gateway Setup</p>
            <p className="mt-1 leading-relaxed">
              Do not paste secret API keys in browser settings. For live recurring charges, configure{' '}
              <span className="font-mono">PAYSTACK_SECRET_KEY</span> or{' '}
              <span className="font-mono">FLUTTERWAVE_SECRET_KEY</span> on a hosted backend server and verify
              webhooks via HMAC signatures before activating plans.
            </p>
          </div>
        </div>

        {/* Notifications */}
        <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Notification & Alert Rules</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Trial Reminder (days before)">
              <input className={`${inputCls} font-mono`} type="number" min={1} disabled={!editable} value={form.trialReminderDaysBefore} onChange={(e) => setForm({ ...form, trialReminderDaysBefore: Number(e.target.value) })} />
            </Field>
            <Field label="Renewal Reminder (days before)">
              <input className={`${inputCls} font-mono`} type="number" min={1} disabled={!editable} value={form.renewalReminderDaysBefore} onChange={(e) => setForm({ ...form, renewalReminderDaysBefore: Number(e.target.value) })} />
            </Field>
          </div>
          <div className="space-y-2 pt-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.emailNotificationsEnabled} onChange={(e) => setForm({ ...form, emailNotificationsEnabled: e.target.checked })} />
              Transactional Email Notifications (requires SMTP/Resend backend)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.failedPaymentAlerts} onChange={(e) => setForm({ ...form, failedPaymentAlerts: e.target.checked })} />
              Alert Administrators on Failed Payments
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!editable} checked={form.suspensionAlerts} onChange={(e) => setForm({ ...form, suspensionAlerts: e.target.checked })} />
              Alert Owners on Account Suspension
            </label>
          </div>
        </div>
      </div>
    </form>
  );
};
