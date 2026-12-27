import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Plus, Printer, Trash2, XCircle } from 'lucide-react';
import { Button, EmptyState, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  receivePurchaseGoods,
  recordSupplierPayment,
} from '../db/repository.ts';
import { addMoney, formatCurrency, formatDate, mulMoney, round2 } from '../lib/money.ts';
import type { PaymentMethod, Purchase } from '../types/pos.ts';

export const PurchasesPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [receivePo, setReceivePo] = useState<Purchase | null>(null);
  const [receiveMap, setReceiveMap] = useState<Record<string, string>>({});
  const [payPo, setPayPo] = useState<Purchase | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [invoicePo, setInvoicePo] = useState<Purchase | null>(null);

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;

  const openReceiveModal = (po: Purchase) => {
    const items = snapshot.purchaseItems.filter((i) => i.purchaseId === po.id);
    const map: Record<string, string> = {};
    for (const it of items) {
      map[it.id] = String(Math.max(0, round2(it.orderedQty - it.receivedQty)));
    }
    setReceiveMap(map);
    setReceivePo(po);
  };

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePo) return;
    try {
      const deliveries = Object.entries(receiveMap).map(([purchaseItemId, qty]) => ({
        purchaseItemId,
        qtyToReceive: Number(qty) || 0,
      }));
      await receivePurchaseGoods(user, receivePo.id, deliveries);
      await refresh(user);
      setReceivePo(null);
      notify('success', 'Stock Received', `Inventory updated for ${receivePo.purchaseNumber}.`);
    } catch (err) {
      notify('error', 'Receive Failed', err instanceof Error ? err.message : 'Unable to receive stock.');
    }
  };

  const handleCancel = async (po: Purchase) => {
    if (!window.confirm(`Cancel purchase order ${po.purchaseNumber}? Any received stock will be reversed.`)) return;
    try {
      await cancelPurchaseOrder(user, po.id, 'Cancelled from purchase management');
      await refresh(user);
      notify('info', 'Purchase Cancelled', `${po.purchaseNumber} reversed.`);
    } catch (err) {
      notify('error', 'Cancel Failed', err instanceof Error ? err.message : 'Could not cancel purchase.');
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payPo) return;
    try {
      await recordSupplierPayment(user, {
        supplierId: payPo.supplierId,
        purchaseId: payPo.id,
        amount: Number(payAmt),
        method: payMethod,
      });
      await refresh(user);
      setPayPo(null);
      notify('success', 'Payment Recorded', `Supplier balance reduced for ${payPo.purchaseNumber}.`);
    } catch (err) {
      notify('error', 'Payment Failed', err instanceof Error ? err.message : 'Unable to record payment.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Purchases &amp; Restocking</h1>
          <p className="text-sm text-slate-500">Supplier purchase orders, partial deliveries, and restock ledger</p>
        </div>
        {can('purchases.manage') && (
          <Button variant="emerald" size="sm" onClick={() => navigate('purchase_new')}>
            <Plus className="h-3.5 w-3.5" />
            New Purchase Order
          </Button>
        )}
      </div>

      {snapshot.purchases.length === 0 ? (
        <EmptyState
          title="No purchase orders yet"
          description="Create a purchase order to restock products from suppliers."
          action={<Button onClick={() => navigate('purchase_new')}>New Purchase Order</Button>}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-medium">PO Number</th>
                  <th className="px-4 py-3 font-medium">Supplier</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Paid</th>
                  <th className="px-4 py-3 text-right font-medium">Balance</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshot.purchases.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{po.purchaseNumber}</td>
                    <td className="px-4 py-3 text-slate-700">{po.supplierName}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium capitalize ${
                          po.status === 'received'
                            ? 'text-emerald-700'
                            : po.status === 'cancelled'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {po.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {formatDate(po.createdAt, snapshot.settings.dateFormat)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatCurrency(po.totalAmount, sym)}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{formatCurrency(po.amountPaid, sym)}</td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums ${po.balanceDue > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}`}>
                      {po.balanceDue > 0 ? formatCurrency(po.balanceDue, sym) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {po.status !== 'received' && po.status !== 'cancelled' && can('purchases.manage') && (
                          <button
                            onClick={() => openReceiveModal(po)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Receive
                          </button>
                        )}
                        {po.balanceDue > 0 && po.status !== 'cancelled' && can('purchases.manage') && (
                          <button
                            onClick={() => { setPayAmt(String(po.balanceDue)); setPayPo(po); }}
                            className="rounded bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                          >
                            Pay
                          </button>
                        )}
                        <button
                          onClick={() => setInvoicePo(po)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-200"
                          title="Print purchase invoice"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {po.status !== 'cancelled' && can('purchases.manage') && (
                          <button
                            onClick={() => handleCancel(po)}
                            className="rounded p-1.5 text-red-500 hover:bg-red-50"
                            title="Cancel PO"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receive Goods Modal */}
      <Modal open={Boolean(receivePo)} onClose={() => setReceivePo(null)} title={`Receive Goods · ${receivePo?.purchaseNumber ?? ''}`} maxWidth="max-w-lg">
        {receivePo && (
          <form onSubmit={handleReceive} className="space-y-3">
            <p className="text-xs text-slate-500">Enter received quantities. Partial deliveries automatically update stock and keep the order open.</p>
            <div className="divide-y divide-slate-100">
              {snapshot.purchaseItems
                .filter((i) => i.purchaseId === receivePo.id)
                .map((it) => {
                  const remaining = Math.max(0, round2(it.orderedQty - it.receivedQty));
                  return (
                    <div key={it.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{it.productName}</p>
                        <p className="text-[11px] text-slate-500">
                          Ordered {it.orderedQty} · Received {it.receivedQty} · Remaining {remaining}
                        </p>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={remaining}
                        step="any"
                        value={receiveMap[it.id] ?? '0'}
                        onChange={(e) => setReceiveMap((m) => ({ ...m, [it.id]: e.target.value }))}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
                      />
                    </div>
                  );
                })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setReceivePo(null)}>Cancel</Button>
              <Button type="submit" variant="emerald">Confirm Stock Receipt</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Supplier Payment Modal */}
      <Modal open={Boolean(payPo)} onClose={() => setPayPo(null)} title={`Pay Supplier · ${payPo?.purchaseNumber ?? ''}`} maxWidth="max-w-sm">
        {payPo && (
          <form onSubmit={handlePay} className="space-y-3">
            <p className="text-xs text-slate-500">Balance due to {payPo.supplierName}: <strong className="font-mono">{formatCurrency(payPo.balanceDue, sym)}</strong></p>
            <Field label="Amount" required>
              <input type="number" step="any" min="1" max={payPo.balanceDue} className={inputCls} value={payAmt} onChange={(e) => setPayAmt(e.target.value)} required />
            </Field>
            <Field label="Method" required>
              <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="pos_terminal">POS Terminal</option>
              </select>
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPayPo(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Record Payment</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Purchase Invoice Modal */}
      <Modal open={Boolean(invoicePo)} onClose={() => setInvoicePo(null)} title={`Purchase Invoice · ${invoicePo?.purchaseNumber ?? ''}`} maxWidth="max-w-xl">
        {invoicePo && (
          <div className="space-y-4">
            <div className="no-print flex justify-end">
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </Button>
            </div>
            <div className="print-area space-y-4 rounded-lg border border-slate-200 bg-white p-6 text-xs">
              <div className="flex justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{snapshot.settings.shopName}</h3>
                  <p className="text-slate-500">{snapshot.settings.address}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-bold">{invoicePo.purchaseNumber}</p>
                  <p className="text-slate-500">Supplier: {invoicePo.supplierName}</p>
                  <p className="text-slate-500 capitalize">Status: {invoicePo.status.replace('_', ' ')}</p>
                </div>
              </div>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Ordered</th>
                    <th className="py-2 text-right">Received</th>
                    <th className="py-2 text-right">Unit Cost</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.purchaseItems.filter((i) => i.purchaseId === invoicePo.id).map((it) => (
                    <tr key={it.id}>
                      <td className="py-2">{it.productName}</td>
                      <td className="py-2 text-right font-mono">{it.orderedQty}</td>
                      <td className="py-2 text-right font-mono">{it.receivedQty}</td>
                      <td className="py-2 text-right font-mono">{formatCurrency(it.unitCost, sym)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatCurrency(it.lineTotal, sym)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="space-y-1 border-t border-slate-200 pt-3 text-right font-mono">
                <p>Subtotal: {formatCurrency(invoicePo.subtotal, sym)}</p>
                {invoicePo.discountAmount > 0 && <p>Discount: -{formatCurrency(invoicePo.discountAmount, sym)}</p>}
                {invoicePo.additionalCosts > 0 && <p>Shipping/Extra: {formatCurrency(invoicePo.additionalCosts, sym)}</p>}
                <p className="text-sm font-bold">Total: {formatCurrency(invoicePo.totalAmount, sym)}</p>
                <p className="text-emerald-700">Paid: {formatCurrency(invoicePo.amountPaid, sym)}</p>
                <p className="text-red-700">Balance Due: {formatCurrency(invoicePo.balanceDue, sym)}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export const NewPurchasePage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify } = useStore();
  const [supplierId, setSupplierId] = useState(snapshot?.suppliers[0]?.id ?? '');
  const [status, setStatus] = useState<'draft' | 'ordered' | 'received'>('received');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [additionalCosts, setAdditionalCosts] = useState('0');
  const [amountPaid, setAmountPaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Array<{ productId: string; qty: string; unitCost: string }>>([]);
  const [saving, setSaving] = useState(false);

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;

  const addLine = () => {
    const first = snapshot.products.find((p) => p.status === 'active');
    if (!first) return;
    setLines((prev) => [...prev, { productId: first.id, qty: '10', unitCost: String(first.purchaseCost) }]);
  };

  const subtotal = addMoney(...lines.map((l) => mulMoney(Number(l.qty) || 0, Number(l.unitCost) || 0)));
  const total = Math.max(0, round2(subtotal - (Number(discountAmount) || 0) + (Number(additionalCosts) || 0)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      notify('error', 'Select a Supplier');
      return;
    }
    if (lines.length === 0) {
      notify('error', 'Add Products', 'Add at least one item to restock.');
      return;
    }
    setSaving(true);
    try {
      const po = await createPurchaseOrder(user, {
        supplierId,
        status,
        discountAmount: Number(discountAmount) || 0,
        additionalCosts: Number(additionalCosts) || 0,
        amountPaid: Number(amountPaid) || 0,
        paymentMethod,
        notes,
        items: lines.map((l) => {
          const prod = snapshot.products.find((p) => p.id === l.productId)!;
          return {
            productId: prod.id,
            unitName: prod.baseUnit,
            conversionFactor: 1,
            orderedQty: Number(l.qty) || 0,
            unitCost: Number(l.unitCost) || 0,
          };
        }),
      });
      await refresh(user);
      notify('success', `Purchase ${po.purchaseNumber} Created`, status === 'received' ? 'Stock quantities updated automatically.' : 'Saved purchase order.');
      navigate('purchases');
    } catch (err) {
      notify('error', 'Purchase Failed', err instanceof Error ? err.message : 'Unable to create purchase order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button type="button" onClick={() => navigate('purchases')} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Purchases
          </button>
          <h1 className="text-2xl font-bold text-slate-900">New Purchase Order</h1>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('purchases')}>Cancel</Button>
          <Button type="submit" variant="emerald" disabled={saving}>{saving ? 'Saving...' : 'Save Purchase'}</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Supplier" required>
              <select className={inputCls} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
                <option value="">Select supplier</option>
                {snapshot.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Purchase Status" required>
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="received">Received Now (Auto-add to stock)</option>
                <option value="ordered">Ordered (Pending delivery)</option>
                <option value="draft">Draft</option>
              </select>
            </Field>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Purchase Items</h2>
              <Button type="button" variant="secondary" size="sm" onClick={addLine}>+ Add Product</Button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <select
                    className="col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    value={line.productId}
                    onChange={(e) => {
                      const prod = snapshot.products.find((p) => p.id === e.target.value);
                      setLines((p) =>
                        p.map((x, i) =>
                          i === idx ? { ...x, productId: e.target.value, unitCost: String(prod?.purchaseCost ?? 0) } : x,
                        ),
                      );
                    }}
                  >
                    {snapshot.products.filter((p) => p.status === 'active').map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.baseUnit})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs"
                    placeholder="Qty"
                    value={line.qty}
                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs"
                    placeholder="Unit cost"
                    value={line.unitCost}
                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, unitCost: e.target.value } : x)))}
                  />
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {lines.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">
                  Click “+ Add Product” to start building this purchase order.
                </p>
              )}
            </div>
          </div>

          <Field label="Notes">
            <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Cost &amp; Payment</h2>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Subtotal</span><span className="font-mono font-semibold">{formatCurrency(subtotal, sym)}</span></div>
          <Field label="Supplier Discount">
            <input type="number" min="0" className={`${inputCls} font-mono`} value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
          </Field>
          <Field label="Shipping / Additional Costs">
            <input type="number" min="0" className={`${inputCls} font-mono`} value={additionalCosts} onChange={(e) => setAdditionalCosts(e.target.value)} />
          </Field>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
            <span>Total Cost</span>
            <span className="font-mono">{formatCurrency(total, sym)}</span>
          </div>
          <Field label="Amount Paid Now">
            <input type="number" min="0" max={total} className={`${inputCls} font-mono`} value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} />
          </Field>
          <Field label="Payment Method">
            <select className={inputCls} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="pos_terminal">POS Terminal</option>
            </select>
          </Field>
          <p className="text-xs text-slate-500">
            Unpaid Balance: <strong className="font-mono text-red-700">{formatCurrency(Math.max(0, total - (Number(amountPaid) || 0)), sym)}</strong>
          </p>
        </div>
      </div>
    </form>
  );
};
