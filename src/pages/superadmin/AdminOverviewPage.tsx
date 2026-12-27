import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { StatusText } from '../../components/superAdminShared.tsx';
import { Button } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import { computePlatformMetrics } from '../../db/adminRepository.ts';
import { formatCompactCurrency, formatCurrency, formatDateTime } from '../../lib/money.ts';

const CHART_COLORS = ['#0F172A', '#059669', '#2563EB', '#D97706', '#DC2626'];

export const AdminOverviewPage: React.FC = () => {
  const { snapshot, navigate, refresh } = useSuperAdmin();

  const metrics = useMemo(() => (snapshot ? computePlatformMetrics(snapshot) : null), [snapshot]);

  const planDistribution = useMemo(() => {
    if (!snapshot) return [];
    const counts = new Map<string, number>();
    for (const s of snapshot.subscriptions) {
      counts.set(s.planName, (counts.get(s.planName) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [snapshot]);

  const revenueByPlan = useMemo(() => {
    if (!snapshot) return [];
    const totals = new Map<string, number>();
    for (const p of snapshot.payments.filter((x) => x.status === 'successful')) {
      totals.set(p.planName, (totals.get(p.planName) ?? 0) + p.totalPaid);
    }
    return Array.from(totals.entries()).map(([name, revenue]) => ({ name, revenue }));
  }, [snapshot]);

  const monthlySeries = useMemo(() => {
    if (!snapshot) return [];
    const byMonth = new Map<string, { month: string; revenue: number; registrations: number; cancellations: number }>();
    const ensure = (key: string) => {
      let row = byMonth.get(key);
      if (!row) {
        row = { month: key, revenue: 0, registrations: 0, cancellations: 0 };
        byMonth.set(key, row);
      }
      return row;
    };
    for (const p of snapshot.payments) {
      if (p.status !== 'successful') continue;
      const key = p.createdAt.slice(0, 7);
      ensure(key).revenue += p.totalPaid;
    }
    for (const t of snapshot.tenants) {
      const key = t.registeredAt.slice(0, 7);
      ensure(key).registrations += 1;
    }
    for (const h of snapshot.history) {
      if (h.action === 'cancelled') {
        const key = h.createdAt.slice(0, 7);
        ensure(key).cancellations += 1;
      }
    }
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  }, [snapshot]);

  const paymentOutcome = useMemo(() => {
    if (!snapshot) return [];
    return [
      { name: 'Successful', count: snapshot.payments.filter((p) => p.status === 'successful').length },
      { name: 'Failed', count: snapshot.payments.filter((p) => p.status === 'failed').length },
      { name: 'Refunded', count: snapshot.payments.filter((p) => p.status === 'refunded').length },
      { name: 'Pending', count: snapshot.payments.filter((p) => p.status === 'pending').length },
    ];
  }, [snapshot]);

  const activeVsInactive = useMemo(() => {
    if (!metrics) return [];
    return [
      { name: 'Active', value: metrics.activeBusinesses },
      { name: 'Suspended', value: metrics.suspendedBusinesses },
    ];
  }, [metrics]);

  if (!snapshot || !metrics) return null;
  const sym = snapshot.settings.defaultCurrencySymbol;

  const kpis: Array<{ label: string; value: string; tone?: string; sub?: string }> = [
    { label: 'Total Businesses', value: String(metrics.totalBusinesses) },
    { label: 'Active Businesses', value: String(metrics.activeBusinesses), tone: 'text-emerald-700' },
    { label: 'Total Users', value: String(metrics.totalUsers) },
    { label: 'Active Users', value: String(metrics.activeUsers), tone: 'text-emerald-700' },
    { label: 'Active Free Trials', value: String(metrics.activeTrials), tone: 'text-amber-700' },
    { label: 'Active Paid Plans', value: String(metrics.activePaid), tone: 'text-emerald-700' },
    { label: 'Expired Subscriptions', value: String(metrics.expiredSubs), tone: 'text-red-700' },
    { label: 'Suspended Businesses', value: String(metrics.suspendedBusinesses), tone: 'text-red-700' },
    { label: 'MRR', value: formatCurrency(metrics.mrr, sym), tone: 'text-emerald-700' },
    { label: 'ARR', value: formatCurrency(metrics.arr, sym), tone: 'text-slate-900' },
    { label: 'Net Subscription Revenue', value: formatCurrency(metrics.totalSubscriptionRevenue, sym), tone: 'text-emerald-700' },
    { label: 'Outstanding Payments', value: formatCurrency(metrics.outstandingPayments, sym), tone: 'text-amber-700' },
    { label: 'Failed Payments', value: String(metrics.failedPaymentsCount), tone: 'text-red-700' },
    { label: 'Renewal Rate', value: `${metrics.renewalRate}%`, tone: 'text-blue-700' },
    { label: 'Cancellation Rate', value: `${metrics.cancellationRate}%`, tone: 'text-red-700' },
  ];

  const recentFailed = snapshot.payments.filter((p) => p.status === 'failed').slice(0, 4);
  const recentAudit = snapshot.auditLogs.slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Overview</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Live multi-tenant metrics, recurring revenue, subscriptions, and operational activity.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refresh()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Data
        </Button>
      </div>

      {/* 15 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className={`mt-2 font-mono text-lg font-bold tabular-nums ${k.tone ?? 'text-slate-900'}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Monthly Subscription Revenue</h2>
              <p className="text-xs text-slate-500">Verified successful payments grouped by month</p>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Trial conversion: {metrics.trialConversionRate}%
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), sym)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), sym)} />
                <Line type="monotone" dataKey="revenue" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Subscription Plan Distribution</h2>
          <p className="mb-4 text-xs text-slate-500">Share of businesses per plan tier</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={planDistribution} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {planDistribution.map((entry, idx) => (
                    <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {planDistribution.map((p, idx) => (
              <div key={p.name} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                <span>
                  {p.name}: <strong className="font-mono">{p.value}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Revenue by Plan</h2>
          <p className="mb-4 text-xs text-slate-500">Gross verified payments per tier</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueByPlan}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), sym)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), sym)} />
                <Bar dataKey="revenue" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Payment Success vs Failure</h2>
          <p className="mb-4 text-xs text-slate-500">Transaction verification outcomes</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentOutcome}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {paymentOutcome.map((row) => (
                    <Cell
                      key={row.name}
                      fill={
                        row.name === 'Successful'
                          ? '#059669'
                          : row.name === 'Failed'
                            ? '#DC2626'
                            : row.name === 'Refunded'
                              ? '#D97706'
                              : '#2563EB'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Registrations & Active Ratio</h2>
          <p className="mb-4 text-xs text-slate-500">New tenants vs account status</p>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="registrations" name="New Businesses" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cancellations" name="Cancellations" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
            {activeVsInactive.map((a) => (
              <span key={a.name} className="text-slate-600">
                {a.name}: <strong className="font-mono text-slate-900">{a.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recently Registered Businesses</h2>
            <button
              onClick={() => navigate('businesses')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {snapshot.tenants.slice(0, 5).map((t) => {
              const sub = snapshot.subscriptions.find((s) => s.shopId === t.id);
              return (
                <button
                  key={t.id}
                  onClick={() => navigate('business_detail', t.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{t.businessName}</p>
                    <p className="truncate text-xs text-slate-500">
                      {t.ownerName} · {sub?.planName ?? 'No plan'}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusText status={sub?.status ?? t.accountStatus} />
                    <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatCurrency(t.totalSalesVolume, sym, false)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Failed Payments & Alerts</h2>
            <button
              onClick={() => navigate('payments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              Billing <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentFailed.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">No failed payments recorded.</p>
            ) : (
              recentFailed.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{p.businessName}</p>
                    <p className="truncate text-xs text-red-600">{p.failureReason || 'Payment declined'}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(p.totalPaid, sym)}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">{p.reference}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Admin Audit Feed */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Administrative Activity</h2>
          <button
            onClick={() => navigate('audit_logs')}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
          >
            Audit logs <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Time</th>
                <th className="px-5 py-2.5 font-semibold">Administrator</th>
                <th className="px-5 py-2.5 font-semibold">Action</th>
                <th className="px-5 py-2.5 font-semibold">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentAudit.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="px-5 py-2.5 font-medium text-slate-900">{log.adminName}</td>
                  <td className="px-5 py-2.5 font-mono text-slate-700">{log.action}</td>
                  <td className="px-5 py-2.5 text-slate-600">{log.reason || '—'}</td>
                </tr>
              ))}
              {recentAudit.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                    No administrative actions logged yet.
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
