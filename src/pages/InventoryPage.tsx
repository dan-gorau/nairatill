import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, History, Plus, Search } from 'lucide-react';
import { Button, Field, inputCls } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { recordStockAdjustment } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { addMoney, formatCurrency, formatDate, formatDateTime, formatQty, mulMoney } from '../lib/money.ts';
import { stockAdjustmentSchema } from '../lib/validation.ts';
import type { StockAdjustment } from '../types/pos.ts';

export const InventoryPage: React.FC = () => {
  const { snapshot, navigate, can } = useStore();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'low' | 'out' | 'expiring'>('all');

  if (!snapshot) return null;
  const sym = snapshot.settings.currencySymbol;
  const showCost = can('products.view_cost');
  const today = new Date().toISOString().slice(0, 10);
  const warnCutoff = new Date(Date.now() + snapshot.settings.expiryWarningDays * 86400000)
    .toISOString()
    .slice(0, 10);

  const activeProducts = snapshot.products.filter((p) => p.status === 'active');
  const totalCostVal = addMoney(...activeProducts.map((p) => mulMoney(p.purchaseCost, p.stockQuantity)));
  const totalRetailVal = addMoney(...activeProducts.map((p) => mulMoney(p.sellingPrice, p.stockQuantity)));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (tab === 'low' && !(p.stockQuantity > 0 && p.stockQuantity <= p.minStockLevel)) return false;
      if (tab === 'out' && p.stockQuantity > 0) return false;
      if (tab === 'expiring' && !(p.expiryDate && p.expiryDate <= warnCutoff)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    });
  }, [activeProducts, search, tab, warnCutoff]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Inventory Overview</h1>
          <p className="text-sm text-slate-500">Real-time stock levels, expiry watch, and valuation</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('stock_movements')}>
            <History className="h-3.5 w-3.5" />
            Movement Ledger
          </Button>
          {can('inventory.adjust') && (
            <Button variant="primary" size="sm" onClick={() => navigate('stock_adjustment')}>
              <Plus className="h-3.5 w-3.5" />
              Adjust Stock
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active SKUs</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{activeProducts.length}</p>
        </div>
        {showCost && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Stock Value at Cost</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">{formatCurrency(totalCostVal, sym)}</p>
          </div>
        )}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Stock Value at Selling Price</p>
          <p className="mt-1 font-mono text-xl font-bold text-blue-700 tabular-nums">{formatCurrency(totalRetailVal, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Low / Out of Stock</p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-700">
            {activeProducts.filter((p) => p.stockQuantity <= p.minStockLevel).length}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          {(
            [
              { id: 'all', label: 'All Stock' },
              { id: 'low', label: 'Low Stock' },
              { id: 'out', label: 'Out of Stock' },
              { id: 'expiring', label: 'Expiring / Expired' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 font-medium transition whitespace-nowrap ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[200px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product..." className={`${inputCls} py-1.5 pl-8 text-xs`} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 text-right font-medium">On Hand</th>
                <th className="px-4 py-3 text-right font-medium">Min Level</th>
                {showCost && <th className="px-4 py-3 text-right font-medium">Value (Cost)</th>}
                <th className="px-4 py-3 text-right font-medium">Value (Retail)</th>
                <th className="px-4 py-3 font-medium">Expiry</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const expired = p.expiryDate && p.expiryDate < today;
                const expiring = p.expiryDate && !expired && p.expiryDate <= warnCutoff;
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.sku} · {p.baseUnit}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatQty(p.stockQuantity)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-500 tabular-nums">{p.minStockLevel}</td>
                    {showCost && (
                      <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                        {formatCurrency(mulMoney(p.purchaseCost, p.stockQuantity), sym)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatCurrency(mulMoney(p.sellingPrice, p.stockQuantity), sym)}
                    </td>
                    <td className={`px-4 py-3 font-mono text-[11px] ${expired ? 'font-semibold text-red-700' : expiring ? 'text-amber-700' : 'text-slate-600'}`}>
                      {p.expiryDate ? formatDate(p.expiryDate, snapshot.settings.dateFormat) : '—'}
                      {expired ? ' (Expired)' : expiring ? ' (Soon)' : ''}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          p.stockQuantity <= 0 ? 'text-red-700' : p.stockQuantity <= p.minStockLevel ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {p.stockQuantity <= 0 ? 'Out of stock' : p.stockQuantity <= p.minStockLevel ? 'Low stock' : 'Healthy'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const StockAdjustmentPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify } = useStore();
  const [productId, setProductId] = useState(snapshot?.products[0]?.id ?? '');
  const [type, setType] = useState<StockAdjustment['type']>('damaged');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (!snapshot || !user) return null;
  const selectedProduct = snapshot.products.find((p) => p.id === productId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockAdjustmentSchema.safeParse({
      productId,
      type,
      quantity: Number(quantity),
      reason,
    });
    if (!parsed.success) {
      notify('error', 'Validation Error', parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    try {
      await recordStockAdjustment(user, parsed.data);
      await refresh(user);
      notify('success', 'Stock Adjusted', 'Inventory ledger and audit log updated.');
      setReason('');
      setQuantity('1');
    } catch (err) {
      notify('error', 'Adjustment Failed', err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <button onClick={() => navigate('inventory')} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Inventory
        </button>
        <h1 className="text-2xl font-bold text-slate-900">Manual Stock Adjustment</h1>
        <p className="text-sm text-slate-500">Every change writes permanently to the immutable inventory ledger.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <Field label="Product" required>
          <select className={inputCls} value={productId} onChange={(e) => setProductId(e.target.value)} required>
            {snapshot.products.filter((p) => p.status === 'active').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) — Current: {formatQty(p.stockQuantity)} {p.baseUnit}
              </option>
            ))}
          </select>
        </Field>
        {selectedProduct && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            Current stock on hand: <strong className="font-mono">{formatQty(selectedProduct.stockQuantity)} {selectedProduct.baseUnit}(s)</strong>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Adjustment Type" required>
            <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as StockAdjustment['type'])}>
              <option value="add">Stock Count Addition (+)</option>
              <option value="remove">Stock Count Correction (−)</option>
              <option value="damaged">Damaged Stock (−)</option>
              <option value="expired">Expired Stock (−)</option>
              <option value="lost">Lost / Theft Write-off (−)</option>
            </select>
          </Field>
          <Field label={`Quantity (${selectedProduct?.baseUnit ?? 'units'})`} required>
            <input type="number" min="0.1" step="any" className={`${inputCls} font-mono`} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
          </Field>
        </div>
        <Field label="Reason (required for audit trail)" required>
          <textarea className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g., Broken bottles during shelf restocking, physical stock count reconciliation..." required />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('inventory')}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Recording...' : 'Record Adjustment'}</Button>
        </div>
      </form>
    </div>
  );
};

export const StockMovementsPage: React.FC = () => {
  const { snapshot } = useStore();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  if (!snapshot) return null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.inventoryMovements.filter((m) => {
      if (typeFilter !== 'all' && m.movementType !== typeFilter) return false;
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        m.referenceLabel.toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
      );
    });
  }, [snapshot.inventoryMovements, search, typeFilter]);

  const handleExport = () => {
    downloadCsv(
      'nairatill-stock-ledger',
      ['Date', 'Product', 'SKU', 'Type', 'Change', 'Previous', 'New', 'Reference', 'User', 'Reason'],
      filtered.map((m) => [
        m.createdAt,
        m.productName,
        m.sku,
        m.movementType,
        m.quantityChange,
        m.previousStock,
        m.newStock,
        m.referenceLabel,
        m.userName,
        m.reason,
      ]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Stock Movement Ledger</h1>
          <p className="text-sm text-slate-500">Immutable record of every stock inflow, sale, purchase, return, and write-off</p>
        </div>
        <Button variant="secondary" size="sm" onClick={handleExport}>
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product, reference, user, reason..." className={`${inputCls} min-w-[200px] flex-1`} />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Movement Types</option>
          <option value="sale">Sale</option>
          <option value="purchase_receive">Purchase Receive</option>
          <option value="adjustment_add">Adjustment Add</option>
          <option value="adjustment_remove">Adjustment Remove</option>
          <option value="damaged">Damaged</option>
          <option value="expired">Expired</option>
          <option value="lost">Lost</option>
          <option value="return_restock">Return Restock</option>
          <option value="opening_stock">Opening Stock</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Change</th>
                <th className="px-4 py-3 text-right font-medium">Prev → New</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">User / Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDateTime(m.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{m.productName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{m.sku}</div>
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-700">{m.movementType.replace(/_/g, ' ')}</td>
                  <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${m.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {m.quantityChange > 0 ? `+${formatQty(m.quantityChange)}` : formatQty(m.quantityChange)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                    {formatQty(m.previousStock)} → {formatQty(m.newStock)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700">{m.referenceLabel}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="font-medium text-slate-800">{m.userName}</div>
                    <div className="text-[11px] text-slate-500">{m.reason}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
