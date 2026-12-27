import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { computeFinancialSummary } from '../db/repository.ts';
import { formatCurrency, toISODateLocal } from '../lib/money.ts';

export const FinancePage: React.FC = () => {
  const { snapshot } = useStore();
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toISODateLocal(d);
  });
  const [endDate, setEndDate] = useState(() => toISODateLocal());

  const summary = useMemo(
    () => (snapshot ? computeFinancialSummary(snapshot, startDate, endDate) : null),
    [snapshot, startDate, endDate],
  );

  if (!snapshot || !summary) return null;
  const sym = snapshot.settings.currencySymbol;
  const grossMarginPct = summary.netSalesRevenue > 0 ? (summary.grossProfit / summary.netSalesRevenue) * 100 : 0;
  const netMarginPct = summary.netSalesRevenue > 0 ? (summary.netProfit / summary.netSalesRevenue) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financial Overview</h1>
          <p className="text-sm text-slate-500">Profit &amp; loss statement, payment channels, and working capital balances</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5" />
          <span className="text-slate-400">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5" />
        </div>
      </div>

      {/* Profit & Loss Statement Card */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h2 className="text-sm font-semibold text-slate-900">Profit &amp; Loss Statement</h2>
          <p className="mb-4 text-xs text-slate-500">Calculated strictly with Decimal.js accounting formulas</p>

          <div className="divide-y divide-slate-100 text-sm tabular-nums">
            <div className="flex justify-between py-2.5">
              <span className="text-slate-700">Gross Sales</span>
              <span className="font-mono font-medium text-slate-900">{formatCurrency(summary.grossSales, sym)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-slate-600">Less: Discounts Given</span>
              <span className="font-mono text-red-700">−{formatCurrency(summary.discounts, sym)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-slate-600">Less: Sales Returns &amp; Refunds</span>
              <span className="font-mono text-red-700">−{formatCurrency(summary.salesReturnsTotal, sym)}</span>
            </div>
            <div className="flex justify-between bg-slate-50 px-3 py-2.5 font-semibold">
              <span className="text-slate-900">Net Sales Revenue</span>
              <span className="font-mono text-slate-900">{formatCurrency(summary.netSalesRevenue, sym)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-slate-600">Less: Cost of Goods Sold (COGS)</span>
              <span className="font-mono text-red-700">−{formatCurrency(summary.cogs, sym)}</span>
            </div>
            <div className="flex justify-between bg-emerald-50/70 px-3 py-2.5 font-semibold">
              <span className="text-emerald-900">Gross Profit ({grossMarginPct.toFixed(1)}% margin)</span>
              <span className="font-mono text-emerald-700">{formatCurrency(summary.grossProfit, sym)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-slate-600">Less: Operating Expenses</span>
              <span className="font-mono text-red-700">−{formatCurrency(summary.operatingExpenses, sym)}</span>
            </div>
            <div className="flex justify-between border-t-2 border-slate-900 pt-3 text-base font-bold">
              <span className="text-slate-900">Net Profit ({netMarginPct.toFixed(1)}% margin)</span>
              <span className={`font-mono ${summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                {formatCurrency(summary.netProfit, sym)}
              </span>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500">
            Note: Tax/VAT collected within period ({formatCurrency(summary.taxCollected, sym)}) is tracked separately from discounts and returns.
          </p>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Receipts by Payment Channel</h2>
            <div className="space-y-2.5 text-sm tabular-nums">
              <div className="flex justify-between"><span className="text-slate-600">Cash Received</span><span className="font-mono font-semibold">{formatCurrency(summary.payByMethod.cash, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">Bank Transfers</span><span className="font-mono font-semibold">{formatCurrency(summary.payByMethod.bank_transfer, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">POS Terminal</span><span className="font-mono font-semibold">{formatCurrency(summary.payByMethod.pos_terminal, sym)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2"><span className="font-medium text-slate-900">Period Cash Balance</span><span className="font-mono font-bold text-blue-700">{formatCurrency(summary.cashBalance, sym)}</span></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Receivables &amp; Payables (All Time)</h2>
            <div className="space-y-2.5 text-sm tabular-nums">
              <div className="flex justify-between"><span className="text-slate-600">Customer Debts (Receivable)</span><span className="font-mono font-semibold text-amber-700">{formatCurrency(summary.customerDebts, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">Supplier Balances (Payable)</span><span className="font-mono font-semibold text-red-700">{formatCurrency(summary.supplierBalances, sym)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2"><span className="text-slate-600">Inventory Asset (at Cost)</span><span className="font-mono font-semibold text-slate-900">{formatCurrency(summary.inventoryValueCost, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">Retail Value of Stock</span><span className="font-mono font-semibold text-blue-700">{formatCurrency(summary.inventoryValueRetail, sym)}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
