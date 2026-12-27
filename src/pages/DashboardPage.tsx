import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { computeFinancialSummary } from '../db/repository.ts';
import {
  addMoney,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatDateTime,
  getPaymentMethodLabel,
  toISODateLocal,
} from '../lib/money.ts';
import { Button } from '../components/ui.tsx';

const CHART_COLORS = ['#16a34a', '#2563eb', '#d97706', '#0f172a', '#dc2626', '#64748b'];

export const DashboardPage: React.FC = () => {
  const { snapshot, can, navigate } = useStore();
  const [rangePreset, setRangePreset] = useState<'today' | '7d' | '14d' | '30d' | 'all'>('today');

  const today = toISODateLocal();
  const startDate = useMemo(() => {
    if (rangePreset === 'today') return today;
    if (rangePreset === 'all') return undefined;
    const days = rangePreset === '7d' ? 6 : rangePreset === '14d' ? 13 : 29;
    const d = new Date();
    d.setDate(d.getDate() - days);
    return toISODateLocal(d);
  }, [rangePreset, today]);

  const data = useMemo(() => {
    if (!snapshot) return null;
    const sym = snapshot.settings.currencySymbol;
    const summary = computeFinancialSummary(snapshot, startDate, rangePreset === 'all' ? undefined : today);
    const overall = computeFinancialSummary(snapshot);

    // Daily sales last 7 days
    const last7: Array<{ day: string; sales: number; expenses: number; profit: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = toISODateLocal(d);
      const label = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' }).format(d);
      const daySales = snapshot.sales.filter((s) => s.createdAt.slice(0, 10) === iso);
      const dayExp = snapshot.expenses.filter((e) => e.approvalStatus !== 'voided' && e.expenseDate === iso);
      const rev = addMoney(...daySales.map((s) => s.totalAmount));
      const cogs = addMoney(...daySales.map((s) => s.cogsTotal));
      const exp = addMoney(...dayExp.map((e) => e.amount));
      last7.push({ day: label, sales: rev, expenses: exp, profit: rev - cogs - exp });
    }

    // Last 30 days sales trend
    const last30: Array<{ day: string; sales: number }> = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = toISODateLocal(d);
      const rev = addMoney(...snapshot.sales.filter((s) => s.createdAt.slice(0, 10) === iso).map((s) => s.totalAmount));
      last30.push({ day: iso.slice(5), sales: rev });
    }

    // Sales by category
    const catMap = new Map(snapshot.categories.map((c) => [c.id, c.name]));
    const prodCatMap = new Map(snapshot.products.map((p) => [p.id, p.categoryId]));
    const catSalesMap = new Map<string, number>();
    for (const si of snapshot.saleItems) {
      const catId = prodCatMap.get(si.productId);
      const catName = (catId && catMap.get(catId)) || 'Other';
      catSalesMap.set(catName, addMoney(catSalesMap.get(catName) ?? 0, si.lineTotal));
    }
    const byCategory = Array.from(catSalesMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    // Best-selling products
    const prodQty = new Map<string, { name: string; revenue: number; qty: number }>();
    for (const si of snapshot.saleItems) {
      const cur = prodQty.get(si.productId) ?? { name: si.productName, revenue: 0, qty: 0 };
      cur.revenue = addMoney(cur.revenue, si.lineTotal);
      cur.qty += si.baseQuantity;
      prodQty.set(si.productId, cur);
    }
    const topProducts = Array.from(prodQty.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Payment breakdown from overall or range
    const paymentChart = (['cash', 'pos_terminal', 'bank_transfer', 'credit'] as const)
      .map((m) => ({
        name: getPaymentMethodLabel(m),
        value: m === 'credit' ? addMoney(...snapshot.sales.map((s) => s.balanceDue)) : overall.payByMethod[m],
      }))
      .filter((x) => x.value > 0);

    // Low stock & out of stock list
    const stockAlerts = snapshot.products
      .filter((p) => p.status === 'active' && p.stockQuantity <= p.minStockLevel)
      .sort((a, b) => a.stockQuantity - b.stockQuantity)
      .slice(0, 6);

    return {
      sym,
      summary,
      overall,
      last7,
      last30,
      byCategory,
      topProducts,
      paymentChart,
      stockAlerts,
    };
  }, [snapshot, startDate, rangePreset, today]);

  if (!snapshot || !data) return null;
  const { sym, summary, overall } = data;
  const showProfits = can('dashboard.view_profits');

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    tone: 'green' | 'red' | 'amber' | 'blue' | 'slate';
  }> = [
    {
      label: rangePreset === 'today' ? "Today's Total Sales" : 'Total Sales',
      value: formatCurrency(summary.salesTotal, sym),
      sub: `${summary.transactionCount} transaction(s)`,
      tone: 'green',
    },
    ...(showProfits
      ? [
          {
            label: rangePreset === 'today' ? "Today's Gross Profit" : 'Gross Profit',
            value: formatCurrency(summary.grossProfit, sym),
            sub: `Net sales ${formatCompactCurrency(summary.netSalesRevenue, sym)} − COGS`,
            tone: 'green' as const,
          },
          {
            label: rangePreset === 'today' ? "Today's Expenses" : 'Operating Expenses',
            value: formatCurrency(summary.operatingExpenses, sym),
            sub: 'Approved expenses only',
            tone: 'red' as const,
          },
          {
            label: rangePreset === 'today' ? "Today's Net Profit" : 'Net Profit',
            value: formatCurrency(summary.netProfit, sym),
            sub: summary.netProfit >= 0 ? 'Profitable period' : 'Operating deficit',
            tone: (summary.netProfit >= 0 ? 'green' : 'red') as 'green' | 'red',
          },
        ]
      : []),
    {
      label: 'Cash Balance (Period)',
      value: formatCurrency(summary.cashBalance, sym),
      sub: 'Cash receipts − cash outflows',
      tone: 'blue',
    },
    {
      label: 'Inventory Value (Retail)',
      value: formatCurrency(overall.inventoryValueRetail, sym),
      sub: `${overall.productCount} active products`,
      tone: 'blue',
    },
    ...(showProfits
      ? [
          {
            label: 'Inventory Value (Cost)',
            value: formatCurrency(overall.inventoryValueCost, sym),
            sub: `Potential margin ${formatCompactCurrency(overall.inventoryValueRetail - overall.inventoryValueCost, sym)}`,
            tone: 'slate' as const,
          },
        ]
      : []),
    {
      label: 'Low-Stock Products',
      value: String(overall.lowStockCount),
      sub: 'At or below minimum level',
      tone: overall.lowStockCount > 0 ? 'amber' : 'slate',
    },
    {
      label: 'Out-of-Stock Products',
      value: String(overall.outOfStockCount),
      sub: 'Requires immediate restock',
      tone: overall.outOfStockCount > 0 ? 'red' : 'slate',
    },
    {
      label: 'Customer Debts',
      value: formatCurrency(overall.customerDebts, sym),
      sub: `${snapshot.customers.filter((c) => c.outstandingBalance > 0).length} account(s) owing`,
      tone: overall.customerDebts > 0 ? 'amber' : 'slate',
    },
    ...(showProfits
      ? [
          {
            label: 'Supplier Balances',
            value: formatCurrency(overall.supplierBalances, sym),
            sub: `${snapshot.suppliers.filter((s) => s.outstandingBalance > 0).length} unpaid balance(s)`,
            tone: (overall.supplierBalances > 0 ? 'red' : 'slate') as 'red' | 'slate',
          },
        ]
      : []),
    {
      label: 'Transactions',
      value: String(summary.transactionCount),
      sub: `Discounts ${formatCompactCurrency(summary.discounts, sym)}`,
      tone: 'slate',
    },
  ];

  const toneText = {
    green: 'text-emerald-700',
    red: 'text-red-700',
    amber: 'text-amber-700',
    blue: 'text-blue-700',
    slate: 'text-slate-900',
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Business Dashboard</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Live figures from {snapshot.settings.shopName}
            {snapshot.shop.isDemoData ? ' · Sample Data Mode' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7 Days' },
                { id: '14d', label: '14 Days' },
                { id: '30d', label: '30 Days' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setRangePreset(opt.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition whitespace-nowrap ${
                  rangePreset === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button variant="emerald" size="sm" onClick={() => navigate('pos')}>
            <ShoppingCart className="h-3.5 w-3.5" />
            New Sale
          </Button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className={`mt-1.5 font-mono text-xl font-bold tracking-tight tabular-nums ${toneText[kpi.tone]}`}>
              {kpi.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {showProfits ? 'Revenue vs Expenses (Last 7 Days)' : 'Daily Sales (Last 7 Days)'}
              </h2>
              <p className="text-xs text-slate-500">All completed sales and approved operating expenses</p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.last7}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), sym)}
                />
                <Tooltip
                  formatter={(v: unknown) => formatCurrency(Number(v), sym)}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name="Sales Revenue" fill="#16a34a" radius={[4, 4, 0, 0]} />
                {showProfits && (
                  <Bar dataKey="expenses" name="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <h2 className="text-sm font-semibold text-slate-900">Payment Methods</h2>
          <p className="mb-3 text-xs text-slate-500">Share of collected and credit balances</p>
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.paymentChart}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={78}
                  paddingAngle={2}
                >
                  {data.paymentChart.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v), sym)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs">
            {data.paymentChart.map((item, i) => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                  {item.name}
                </span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {formatCurrency(item.value, sym)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Sales Trend (Last 30 Days)</h2>
          <p className="mb-4 text-xs text-slate-500">Daily transaction revenue trajectory</p>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.last30}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#64748b' }} interval={4} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), sym)}
                />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v), sym)} />
                <Line type="monotone" dataKey="sales" name="Sales" stroke="#2563eb" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Sales by Product Category</h2>
          <p className="mb-4 text-xs text-slate-500">Cumulative gross line revenue</p>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byCategory} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), sym)}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={130}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v), sym)} />
                <Bar dataKey="value" name="Revenue" fill="#0f172a" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Operational Lists */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Recent Transactions */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Transactions</h2>
            <button
              onClick={() => navigate('sales')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              View all <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 font-medium">Receipt</th>
                  <th className="pb-2 font-medium">Customer</th>
                  <th className="pb-2 font-medium">Method</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshot.sales.slice(0, 6).map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => navigate('sale_detail', s.id)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-medium text-slate-900">{s.receiptNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(s.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{s.customerName ?? 'Walk-in customer'}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{getPaymentMethodLabel(s.primaryPaymentMethod)}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-medium capitalize ${
                          s.paymentStatus === 'paid'
                            ? 'text-emerald-700'
                            : s.paymentStatus === 'refunded'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {s.paymentStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(s.totalAmount, sym)}
                    </td>
                  </tr>
                ))}
                {snapshot.sales.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No transactions recorded yet. Open POS Checkout to make your first sale.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low-Stock Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Low-Stock Alerts
            </h2>
            <button
              onClick={() => navigate('inventory')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Inventory
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.stockAlerts.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{p.name}</p>
                  <p className="text-[11px] text-slate-500">
                    SKU {p.sku} · Min {p.minStockLevel} {p.baseUnit}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono font-semibold tabular-nums ${
                    p.stockQuantity <= 0 ? 'text-red-700' : 'text-amber-700'
                  }`}
                >
                  {p.stockQuantity <= 0 ? 'Out' : `${p.stockQuantity} left`}
                </span>
              </div>
            ))}
            {data.stockAlerts.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">All products are above minimum stock levels.</p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Operational Row: Top Selling, Recent Expenses/Purchases, Recent Activities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Top-Selling Products</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {data.topProducts.map((tp, idx) => (
              <div key={tp.name} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">
                    {idx + 1}. {tp.name}
                  </p>
                  <p className="text-[11px] text-slate-500">{tp.qty} base units sold</p>
                </div>
                <span className="shrink-0 font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatCurrency(tp.revenue, sym)}
                </span>
              </div>
            ))}
            {data.topProducts.length === 0 && (
              <p className="py-6 text-center text-slate-500">No sales yet.</p>
            )}
          </div>
        </div>

        {showProfits ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Recent Expenses</h2>
              <button onClick={() => navigate('expenses')} className="text-xs font-medium text-blue-700 hover:underline">
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {snapshot.expenses.filter((e) => e.approvalStatus !== 'voided').slice(0, 5).map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{e.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {e.categoryName} · {formatDate(e.expenseDate, snapshot.settings.dateFormat)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-semibold text-red-700 tabular-nums">
                    -{formatCurrency(e.amount, sym)}
                  </span>
                </div>
              ))}
              {snapshot.expenses.length === 0 && (
                <p className="py-6 text-center text-slate-500">No expenses logged yet.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Quick Cashier Actions</h2>
            <div className="space-y-2">
              <Button variant="emerald" className="w-full justify-start" onClick={() => navigate('pos')}>
                Open POS Terminal
              </Button>
              <Button variant="secondary" className="w-full justify-start" onClick={() => navigate('customers')}>
                Look Up or Register Customer
              </Button>
              <Button variant="secondary" className="w-full justify-start" onClick={() => navigate('shifts')}>
                Manage Cash Register Shift
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>
            {can('audit.view') && (
              <button onClick={() => navigate('audit_logs')} className="text-xs font-medium text-blue-700 hover:underline">
                Audit Log
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {snapshot.auditLogs.slice(0, 5).map((a) => (
              <div key={a.id} className="py-2.5">
                <p className="text-slate-800">{a.summary}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {a.userName} · {formatDateTime(a.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
