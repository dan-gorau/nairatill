import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { computeFinancialSummary } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { addMoney, formatCurrency, formatQty, mulMoney, subMoney, toISODateLocal } from '../lib/money.ts';

type ReportTab = 'sales' | 'inventory' | 'profit' | 'expenses' | 'customers' | 'suppliers';

export const ReportsPage: React.FC = () => {
  const { snapshot, can } = useStore();
  const [tab, setTab] = useState<ReportTab>('sales');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toISODateLocal(d);
  });
  const [endDate, setEndDate] = useState(() => toISODateLocal());

  const showProfits = can('reports.view_profits');

  const computed = useMemo(() => {
    if (!snapshot) return null;
    const inRange = (s: string) => {
      const d = s.slice(0, 10);
      return (!startDate || d >= startDate) && (!endDate || d <= endDate);
    };
    const sales = snapshot.sales.filter((s) => inRange(s.createdAt));
    const saleIds = new Set(sales.map((s) => s.id));
    const items = snapshot.saleItems.filter((i) => saleIds.has(i.saleId));
    const expenses = snapshot.expenses.filter((e) => e.approvalStatus !== 'voided' && inRange(e.expenseDate));
    const fin = computeFinancialSummary(snapshot, startDate, endDate);

    // Product profitability
    const prodProfitMap = new Map<string, { name: string; sku: string; qty: number; revenue: number; cost: number }>();
    for (const i of items) {
      const cur = prodProfitMap.get(i.productId) ?? { name: i.productName, sku: i.sku, qty: 0, revenue: 0, cost: 0 };
      cur.qty += i.baseQuantity;
      cur.revenue = addMoney(cur.revenue, i.lineTotal);
      cur.cost = addMoney(cur.cost, mulMoney(i.unitCost, i.quantity));
      prodProfitMap.set(i.productId, cur);
    }
    const productProfit = Array.from(prodProfitMap.values())
      .map((p) => ({ ...p, profit: subMoney(p.revenue, p.cost) }))
      .sort((a, b) => b.profit - a.profit);

    // Cashier sales
    const cashierMap = new Map<string, { name: string; count: number; total: number }>();
    for (const s of sales) {
      const cur = cashierMap.get(s.cashierId) ?? { name: s.cashierName, count: 0, total: 0 };
      cur.count += 1;
      cur.total = addMoney(cur.total, s.totalAmount);
      cashierMap.set(s.cashierId, cur);
    }

    // Expense by category
    const expCatMap = new Map<string, number>();
    for (const e of expenses) {
      expCatMap.set(e.categoryName, addMoney(expCatMap.get(e.categoryName) ?? 0, e.amount));
    }

    return {
      sales,
      expenses,
      fin,
      productProfit,
      byCashier: Array.from(cashierMap.values()).sort((a, b) => b.total - a.total),
      expByCategory: Array.from(expCatMap.entries()).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    };
  }, [snapshot, startDate, endDate]);

  if (!snapshot || !computed) return null;
  const sym = snapshot.settings.currencySymbol;

  const exportCurrentTab = () => {
    if (tab === 'sales') {
      downloadCsv('report-sales-by-cashier', ['Cashier', 'Transactions', 'TotalSales'], computed.byCashier.map((c) => [c.name, c.count, c.total]));
    } else if (tab === 'inventory') {
      downloadCsv('report-inventory-valuation', ['Name', 'SKU', 'Stock', 'Unit', 'Cost', 'Retail', 'ValueAtCost', 'ValueAtRetail'], snapshot.products.map((p) => [p.name, p.sku, p.stockQuantity, p.baseUnit, p.purchaseCost, p.sellingPrice, mulMoney(p.purchaseCost, p.stockQuantity), mulMoney(p.sellingPrice, p.stockQuantity)]));
    } else if (tab === 'profit') {
      downloadCsv('report-product-profitability', ['Product', 'SKU', 'BaseUnitsSold', 'Revenue', 'COGS', 'GrossProfit'], computed.productProfit.map((p) => [p.name, p.sku, p.qty, p.revenue, p.cost, p.profit]));
    } else if (tab === 'expenses') {
      downloadCsv('report-expenses-by-category', ['Category', 'Total'], computed.expByCategory.map((e) => [e.name, e.amount]));
    } else if (tab === 'customers') {
      downloadCsv('report-customers', ['Name', 'Phone', 'TotalPurchases', 'Debt'], snapshot.customers.map((c) => [c.fullName, c.phone, c.totalPurchases, c.outstandingBalance]));
    } else {
      downloadCsv('report-suppliers', ['Supplier', 'Phone', 'TotalPurchased', 'BalanceDue'], snapshot.suppliers.map((s) => [s.name, s.phone, s.totalPurchased, s.outstandingBalance]));
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-sm text-slate-500">Generated live from stored transaction, inventory, and accounting records</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
          <span className="text-xs text-slate-400">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
          <Button variant="secondary" size="sm" onClick={exportCurrentTab}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </Button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs">
        {(
          [
            { id: 'sales', label: 'Sales Report' },
            { id: 'inventory', label: 'Inventory Valuation' },
            ...(showProfits ? [{ id: 'profit', label: 'Profitability' }] : []),
            ...(showProfits ? [{ id: 'expenses', label: 'Expenses' }] : []),
            { id: 'customers', label: 'Customers' },
            { id: 'suppliers', label: 'Suppliers' },
          ] as Array<{ id: ReportTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-2 font-medium transition whitespace-nowrap ${
              tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="print-area rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 capitalize">{tab} Report</h2>
            <p className="text-xs text-slate-500">{snapshot.settings.shopName} · {startDate} to {endDate}</p>
          </div>
          <div className="text-right font-mono text-xs text-slate-600">
            Transactions: {computed.fin.transactionCount}
          </div>
        </div>

        {tab === 'sales' && (
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-slate-700">Sales by Cashier</h3>
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Cashier</th><th className="py-2 text-right">Transactions</th><th className="py-2 text-right">Total Sales</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {computed.byCashier.map((c) => (
                  <tr key={c.name}><td className="py-2.5 font-medium">{c.name}</td><td className="py-2.5 text-right font-mono">{c.count}</td><td className="py-2.5 text-right font-mono font-semibold">{formatCurrency(c.total, sym)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'inventory' && (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Product</th>
                <th className="py-2 text-right">On Hand</th>
                {showProfits && <th className="py-2 text-right">Value (Cost)</th>}
                <th className="py-2 text-right">Value (Retail)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.products.filter((p) => p.status === 'active').map((p) => (
                <tr key={p.id}>
                  <td className="py-2"><div className="font-medium">{p.name}</div><div className="font-mono text-[10px] text-slate-400">{p.sku}</div></td>
                  <td className="py-2 text-right font-mono">{formatQty(p.stockQuantity)} {p.baseUnit}</td>
                  {showProfits && <td className="py-2 text-right font-mono">{formatCurrency(mulMoney(p.purchaseCost, p.stockQuantity), sym)}</td>}
                  <td className="py-2 text-right font-mono font-semibold">{formatCurrency(mulMoney(p.sellingPrice, p.stockQuantity), sym)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'profit' && showProfits && (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Product</th>
                <th className="py-2 text-right">Units Sold</th>
                <th className="py-2 text-right">Revenue</th>
                <th className="py-2 text-right">COGS</th>
                <th className="py-2 text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {computed.productProfit.map((p) => (
                <tr key={p.sku}>
                  <td className="py-2 font-medium">{p.name}</td>
                  <td className="py-2 text-right font-mono">{formatQty(p.qty)}</td>
                  <td className="py-2 text-right font-mono">{formatCurrency(p.revenue, sym)}</td>
                  <td className="py-2 text-right font-mono text-slate-600">{formatCurrency(p.cost, sym)}</td>
                  <td className={`py-2 text-right font-mono font-semibold ${p.profit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatCurrency(p.profit, sym)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'expenses' && showProfits && (
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Category</th><th className="py-2 text-right">Total Spend</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {computed.expByCategory.map((e) => (
                <tr key={e.name}><td className="py-2.5 font-medium">{e.name}</td><td className="py-2.5 text-right font-mono font-semibold text-red-700">{formatCurrency(e.amount, sym)}</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'customers' && (
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Customer</th><th className="py-2">Phone</th><th className="py-2 text-right">Total Purchases</th><th className="py-2 text-right">Debt Balance</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.customers.map((c) => (
                <tr key={c.id}><td className="py-2.5 font-medium">{c.fullName}</td><td className="py-2.5 font-mono text-[11px]">{c.phone}</td><td className="py-2.5 text-right font-mono">{formatCurrency(c.totalPurchases, sym)}</td><td className={`py-2.5 text-right font-mono font-semibold ${c.outstandingBalance > 0 ? 'text-red-700' : 'text-slate-400'}`}>{formatCurrency(c.outstandingBalance, sym)}</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'suppliers' && (
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Supplier</th><th className="py-2">Phone</th><th className="py-2 text-right">Total Purchased</th><th className="py-2 text-right">Balance Due</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.suppliers.map((s) => (
                <tr key={s.id}><td className="py-2.5 font-medium">{s.name}</td><td className="py-2.5 font-mono text-[11px]">{s.phone}</td><td className="py-2.5 text-right font-mono">{formatCurrency(s.totalPurchased, sym)}</td><td className={`py-2.5 text-right font-mono font-semibold ${s.outstandingBalance > 0 ? 'text-red-700' : 'text-slate-400'}`}>{formatCurrency(s.outstandingBalance, sym)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
