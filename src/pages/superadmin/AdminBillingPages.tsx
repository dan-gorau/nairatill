import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Plus, Search } from 'lucide-react';
import { InvoicePrintModal, StatusText } from '../../components/superAdminShared.tsx';
import { Button, Field, Modal, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import {
  computePlatformMetrics,
  issueSubscriptionRefund,
  verifyAndProcessSubscriptionPayment,
} from '../../db/adminRepository.ts';
import { downloadCsv } from '../../lib/csv.ts';
import { addMoney, formatCompactCurrency, formatCurrency, formatDate, formatDateTime, subMoney } from '../../lib/money.ts';
import type {
  BillingInterval,
  PaymentProvider,
  SubscriptionInvoice,
  SubscriptionPayment,
} from '../../types/superAdmin.ts';

export const AdminPaymentsPage: React.FC = () => {
  const { admin, snapshot, refresh, can, notify } = useSuperAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [refundTarget, setRefundTarget] = useState<SubscriptionPayment | null>(null);
  const [refundAmount, setRefundAmount] = useState(0);
  const [refundReason, setRefundReason] = useState('');

  const [verifyForm, setVerifyForm] = useState({
    shopId: '',
    planId: '',
    billingInterval: 'monthly' as BillingInterval,
    provider: 'paystack' as PaymentProvider,
    paymentMethod: 'bank_transfer',
    reference: `PSK-${Date.now().toString().slice(-6)}`,
    idempotencyKey: `idem_${Date.now()}`,
    simulatedOutcome: 'successful' as 'successful' | 'failed',
    failureReason: '',
  });

  if (!snapshot) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;

  const filtered = snapshot.payments.filter((p) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !p.businessName.toLowerCase().includes(q) &&
      !p.reference.toLowerCase().includes(q) &&
      !p.planName.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    return true;
  });

  const handleVerifyPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;
    try {
      const res = await verifyAndProcessSubscriptionPayment({
        ...verifyForm,
        shopId: verifyForm.shopId || snapshot.tenants[0]?.id || '',
        planId: verifyForm.planId || snapshot.plans.find((p) => p.monthlyPrice > 0)?.id || snapshot.plans[0]?.id || '',
        actorId: admin.id,
        actorName: admin.fullName,
      });
      await refresh();
      setVerifyOpen(false);
      if (res.duplicate) {
        notify('warning', 'Duplicate payment prevented', `Idempotency key "${verifyForm.idempotencyKey}" was already processed.`);
      } else if (res.payment.status === 'successful') {
        notify('success', 'Payment verified & subscription activated', `Invoice ${res.invoice?.invoiceNumber ?? ''} issued.`);
      } else {
        notify('warning', 'Failed payment recorded', 'Subscription was NOT activated.');
      }
    } catch (err) {
      notify('error', 'Verification failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !refundTarget) return;
    try {
      await issueSubscriptionRefund(admin, refundTarget.id, refundAmount, refundReason);
      await refresh();
      setRefundTarget(null);
      setRefundReason('');
      notify('success', 'Refund issued and recorded');
    } catch (err) {
      notify('error', 'Refund failed', err instanceof Error ? err.message : undefined);
    }
  };

  const exportPayments = () => {
    downloadCsv(
      'platform-payments',
      ['Reference', 'Business', 'Plan', 'Interval', 'Provider', 'Status', 'Total Paid', 'Refunded', 'Date'],
      filtered.map((p) => [
        p.reference,
        p.businessName,
        p.planName,
        p.billingInterval,
        p.provider,
        p.status,
        p.totalPaid,
        p.refundedAmount,
        formatDateTime(p.createdAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payments & Billing</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Idempotent webhook verification architecture (Paystack / Flutterwave ready). Card numbers are never stored.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={exportPayments}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          {can('admin.payments.verify') && (
            <Button
              size="sm"
              onClick={() => {
                setVerifyForm({
                  shopId: snapshot.tenants[0]?.id ?? '',
                  planId: snapshot.plans.find((p) => p.monthlyPrice > 0)?.id ?? snapshot.plans[0]?.id ?? '',
                  billingInterval: 'monthly',
                  provider: 'paystack',
                  paymentMethod: 'bank_transfer',
                  reference: `PSK-${Date.now().toString().slice(-6)}`,
                  idempotencyKey: `idem_${Date.now()}`,
                  simulatedOutcome: 'successful',
                  failureReason: '',
                });
                setVerifyOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Verify / Record Payment
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        <strong>Integration notice:</strong> Live Paystack and Flutterwave charges, signed webhooks, and automated card
        renewals require server-side secret keys in a hosted backend. Use <em>Verify / Record Payment</em> above to test
        idempotent duplicate prevention and manual bank-transfer verification safely.
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search reference, business, plan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Payment Statuses</option>
          <option value="successful">Successful</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Reference</th>
                <th className="px-4 py-3 font-semibold">Business</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Paid</th>
                <th className="px-4 py-3 text-right font-semibold">Refunded</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const refundable = subMoney(p.totalPaid, p.refundedAmount);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-slate-800">{p.reference}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{p.businessName}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {p.planName} ({p.billingInterval})
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{p.provider.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3">
                      <StatusText status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                      {formatCurrency(p.totalPaid, sym)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-red-600 tabular-nums">
                      {p.refundedAmount > 0 ? formatCurrency(p.refundedAmount, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{formatDate(p.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {can('admin.payments.refund') && p.status === 'successful' && refundable > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setRefundTarget(p);
                            setRefundAmount(refundable);
                          }}
                        >
                          Refund
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Verify / Record Payment Modal */}
      <Modal
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title="Verify Subscription Payment (Test / Manual)"
        subtitle="Uses unique idempotency key protection to prevent duplicate charges."
      >
        <form onSubmit={handleVerifyPayment} className="space-y-3.5">
          <Field label="Business" required>
            <select className={inputCls} value={verifyForm.shopId} onChange={(e) => setVerifyForm((f) => ({ ...f, shopId: e.target.value }))}>
              {snapshot.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.businessName}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Plan" required>
              <select className={inputCls} value={verifyForm.planId} onChange={(e) => setVerifyForm((f) => ({ ...f, planId: e.target.value }))}>
                {snapshot.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Interval" required>
              <select
                className={inputCls}
                value={verifyForm.billingInterval}
                onChange={(e) => setVerifyForm((f) => ({ ...f, billingInterval: e.target.value as BillingInterval }))}
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Provider">
              <select
                className={inputCls}
                value={verifyForm.provider}
                onChange={(e) => setVerifyForm((f) => ({ ...f, provider: e.target.value as PaymentProvider }))}
              >
                <option value="paystack">Paystack</option>
                <option value="flutterwave">Flutterwave</option>
                <option value="manual_bank">Manual Bank Transfer</option>
              </select>
            </Field>
            <Field label="Verification Outcome">
              <select
                className={inputCls}
                value={verifyForm.simulatedOutcome}
                onChange={(e) => setVerifyForm((f) => ({ ...f, simulatedOutcome: e.target.value as 'successful' | 'failed' }))}
              >
                <option value="successful">Successful (Activate Plan)</option>
                <option value="failed">Failed (Do NOT Activate)</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Reference" required>
              <input className={`${inputCls} font-mono`} required value={verifyForm.reference} onChange={(e) => setVerifyForm((f) => ({ ...f, reference: e.target.value }))} />
            </Field>
            <Field label="Idempotency Key" required>
              <input className={`${inputCls} font-mono`} required value={verifyForm.idempotencyKey} onChange={(e) => setVerifyForm((f) => ({ ...f, idempotencyKey: e.target.value }))} />
            </Field>
          </div>
          {verifyForm.simulatedOutcome === 'failed' && (
            <Field label="Failure Reason">
              <input className={inputCls} placeholder="Insufficient funds / declined" value={verifyForm.failureReason} onChange={(e) => setVerifyForm((f) => ({ ...f, failureReason: e.target.value }))} />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVerifyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Process Verification</Button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Issue Subscription Refund"
        subtitle={refundTarget ? `${refundTarget.businessName} · Ref ${refundTarget.reference}` : ''}
      >
        <form onSubmit={handleRefund} className="space-y-4">
          <Field label={`Refund Amount (${sym})`} required>
            <input
              className={`${inputCls} font-mono`}
              type="number"
              step="0.01"
              min={1}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(Number(e.target.value))}
            />
          </Field>
          <Field label="Required Refund Reason" required>
            <textarea className={inputCls} rows={3} required value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Issue Refund
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AdminInvoicesPage: React.FC = () => {
  const { snapshot } = useSuperAdmin();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeInvoice, setActiveInvoice] = useState<SubscriptionInvoice | null>(null);

  if (!snapshot) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;

  const filtered = snapshot.invoices.filter((inv) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !inv.invoiceNumber.toLowerCase().includes(q) &&
      !inv.businessName.toLowerCase().includes(q) &&
      !inv.planName.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Invoices & Receipts</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Auto-generated invoices linked to every subscription payment. Click View to print or save PDF.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className={`${inputCls} pl-9`} placeholder="Search invoice #, business..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Invoice #</th>
                <th className="px-4 py-3 font-semibold">Business</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 font-semibold">Issued</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 text-slate-800">{inv.businessName}</td>
                  <td className="px-4 py-3 text-slate-600">{inv.planName}</td>
                  <td className="px-4 py-3">
                    <StatusText status={inv.status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                    {formatCurrency(inv.totalAmount, sym)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{formatDate(inv.issueDate)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="secondary" size="sm" onClick={() => setActiveInvoice(inv)}>
                      View / Print
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <InvoicePrintModal
        invoice={activeInvoice}
        onClose={() => setActiveInvoice(null)}
        platformName={snapshot.settings.platformName}
        platformEmail={snapshot.settings.contactEmail}
        currencySymbol={sym}
      />
    </div>
  );
};

export const AdminRevenuePage: React.FC = () => {
  const { snapshot } = useSuperAdmin();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const metrics = useMemo(() => (snapshot ? computePlatformMetrics(snapshot) : null), [snapshot]);

  const filteredPayments = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.payments.filter((p) => {
      const day = p.createdAt.slice(0, 10);
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      return true;
    });
  }, [snapshot, fromDate, toDate]);

  const byPlan = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filteredPayments.filter((x) => x.status === 'successful')) {
      map.set(p.planName, addMoney(map.get(p.planName) ?? 0, p.totalPaid));
    }
    return Array.from(map.entries()).map(([plan, revenue]) => ({ plan, revenue }));
  }, [filteredPayments]);

  const byInterval = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filteredPayments.filter((x) => x.status === 'successful')) {
      map.set(p.billingInterval, addMoney(map.get(p.billingInterval) ?? 0, p.totalPaid));
    }
    return Array.from(map.entries()).map(([interval, revenue]) => ({ interval, revenue }));
  }, [filteredPayments]);

  if (!snapshot || !metrics) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;
  const cashReceived = addMoney(...filteredPayments.filter((p) => p.status === 'successful').map((p) => p.totalPaid));
  const refundsTotal = addMoney(...filteredPayments.map((p) => p.refundedAmount));
  const netCash = subMoney(cashReceived, refundsTotal);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Revenue Analytics</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Separate view of recurring SaaS revenue (MRR/ARR) versus actual verified cash received.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" className={`${inputCls} w-auto`} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <span className="text-slate-400">to</span>
          <input type="date" className={`${inputCls} w-auto`} value={toDate} onChange={(e) => setToDate(e.target.value)} />
          {(fromDate || toDate) && (
            <Button variant="ghost" size="sm" onClick={() => { setFromDate(''); setToDate(''); }}>
              Clear
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Current MRR</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">{formatCurrency(metrics.mrr, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Current ARR</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">{formatCurrency(metrics.arr, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Cash Received (Range)</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-700 tabular-nums">{formatCurrency(cashReceived, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Refunds (Range)</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-red-700 tabular-nums">{formatCurrency(refundsTotal, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Net Cash Revenue</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">{formatCurrency(netCash, sym)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Revenue by Subscription Plan</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byPlan}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="plan" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), sym)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), sym)} />
                <Bar dataKey="revenue" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Revenue by Billing Interval</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byInterval}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="interval" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), sym)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), sym)} />
                <Bar dataKey="revenue" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
