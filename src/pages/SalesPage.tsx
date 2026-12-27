import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Printer, RotateCcw, Search } from 'lucide-react';
import { ReceiptModal } from '../components/ReceiptModal.tsx';
import { Button, EmptyState, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { recordCustomerPayment } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { formatCurrency, formatDateTime, formatQty, getPaymentMethodLabel } from '../lib/money.ts';
import type { PaymentMethod, Sale } from '../types/pos.ts';

export const SalesPage: React.FC = () => {
  const { snapshot, navigate } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.sales.filter((s) => {
      if (statusFilter !== 'all' && s.paymentStatus !== statusFilter) return false;
      if (methodFilter !== 'all' && s.primaryPaymentMethod !== methodFilter) return false;
      if (!q) return true;
      return (
        s.receiptNumber.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q) ||
        (s.customerName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [snapshot, search, statusFilter, methodFilter]);

  if (!snapshot) return null;
  const sym = snapshot.settings.currencySymbol;

  const handleExport = () => {
    downloadCsv(
      'nairatill-sales-history',
      ['Receipt', 'Date', 'Cashier', 'Customer', 'Method', 'Status', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid', 'Balance'],
      filtered.map((s) => [
        s.receiptNumber,
        s.createdAt,
        s.cashierName,
        s.customerName ?? 'Walk-in',
        s.primaryPaymentMethod,
        s.paymentStatus,
        s.subtotal,
        s.discountTotal,
        s.taxTotal,
        s.totalAmount,
        s.amountPaid,
        s.balanceDue,
      ]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sales History</h1>
          <p className="text-sm text-slate-500">{filtered.length} transaction(s) matching current filters</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button variant="emerald" size="sm" onClick={() => navigate('pos')}>
            New Sale
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt number, customer, cashier..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="unpaid">Unpaid</option>
          <option value="refunded">Refunded</option>
          <option value="partially_refunded">Partially Refunded</option>
        </select>
        <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Methods</option>
          <option value="cash">Cash</option>
          <option value="bank_transfer">Bank Transfer</option>
          <option value="pos_terminal">POS Terminal</option>
          <option value="split">Split</option>
          <option value="credit">Credit</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching sales found"
          description="Adjust your search filter or complete a sale in POS Checkout."
          action={<Button onClick={() => navigate('pos')}>Open POS</Button>}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-medium">Receipt</th>
                  <th className="px-4 py-3 font-medium">Date &amp; Time</th>
                  <th className="px-4 py-3 font-medium">Cashier</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Balance</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => navigate('sale_detail', s.id)}
                        className="font-mono font-semibold text-blue-700 hover:underline"
                      >
                        {s.receiptNumber}
                      </button>
                      {s.syncStatus === 'pending_sync' && (
                        <div className="text-[10px] text-amber-700">Offline · Pending Sync</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums">
                      {formatDateTime(s.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{s.cashierName}</td>
                    <td className="px-4 py-3 text-slate-700">{s.customerName ?? 'Walk-in'}</td>
                    <td className="px-4 py-3 text-slate-600">{getPaymentMethodLabel(s.primaryPaymentMethod)}</td>
                    <td className="px-4 py-3">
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
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(s.totalAmount, sym)}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums ${s.balanceDue > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}`}>
                      {s.balanceDue > 0 ? formatCurrency(s.balanceDue, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setReceiptSale(s)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                        title="Reprint receipt"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ReceiptModal
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        items={receiptSale ? snapshot.saleItems.filter((si) => si.saleId === receiptSale.id) : []}
        payments={receiptSale ? snapshot.salePayments.filter((sp) => sp.saleId === receiptSale.id) : []}
        settings={snapshot.settings}
      />
    </div>
  );
};

export const SaleDetailPage: React.FC<{ saleId?: string }> = ({ saleId }) => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [printOpen, setPrintOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');

  if (!snapshot || !user) return null;
  const sale = snapshot.sales.find((s) => s.id === saleId);
  if (!sale) {
    return (
      <EmptyState
        title="Sale not found"
        description="This receipt record could not be located."
        action={<Button onClick={() => navigate('sales')}>Back to Sales</Button>}
      />
    );
  }

  const sym = snapshot.settings.currencySymbol;
  const items = snapshot.saleItems.filter((i) => i.saleId === sale.id);
  const payments = snapshot.salePayments.filter((p) => p.saleId === sale.id);
  const returns = snapshot.salesReturns.filter((r) => r.saleId === sale.id);

  const handlePayBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sale.customerId) return;
    try {
      await recordCustomerPayment(user, {
        customerId: sale.customerId,
        saleId: sale.id,
        amount: Number(payAmount),
        method: payMethod,
        reference: payRef.trim() || undefined,
      });
      await refresh(user);
      setPayOpen(false);
      notify('success', 'Payment Recorded', `Updated balance for ${sale.receiptNumber}.`);
    } catch (err) {
      notify('error', 'Payment Failed', err instanceof Error ? err.message : 'Unable to record payment.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            onClick={() => navigate('sales')}
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sales History
          </button>
          <h1 className="font-mono text-2xl font-bold text-slate-900">{sale.receiptNumber}</h1>
          <p className="text-xs text-slate-500">
            {formatDateTime(sale.createdAt, snapshot.settings.dateFormat, snapshot.settings.timeZone)} · Cashier: {sale.cashierName}
            {sale.customerName ? ` · Customer: ${sale.customerName}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sale.balanceDue > 0 && sale.customerId && can('customers.payment') && (
            <Button
              variant="emerald"
              size="sm"
              onClick={() => { setPayAmount(String(sale.balanceDue)); setPayOpen(true); }}
            >
              Record Balance Payment
            </Button>
          )}
          {can('returns.process') && sale.paymentStatus !== 'refunded' && (
            <Button variant="secondary" size="sm" onClick={() => navigate('returns', sale.receiptNumber)}>
              <RotateCcw className="h-3.5 w-3.5" />
              Process Return
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => setPrintOpen(true)}>
            <Printer className="h-3.5 w-3.5" />
            Print Receipt
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Sold Items</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 font-medium">Product</th>
                <th className="pb-2 text-right font-medium">Qty</th>
                <th className="pb-2 text-right font-medium">Unit Price</th>
                <th className="pb-2 text-right font-medium">Discount</th>
                <th className="pb-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{it.productName}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.sku} · {it.unitName}
                      {it.returnedQuantity > 0 ? ` · Returned: ${it.returnedQuantity}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatQty(it.quantity)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrency(it.unitPrice, sym)}</td>
                  <td className="py-2.5 text-right font-mono text-red-700 tabular-nums">
                    {it.discount > 0 ? `-${formatCurrency(it.discount, sym)}` : '—'}
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold tabular-nums">{formatCurrency(it.lineTotal, sym)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Summary</h2>
            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span className="font-mono">{formatCurrency(sale.subtotal, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Discount</span><span className="font-mono text-red-700">-{formatCurrency(sale.discountTotal, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tax ({sale.taxInclusive ? 'incl.' : 'excl.'})</span><span className="font-mono">{formatCurrency(sale.taxTotal, sym)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold"><span>Total</span><span className="font-mono">{formatCurrency(sale.totalAmount, sym)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Paid</span><span className="font-mono text-emerald-700">{formatCurrency(sale.amountPaid, sym)}</span></div>
              {sale.refundedTotal > 0 && (
                <div className="flex justify-between"><span className="text-slate-500">Refunded</span><span className="font-mono text-red-700">{formatCurrency(sale.refundedTotal, sym)}</span></div>
              )}
              <div className="flex justify-between"><span className="text-slate-500">Balance Due</span><span className="font-mono font-semibold text-red-700">{formatCurrency(sale.balanceDue, sym)}</span></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Payments</h2>
            <div className="space-y-2 text-xs">
              {payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-slate-600">{getPaymentMethodLabel(p.method)}{p.reference ? ` · ${p.reference}` : ''}</span>
                  <span className="font-mono font-medium tabular-nums">{formatCurrency(p.amount, sym)}</span>
                </div>
              ))}
              {payments.length === 0 && <p className="text-slate-500">Credit sale — no upfront payment recorded.</p>}
            </div>
          </div>

          {returns.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-2 text-sm font-semibold text-slate-900">Linked Returns</h2>
              <div className="space-y-1.5 text-xs">
                {returns.map((r) => (
                  <div key={r.id} className="flex justify-between">
                    <span className="font-mono text-slate-700">{r.returnNumber}</span>
                    <span className="font-mono text-red-700">-{formatCurrency(r.totalRefund, sym)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ReceiptModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        sale={sale}
        items={items}
        payments={payments}
        settings={snapshot.settings}
      />

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record Customer Balance Payment" maxWidth="max-w-sm">
        <form onSubmit={handlePayBalance} className="space-y-3">
          <Field label="Amount" required>
            <input type="number" step="any" min="1" max={sale.balanceDue} className={inputCls} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
          </Field>
          <Field label="Method" required>
            <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="pos_terminal">POS Terminal</option>
            </select>
          </Field>
          <Field label="Reference (optional)">
            <input className={inputCls} value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald">Record Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
