import React, { useMemo, useState } from 'react';
import { History, Plus } from 'lucide-react';
import { StatusText, formatPlanLimit } from '../../components/superAdminShared.tsx';
import { Button, Field, Modal, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import { adminChangeSubscription, saveSubscriptionPlan } from '../../db/adminRepository.ts';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/money.ts';
import type {
  BillingInterval,
  BusinessSubscription,
  PlanFeatures,
  SubscriptionPlan,
} from '../../types/superAdmin.ts';

const FEATURE_LABELS: Array<{ key: keyof PlanFeatures; label: string }> = [
  { key: 'pos', label: 'POS Checkout' },
  { key: 'inventory', label: 'Inventory Management' },
  { key: 'basicReports', label: 'Basic Reports' },
  { key: 'expenses', label: 'Expenses Tracking' },
  { key: 'purchases', label: 'Purchases & Restock' },
  { key: 'customers', label: 'Customers CRM' },
  { key: 'suppliers', label: 'Suppliers Ledger' },
  { key: 'advancedReports', label: 'Advanced Analytics' },
  { key: 'financialReports', label: 'Financial P&L Reports' },
  { key: 'multiPayment', label: 'Split / Multi-Payment' },
  { key: 'multiBranch', label: 'Multi-Branch Ready' },
  { key: 'advancedPermissions', label: 'Advanced Permissions' },
  { key: 'prioritySupport', label: 'Priority Support' },
  { key: 'offlineSync', label: 'Offline Mode & Sync' },
];

const DEFAULT_FEATURES: PlanFeatures = {
  pos: true,
  inventory: true,
  basicReports: true,
  expenses: true,
  purchases: false,
  customers: true,
  suppliers: false,
  advancedReports: false,
  financialReports: false,
  multiPayment: false,
  multiBranch: false,
  advancedPermissions: false,
  prioritySupport: false,
  offlineSync: true,
};

export const AdminPlansPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [modalOpen, setModalOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [editing, setEditing] = useState<SubscriptionPlan | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    description: '',
    monthlyPrice: 0,
    quarterlyPrice: 0,
    annualPrice: 0,
    trialDurationDays: 14,
    maxEmployees: 5,
    maxBranches: 1,
    maxProducts: 500,
    maxMonthlyTransactions: 5000,
    storageAllowanceMb: 512,
    active: true,
    featured: false,
    displayOrder: 5,
    features: { ...DEFAULT_FEATURES },
  });

  if (!snapshot) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      description: '',
      monthlyPrice: 10000,
      quarterlyPrice: 27000,
      annualPrice: 96000,
      trialDurationDays: 14,
      maxEmployees: 5,
      maxBranches: 1,
      maxProducts: 500,
      maxMonthlyTransactions: 5000,
      storageAllowanceMb: 512,
      active: true,
      featured: false,
      displayOrder: snapshot.plans.length + 1,
      features: { ...DEFAULT_FEATURES },
    });
    setModalOpen(true);
  };

  const openEdit = (p: SubscriptionPlan) => {
    setEditing(p);
    setForm({
      name: p.name,
      code: p.code,
      description: p.description,
      monthlyPrice: p.monthlyPrice,
      quarterlyPrice: p.quarterlyPrice,
      annualPrice: p.annualPrice,
      trialDurationDays: p.trialDurationDays,
      maxEmployees: p.maxEmployees,
      maxBranches: p.maxBranches,
      maxProducts: p.maxProducts,
      maxMonthlyTransactions: p.maxMonthlyTransactions,
      storageAllowanceMb: p.storageAllowanceMb,
      active: p.active,
      featured: p.featured,
      displayOrder: p.displayOrder,
      features: { ...p.features },
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    try {
      await saveSubscriptionPlan(admin, { id: editing?.id, ...form });
      await refresh();
      setModalOpen(false);
      notify('success', editing ? 'New plan version saved' : 'Plan created', 'Existing subscribers retain their locked-in terms.');
    } catch (err) {
      notify('error', 'Failed to save plan', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscription Plans</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Every edit creates an immutable plan version snapshot so existing subscribers keep purchased pricing and limits.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setVersionsOpen(true)}>
            <History className="h-3.5 w-3.5" />
            Version History
          </Button>
          {can('admin.plans.manage') && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Create Plan
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        {snapshot.plans.map((p) => {
          const count = snapshot.subscriptions.filter((s) => s.planId === p.id).length;
          return (
            <div key={p.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{p.name}</h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    {p.code} · v{p.currentVersion}
                  </p>
                </div>
                <StatusText status={p.active ? 'active' : 'cancelled'} />
              </div>
              <p className="mt-2 min-h-[36px] text-xs text-slate-500">{p.description}</p>

              <div className="mt-4 border-y border-slate-100 py-3">
                <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {formatCurrency(p.monthlyPrice, sym, false)}
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  Qtr: {formatCurrency(p.quarterlyPrice, sym, false)} · Yr: {formatCurrency(p.annualPrice, sym, false)}
                </p>
              </div>

              <div className="mt-3 flex-1 space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Employees</span>
                  <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxEmployees)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Products</span>
                  <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxProducts)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Branches</span>
                  <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxBranches)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Trial Duration</span>
                  <strong className="font-mono text-slate-900">{p.trialDurationDays} days</strong>
                </div>
                <div className="flex justify-between">
                  <span>Subscribers</span>
                  <strong className="font-mono text-emerald-700">{count}</strong>
                </div>
              </div>

              {can('admin.plans.manage') && (
                <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={() => openEdit(p)}>
                  Edit Plan (New Version)
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Create / Edit Plan Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name} (Creates v${editing.currentVersion + 1})` : 'Create Subscription Plan'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Plan Name" required>
              <input className={inputCls} required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Plan Code" required>
              <input className={inputCls} required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} />
            </Field>
          </div>
          <Field label="Description">
            <input className={inputCls} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={`Monthly (${sym})`} required>
              <input className={`${inputCls} font-mono`} type="number" min={0} value={form.monthlyPrice} onChange={(e) => setForm((f) => ({ ...f, monthlyPrice: Number(e.target.value) }))} />
            </Field>
            <Field label={`Quarterly (${sym})`} required>
              <input className={`${inputCls} font-mono`} type="number" min={0} value={form.quarterlyPrice} onChange={(e) => setForm((f) => ({ ...f, quarterlyPrice: Number(e.target.value) }))} />
            </Field>
            <Field label={`Annual (${sym})`} required>
              <input className={`${inputCls} font-mono`} type="number" min={0} value={form.annualPrice} onChange={(e) => setForm((f) => ({ ...f, annualPrice: Number(e.target.value) }))} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Max Employees" hint="-1 = unlimited">
              <input className={`${inputCls} font-mono`} type="number" value={form.maxEmployees} onChange={(e) => setForm((f) => ({ ...f, maxEmployees: Number(e.target.value) }))} />
            </Field>
            <Field label="Max Products" hint="-1 = unlimited">
              <input className={`${inputCls} font-mono`} type="number" value={form.maxProducts} onChange={(e) => setForm((f) => ({ ...f, maxProducts: Number(e.target.value) }))} />
            </Field>
            <Field label="Max Branches">
              <input className={`${inputCls} font-mono`} type="number" min={1} value={form.maxBranches} onChange={(e) => setForm((f) => ({ ...f, maxBranches: Number(e.target.value) }))} />
            </Field>
            <Field label="Trial Days">
              <input className={`${inputCls} font-mono`} type="number" min={0} value={form.trialDurationDays} onChange={(e) => setForm((f) => ({ ...f, trialDurationDays: Number(e.target.value) }))} />
            </Field>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700">Included Features</p>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              {FEATURE_LABELS.map((feat) => (
                <label key={feat.key} className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.features[feat.key]}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        features: { ...f.features, [feat.key]: e.target.checked },
                      }))
                    }
                  />
                  {feat.label}
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Plan active for new subscriptions
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Plan Version</Button>
          </div>
        </form>
      </Modal>

      {/* Version History Modal */}
      <Modal open={versionsOpen} onClose={() => setVersionsOpen(false)} title="Immutable Plan Version Snapshots" maxWidth="max-w-3xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Plan</th>
                <th className="px-3 py-2 font-semibold">Ver</th>
                <th className="px-3 py-2 text-right font-semibold">Monthly</th>
                <th className="px-3 py-2 text-right font-semibold">Employees</th>
                <th className="px-3 py-2 text-right font-semibold">Products</th>
                <th className="px-3 py-2 font-semibold">Created By</th>
                <th className="px-3 py-2 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.planVersions.map((v) => (
                <tr key={v.id}>
                  <td className="px-3 py-2 font-medium text-slate-900">{v.planName}</td>
                  <td className="px-3 py-2 font-mono">v{v.version}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(v.monthlyPrice, sym, false)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatPlanLimit(v.maxEmployees)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatPlanLimit(v.maxProducts)}</td>
                  <td className="px-3 py-2 text-slate-600">{v.createdBy}</td>
                  <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{formatDateTime(v.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
};

export const AdminSubscriptionsPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify, navigate } = useSuperAdmin();
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<BusinessSubscription | null>(null);
  const [action, setAction] = useState<'change_plan' | 'extend' | 'grant_free' | 'cancel' | 'suspend' | 'activate'>('extend');
  const [planId, setPlanId] = useState('');
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState('');

  if (!snapshot) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;

  const filtered = snapshot.subscriptions.filter((s) => statusFilter === 'all' || s.status === statusFilter);

  const openAction = (sub: BusinessSubscription, nextAction: typeof action) => {
    setSelected(sub);
    setAction(nextAction);
    setPlanId(sub.planId);
    setInterval(sub.billingInterval);
    setDays(30);
    setReason('');
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !selected) return;
    try {
      await adminChangeSubscription(admin, {
        subscriptionId: selected.id,
        action,
        planId,
        interval,
        durationDays: days,
        reason,
      });
      await refresh();
      setSelected(null);
      notify('success', 'Subscription updated');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscriptions</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Upgrade, downgrade, extend, cancel, suspend, or grant complimentary duration with required audit reasons.
          </p>
        </div>
        <select className={`${inputCls} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="free">Free</option>
          <option value="past_due">Past Due</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Business</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Interval</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Expires</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <button
                      onClick={() => navigate('business_detail', s.shopId)}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      {s.businessName}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{s.planName}</td>
                  <td className="px-4 py-3 capitalize text-slate-600">{s.billingInterval}</td>
                  <td className="px-4 py-3">
                    <StatusText status={s.status} />
                    {s.isComplimentary && <span className="ml-1.5 text-[11px] text-slate-400">(Free Grant)</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatCurrency(s.amount, sym, false)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">{formatDate(s.expiresAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {can('admin.subscriptions.manage') && (
                        <>
                          <Button variant="secondary" size="sm" onClick={() => openAction(s, 'change_plan')}>
                            Plan
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openAction(s, 'extend')}>
                            Extend
                          </Button>
                        </>
                      )}
                      {can('admin.subscriptions.grant_free') && (
                        <Button variant="secondary" size="sm" onClick={() => openAction(s, 'grant_free')}>
                          Grant Free
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subscription History Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Subscription Changes</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Business</th>
                <th className="px-4 py-2.5 font-semibold">Action</th>
                <th className="px-4 py-2.5 font-semibold">Plan</th>
                <th className="px-4 py-2.5 font-semibold">Reason</th>
                <th className="px-4 py-2.5 font-semibold">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.history.slice(0, 12).map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">{formatDateTime(h.createdAt)}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{h.businessName}</td>
                  <td className="px-4 py-2.5 capitalize text-slate-700">{h.action.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-600">{h.newPlanName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{h.reason}</td>
                  <td className="px-4 py-2.5 text-slate-500">{h.performedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Action Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Manage Subscription: ${selected?.businessName ?? ''}`}
      >
        <form onSubmit={handleApply} className="space-y-4">
          <Field label="Action">
            <select
              className={inputCls}
              value={action}
              onChange={(e) => setAction(e.target.value as typeof action)}
            >
              <option value="change_plan">Change Plan (Upgrade / Downgrade)</option>
              <option value="extend">Extend Expiry Date</option>
              {can('admin.subscriptions.grant_free') && (
                <option value="grant_free">Grant Complimentary Free Access</option>
              )}
              <option value="activate">Activate</option>
              <option value="suspend">Suspend</option>
              <option value="cancel">Cancel</option>
            </select>
          </Field>
          {(action === 'change_plan' || action === 'grant_free') && (
            <Field label="Target Plan">
              <select className={inputCls} value={planId} onChange={(e) => setPlanId(e.target.value)}>
                {snapshot.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatCurrency(p.monthlyPrice, sym, false)}/mo
                  </option>
                ))}
              </select>
            </Field>
          )}
          {action === 'change_plan' && (
            <Field label="Billing Interval">
              <select className={inputCls} value={interval} onChange={(e) => setInterval(e.target.value as BillingInterval)}>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </Field>
          )}
          {(action === 'extend' || action === 'grant_free') && (
            <Field label="Duration (Days)">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[7, 30, 90, 180, 365].map((d) => (
                  <Button key={d} type="button" size="sm" variant={days === d ? 'primary' : 'secondary'} onClick={() => setDays(d)}>
                    {d === 180 ? '6 mo' : d === 365 ? '1 yr' : `${d}d`}
                  </Button>
                ))}
              </div>
              <input className={`${inputCls} font-mono`} type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} />
            </Field>
          )}
          <Field label="Required Administrative Reason" required>
            <textarea className={inputCls} rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSelected(null)}>
              Cancel
            </Button>
            <Button type="submit">Apply Change</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AdminTrialsPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify, navigate } = useSuperAdmin();
  const [extending, setExtending] = useState<BusinessSubscription | null>(null);
  const [days, setDays] = useState(14);
  const [reason, setReason] = useState('Extended evaluation trial requested by business owner');

  const trials = useMemo(() => {
    if (!snapshot) return { active: [], expired: [], converted: 0, rate: 0 };
    const active = snapshot.subscriptions.filter((s) => s.status === 'trial');
    const expired = snapshot.subscriptions.filter((s) => s.isTrial && s.status === 'expired');
    const started = snapshot.history.filter((h) => h.action === 'trial_started').length || active.length + expired.length;
    const converted = snapshot.history.filter((h) => h.action === 'upgraded' && h.previousStatus === 'trial').length;
    const rate = started > 0 ? Math.round((converted / started) * 100) : 0;
    return { active, expired, converted, rate };
  }, [snapshot]);

  if (!snapshot) return null;

  const handleExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !extending) return;
    try {
      await adminChangeSubscription(admin, {
        subscriptionId: extending.id,
        action: 'extend',
        durationDays: days,
        reason,
      });
      await refresh();
      setExtending(null);
      notify('success', `Trial extended by ${days} days`);
    } catch (err) {
      notify('error', 'Failed to extend trial', err instanceof Error ? err.message : undefined);
    }
  };

  const rows = [...trials.active, ...trials.expired];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Free Trial Management</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Monitor active trials, expiring evaluations, conversion rate, and manual trial extensions. Business data is never deleted when a trial expires.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Trials</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">{trials.active.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Expired Trials</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-red-700 tabular-nums">{trials.expired.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Converted to Paid</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{trials.converted}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Conversion Rate</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums">{trials.rate}%</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Business</th>
                <th className="px-4 py-3 font-semibold">Trial Plan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Started</th>
                <th className="px-4 py-3 font-semibold">Trial Ends</th>
                <th className="px-4 py-3 text-right font-semibold">Days Left</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((t) => {
                const daysLeft = Math.ceil((new Date(t.expiresAt).getTime() - Date.now()) / 86400000);
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => navigate('business_detail', t.shopId)}
                        className="font-semibold text-emerald-700 hover:underline"
                      >
                        {t.businessName}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{t.planName}</td>
                    <td className="px-4 py-3">
                      <StatusText status={t.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                      {formatDate(t.trialStartsAt ?? t.startsAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums">{formatDate(t.expiresAt)}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${daysLeft <= 3 ? 'text-red-700' : 'text-slate-900'}`}>
                      {daysLeft > 0 ? `${daysLeft}d` : 'Expired'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {can('admin.trials.manage') && (
                        <Button variant="secondary" size="sm" onClick={() => setExtending(t)}>
                          Extend Trial
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No active or expired trials found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(extending)} onClose={() => setExtending(null)} title="Extend Free Trial" subtitle={extending?.businessName}>
        <form onSubmit={handleExtend} className="space-y-4">
          <Field label="Extension Days" required>
            <input className={`${inputCls} font-mono`} type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value) || 7)} />
          </Field>
          <Field label="Reason" required>
            <textarea className={inputCls} rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setExtending(null)}>
              Cancel
            </Button>
            <Button type="submit">Extend Trial</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
