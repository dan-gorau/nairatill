import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Search } from 'lucide-react';
import { StatusText } from '../../components/superAdminShared.tsx';
import { Button, EmptyState, Field, Modal, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import {
  adminChangeSubscription,
  updateBusinessDetails,
  updateBusinessTenantStatus,
} from '../../db/adminRepository.ts';
import { downloadCsv } from '../../lib/csv.ts';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/money.ts';
import type { BillingInterval } from '../../types/superAdmin.ts';

const PAGE_SIZE = 10;

export const AdminBusinessesPage: React.FC = () => {
  const { snapshot, navigate } = useSuperAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'recent' | 'sales' | 'name'>('recent');
  const [page, setPage] = useState(1);

  const sym = snapshot?.settings.defaultCurrencySymbol ?? '₦';

  const rows = useMemo(() => {
    if (!snapshot) return [];
    const subMap = new Map(snapshot.subscriptions.map((s) => [s.shopId, s]));
    return snapshot.tenants
      .map((t) => ({ tenant: t, sub: subMap.get(t.id) }))
      .filter(({ tenant, sub }) => {
        const q = search.trim().toLowerCase();
        if (
          q &&
          !tenant.businessName.toLowerCase().includes(q) &&
          !tenant.ownerName.toLowerCase().includes(q) &&
          !tenant.ownerEmail.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (statusFilter !== 'all') {
          if (statusFilter === 'suspended' && tenant.accountStatus !== 'suspended' && sub?.status !== 'suspended') {
            return false;
          } else if (statusFilter !== 'suspended' && sub?.status !== statusFilter) {
            return false;
          }
        }
        if (planFilter !== 'all' && sub?.planId !== planFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'sales') return b.tenant.totalSalesVolume - a.tenant.totalSalesVolume;
        if (sortBy === 'name') return a.tenant.businessName.localeCompare(b.tenant.businessName);
        return b.tenant.registeredAt.localeCompare(a.tenant.registeredAt);
      });
  }, [snapshot, search, statusFilter, planFilter, sortBy]);

  if (!snapshot) return null;
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportBusinesses = () => {
    downloadCsv(
      'platform-businesses',
      ['Business', 'Owner', 'Email', 'Plan', 'Subscription Status', 'Account Status', 'Users', 'Products', 'Sales Volume', 'Registered'],
      rows.map(({ tenant, sub }) => [
        tenant.businessName,
        tenant.ownerName,
        tenant.ownerEmail,
        sub?.planName ?? '—',
        sub?.status ?? '—',
        tenant.accountStatus,
        tenant.employeeCount,
        tenant.productCount,
        tenant.totalSalesVolume,
        formatDate(tenant.registeredAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Registered Businesses</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {rows.length} tenant store{rows.length === 1 ? '' : 's'} registered on the platform.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={exportBusinesses}>
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search business, owner, email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className={inputCls}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="free">Free</option>
          <option value="past_due">Past Due</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          className={inputCls}
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Plans</option>
          {snapshot.plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          className={inputCls}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'recent' | 'sales' | 'name')}
        >
          <option value="recent">Sort: Most Recent</option>
          <option value="sales">Sort: Highest Sales Volume</option>
          <option value="name">Sort: Business Name (A–Z)</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {pageRows.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No businesses match your filters"
              description="Try clearing the search query or selecting a different subscription status."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Business</th>
                  <th className="px-4 py-3 font-semibold">Owner</th>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Users</th>
                  <th className="px-4 py-3 text-right font-semibold">Products</th>
                  <th className="px-4 py-3 text-right font-semibold">Sales Volume</th>
                  <th className="px-4 py-3 font-semibold">Expiry</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map(({ tenant, sub }) => (
                  <tr key={tenant.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{tenant.businessName}</p>
                      <p className="text-[11px] text-slate-500">{tenant.businessType}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{tenant.ownerName}</p>
                      <p className="text-[11px] text-slate-500">{tenant.ownerEmail}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">{sub?.planName ?? '—'}</td>
                    <td className="px-4 py-3">
                      <StatusText status={tenant.accountStatus === 'suspended' ? 'suspended' : sub?.status ?? 'active'} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{tenant.employeeCount}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{tenant.productCount}</td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatCurrency(tenant.totalSalesVolume, sym, false)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                      {sub ? formatDate(sub.expiresAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => navigate('business_detail', tenant.id)}>
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminBusinessDetailPage: React.FC<{ shopId?: string }> = ({ shopId }) => {
  const { admin, snapshot, navigate, refresh, can, notify } = useSuperAdmin();
  const [statusModal, setStatusModal] = useState<'suspend' | 'activate' | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [subModal, setSubModal] = useState<'change_plan' | 'extend' | 'grant_free' | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [durationDays, setDurationDays] = useState(30);
  const [subReason, setSubReason] = useState('');

  const tenant = snapshot?.tenants.find((t) => t.id === shopId);
  const sub = snapshot?.subscriptions.find((s) => s.shopId === shopId);
  const [editForm, setEditForm] = useState({
    businessName: tenant?.businessName ?? '',
    ownerName: tenant?.ownerName ?? '',
    ownerEmail: tenant?.ownerEmail ?? '',
    ownerPhone: tenant?.ownerPhone ?? '',
    address: tenant?.address ?? '',
    businessType: tenant?.businessType ?? '',
  });

  if (!snapshot || !tenant) {
    return (
      <EmptyState
        title="Business not found"
        description="The requested tenant record could not be located."
        action={<Button onClick={() => navigate('businesses')}>Back to Businesses</Button>}
      />
    );
  }

  const sym = snapshot.settings.defaultCurrencySymbol;
  const bizPayments = snapshot.payments.filter((p) => p.shopId === tenant.id);
  const bizHistory = snapshot.history.filter((h) => h.shopId === tenant.id);

  const handleStatusConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !statusModal) return;
    try {
      await updateBusinessTenantStatus(admin, tenant.id, statusModal === 'suspend' ? 'suspended' : 'active', statusReason);
      await refresh();
      setStatusModal(null);
      setStatusReason('');
      notify('success', `Business ${statusModal === 'suspend' ? 'suspended' : 'activated'}`);
    } catch (err) {
      notify('error', 'Action failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    try {
      await updateBusinessDetails(admin, tenant.id, editForm);
      await refresh();
      setEditOpen(false);
      notify('success', 'Business details updated');
    } catch (err) {
      notify('error', 'Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSubAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !sub || !subModal) return;
    try {
      await adminChangeSubscription(admin, {
        subscriptionId: sub.id,
        action: subModal,
        planId: selectedPlanId || sub.planId,
        interval,
        durationDays,
        reason: subReason,
      });
      await refresh();
      setSubModal(null);
      setSubReason('');
      notify('success', 'Subscription updated');
    } catch (err) {
      notify('error', 'Failed to update subscription', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('businesses')}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{tenant.businessName}</h1>
            <p className="text-xs text-slate-500">
              {tenant.ownerName} · {tenant.ownerEmail} · Registered {formatDate(tenant.registeredAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {can('admin.businesses.manage') && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditForm({
                  businessName: tenant.businessName,
                  ownerName: tenant.ownerName,
                  ownerEmail: tenant.ownerEmail,
                  ownerPhone: tenant.ownerPhone,
                  address: tenant.address,
                  businessType: tenant.businessType,
                });
                setEditOpen(true);
              }}
            >
              Edit Details
            </Button>
          )}
          {can('admin.businesses.suspend') && (
            <Button
              variant={tenant.accountStatus === 'suspended' ? 'emerald' : 'danger'}
              size="sm"
              onClick={() => setStatusModal(tenant.accountStatus === 'suspended' ? 'activate' : 'suspend')}
            >
              {tenant.accountStatus === 'suspended' ? 'Reactivate Business' : 'Suspend Business'}
            </Button>
          )}
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Account Status</p>
          <div className="mt-2">
            <StatusText status={tenant.accountStatus} />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Current Plan</p>
          <p className="mt-1.5 text-sm font-bold text-slate-900">{sub?.planName ?? 'None'}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Users</p>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">{tenant.employeeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Products</p>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">{tenant.productCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Transactions</p>
          <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">{tenant.transactionCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sales Volume</p>
          <p className="mt-1.5 font-mono text-base font-bold text-emerald-700 tabular-nums">
            {formatCurrency(tenant.totalSalesVolume, sym, false)}
          </p>
        </div>
      </div>

      {tenant.accountStatus === 'suspended' && tenant.suspensionReason && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <strong>Suspension reason:</strong> {tenant.suspensionReason}
        </div>
      )}

      {/* Subscription Controls */}
      {sub && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Subscription Details</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Status: <StatusText status={sub.status} /> · Expires{' '}
                <span className="font-mono">{formatDate(sub.expiresAt)}</span>
                {sub.isComplimentary && ' · Complimentary grant'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {can('admin.subscriptions.manage') && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSelectedPlanId(sub.planId);
                      setInterval(sub.billingInterval);
                      setSubModal('change_plan');
                    }}
                  >
                    Change Plan
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDurationDays(30);
                      setSubModal('extend');
                    }}
                  >
                    Extend Duration
                  </Button>
                </>
              )}
              {can('admin.subscriptions.grant_free') && (
                <Button
                  size="sm"
                  onClick={() => {
                    setSelectedPlanId(sub.planId);
                    setDurationDays(30);
                    setSubModal('grant_free');
                  }}
                >
                  Grant Free Access
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-slate-500">Billing Amount</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(sub.amount, sym)} / {sub.billingInterval}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Product Limit</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900">
                {sub.termsSnapshot.maxProducts < 0 ? 'Unlimited' : sub.termsSnapshot.maxProducts}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Employee Limit</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900">
                {sub.termsSnapshot.maxEmployees < 0 ? 'Unlimited' : sub.termsSnapshot.maxEmployees}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Plan Version Snapshot</p>
              <p className="mt-0.5 font-mono text-slate-700">{sub.planVersionId}</p>
            </div>
          </div>
        </div>
      )}

      {/* Payment & Subscription History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Payment History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Reference</th>
                  <th className="px-4 py-2.5 font-semibold">Plan</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bizPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{p.reference}</td>
                    <td className="px-4 py-2.5 text-slate-700">{p.planName}</td>
                    <td className="px-4 py-2.5">
                      <StatusText status={p.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium tabular-nums">
                      {formatCurrency(p.totalPaid, sym)}
                    </td>
                  </tr>
                ))}
                {bizPayments.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No payments recorded for this business.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Subscription Activity Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {bizHistory.map((h) => (
              <div key={h.id} className="px-5 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 capitalize">{h.action.replace(/_/g, ' ')}</span>
                  <span className="font-mono text-slate-400 tabular-nums">{formatDateTime(h.createdAt)}</span>
                </div>
                <p className="mt-0.5 text-slate-600">{h.reason}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">By {h.performedByName}</p>
              </div>
            ))}
            {bizHistory.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-slate-500">No history entries yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Status Modal */}
      <Modal
        open={Boolean(statusModal)}
        onClose={() => setStatusModal(null)}
        title={statusModal === 'suspend' ? 'Suspend Business Account' : 'Reactivate Business Account'}
        subtitle={tenant.businessName}
      >
        <form onSubmit={handleStatusConfirm} className="space-y-4">
          <Field label="Administrative Reason" required>
            <textarea
              className={inputCls}
              rows={3}
              required
              placeholder="Document the reason for the audit log..."
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setStatusModal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant={statusModal === 'suspend' ? 'danger' : 'emerald'}>
              Confirm
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Details Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Business Details">
        <form onSubmit={handleEditSave} className="space-y-3">
          <Field label="Business Name" required>
            <input
              className={inputCls}
              required
              value={editForm.businessName}
              onChange={(e) => setEditForm((f) => ({ ...f, businessName: e.target.value }))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Owner Name" required>
              <input
                className={inputCls}
                required
                value={editForm.ownerName}
                onChange={(e) => setEditForm((f) => ({ ...f, ownerName: e.target.value }))}
              />
            </Field>
            <Field label="Business Type">
              <input
                className={inputCls}
                value={editForm.businessType}
                onChange={(e) => setEditForm((f) => ({ ...f, businessType: e.target.value }))}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email">
              <input
                className={inputCls}
                value={editForm.ownerEmail}
                onChange={(e) => setEditForm((f) => ({ ...f, ownerEmail: e.target.value }))}
              />
            </Field>
            <Field label="Phone">
              <input
                className={inputCls}
                value={editForm.ownerPhone}
                onChange={(e) => setEditForm((f) => ({ ...f, ownerPhone: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Address">
            <input
              className={inputCls}
              value={editForm.address}
              onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Subscription Action Modal */}
      <Modal
        open={Boolean(subModal)}
        onClose={() => setSubModal(null)}
        title={
          subModal === 'change_plan'
            ? 'Change Subscription Plan'
            : subModal === 'grant_free'
              ? 'Grant Complimentary Free Access'
              : 'Extend Subscription Duration'
        }
        subtitle={tenant.businessName}
      >
        <form onSubmit={handleSubAction} className="space-y-4">
          {(subModal === 'change_plan' || subModal === 'grant_free') && (
            <Field label="Plan Tier" required>
              <select className={inputCls} value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)}>
                {snapshot.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatCurrency(p.monthlyPrice, sym)}/mo)
                  </option>
                ))}
              </select>
            </Field>
          )}
          {subModal === 'change_plan' && (
            <Field label="Billing Interval" required>
              <select
                className={inputCls}
                value={interval}
                onChange={(e) => setInterval(e.target.value as BillingInterval)}
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </Field>
          )}
          {(subModal === 'extend' || subModal === 'grant_free') && (
            <Field label="Duration (days)" required>
              <div className="flex flex-wrap gap-1.5">
                {[7, 30, 90, 180, 365].map((d) => (
                  <Button
                    key={d}
                    type="button"
                    size="sm"
                    variant={durationDays === d ? 'primary' : 'secondary'}
                    onClick={() => setDurationDays(d)}
                  >
                    {d === 180 ? '6 mo' : d === 365 ? '1 yr' : `${d}d`}
                  </Button>
                ))}
              </div>
              <input
                className={`${inputCls} mt-2 font-mono`}
                type="number"
                min={1}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value) || 30)}
              />
            </Field>
          )}
          <Field label="Required Reason (logged in Audit Trail)" required>
            <textarea
              className={inputCls}
              rows={3}
              required
              placeholder="Explain why this subscription is being modified..."
              value={subReason}
              onChange={(e) => setSubReason(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSubModal(null)}>
              Cancel
            </Button>
            <Button type="submit">Apply Change</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
