import React, { useEffect, useState } from 'react';
import { Printer, RotateCcw, Search } from 'lucide-react';
import { ReturnReceiptModal } from '../components/ReceiptModal.tsx';
import { Button, Field, inputCls } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { processSalesReturn } from '../db/repository.ts';
import { formatCurrency, formatDateTime, formatQty, getPaymentMethodLabel, round2 } from '../lib/money.ts';
import type { PaymentMethod, ReturnDisposition, ReturnReason, Sale, SalesReturn } from '../types/pos.ts';

export const ReturnsPage: React.FC<{ initialReceipt?: string }> = ({ initialReceipt }) => {
  const { user, snapshot, refresh, notify, can } = useStore();
  const [receiptQuery, setReceiptQuery] = useState(initialReceipt ?? '');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [lineSelections, setLineSelections] = useState<Record<string, { qty: string; disposition: ReturnDisposition }>>({});
  const [reason, setReason] = useState<ReturnReason>('damaged');
  const [reasonNotes, setReasonNotes] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [busy, setBusy] = useState(false);
  const [printReturn, setPrintReturn] = useState<SalesReturn | null>(null);

  useEffect(() => {
    if (initialReceipt && snapshot) {
      const found = snapshot.sales.find((s) => s.receiptNumber.toLowerCase() === initialReceipt.toLowerCase());
      if (found) setSelectedSale(found);
    }
  }, [initialReceipt, snapshot]);

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;

  const findSale = (e: React.FormEvent) => {
    e.preventDefault();
    const q = receiptQuery.trim().toLowerCase();
    const found = snapshot.sales.find((s) => s.receiptNumber.toLowerCase() === q);
    if (!found) {
      notify('error', 'Receipt Not Found', `No sale found matching "${receiptQuery}".`);
      setSelectedSale(null);
      return;
    }
    setSelectedSale(found);
    setLineSelections({});
  };

  const saleItems = selectedSale ? snapshot.saleItems.filter((i) => i.saleId === selectedSale.id) : [];

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale) return;
    setBusy(true);
    try {
      const ret = await processSalesReturn(user, {
        saleId: selectedSale.id,
        reason,
        reasonNotes,
        refundMethod,
        items: Object.entries(lineSelections).map(([saleItemId, cfg]) => ({
          saleItemId,
          qtyToReturn: Number(cfg.qty) || 0,
          disposition: cfg.disposition,
        })),
      });
      await refresh(user);
      setPrintReturn(ret);
      setSelectedSale(null);
      setReceiptQuery('');
      setLineSelections({});
      setReasonNotes('');
      notify('success', `Return Processed · ${ret.returnNumber}`, `Refund total: ${formatCurrency(ret.totalRefund, sym)}`);
    } catch (err) {
      notify('error', 'Return Failed', err instanceof Error ? err.message : 'Unable to process return.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Returns &amp; Refunds</h1>
        <p className="text-sm text-slate-500">Every return links strictly to its original receipt and updates stock &amp; cash ledgers.</p>
      </div>

      {can('returns.process') && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Initiate Return from Receipt</h2>
          <form onSubmit={findSale} className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={receiptQuery}
                onChange={(e) => setReceiptQuery(e.target.value)}
                placeholder="Enter receipt number (e.g., NT-1000)..."
                className={`${inputCls} pl-9 font-mono`}
                required
              />
            </div>
            <Button type="submit" variant="primary">Find Receipt</Button>
          </form>

          {selectedSale && (
            <form onSubmit={handleProcessReturn} className="mt-5 space-y-4 border-t border-slate-200 pt-5">
              <div className="flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">{selectedSale.receiptNumber}</span>
                  <span className="text-slate-500"> · {formatDateTime(selectedSale.createdAt, snapshot.settings.dateFormat)}</span>
                </div>
                <span className="font-mono text-slate-700">
                  Max refundable: <strong>{formatCurrency(selectedSale.totalAmount - selectedSale.refundedTotal, sym)}</strong>
                </span>
              </div>

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {saleItems.map((it) => {
                  const maxQty = Math.max(0, round2(it.quantity - it.returnedQuantity));
                  const sel = lineSelections[it.id] ?? { qty: '0', disposition: 'restock' as ReturnDisposition };
                  return (
                    <div key={it.id} className="grid grid-cols-1 items-center gap-3 p-3 text-xs sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <p className="font-semibold text-slate-900">{it.productName}</p>
                        <p className="text-[11px] text-slate-500">
                          Sold {formatQty(it.quantity)} {it.unitName} · Refundable: {formatQty(maxQty)}
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="number"
                          min="0"
                          max={maxQty}
                          step="any"
                          disabled={maxQty <= 0}
                          value={sel.qty}
                          onChange={(e) =>
                            setLineSelections((p) => ({ ...p, [it.id]: { ...sel, qty: e.target.value } }))
                          }
                          placeholder="Qty"
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <select
                          disabled={maxQty <= 0}
                          value={sel.disposition}
                          onChange={(e) =>
                            setLineSelections((p) => ({ ...p, [it.id]: { ...sel, disposition: e.target.value as ReturnDisposition } }))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="restock">Return to sellable stock</option>
                          <option value="damaged">Record as damaged stock</option>
                          <option value="expired">Record as expired stock</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Return Reason" required>
                  <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)}>
                    <option value="damaged">Damaged Product</option>
                    <option value="wrong_product">Wrong Product</option>
                    <option value="expired">Expired Product</option>
                    <option value="customer_changed_mind">Customer Changed Mind</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="Refund Method" required>
                  <select className={inputCls} value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}>
                    <option value="cash">Cash Refund</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="pos_terminal">POS Reversal</option>
                  </select>
                </Field>
                <Field label="Notes">
                  <input className={inputCls} value={reasonNotes} onChange={(e) => setReasonNotes(e.target.value)} placeholder="Condition / details" />
                </Field>
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="danger" disabled={busy}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  {busy ? 'Processing...' : 'Approve & Issue Refund'}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Return History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Return History ({snapshot.salesReturns.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Return No.</th>
                <th className="px-4 py-3 font-medium">Original Receipt</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 text-right font-medium">Refund</th>
                <th className="px-4 py-3 text-right font-medium">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.salesReturns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{r.returnNumber}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{r.receiptNumber}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {formatDateTime(r.createdAt, snapshot.settings.dateFormat)}
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-700">{r.reason.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-slate-600">{getPaymentMethodLabel(r.refundMethod)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-red-700 tabular-nums">
                    -{formatCurrency(r.totalRefund, sym)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setPrintReturn(r)} className="rounded p-1.5 text-slate-600 hover:bg-slate-200">
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {snapshot.salesReturns.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">No returns recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReturnReceiptModal
        open={Boolean(printReturn)}
        onClose={() => setPrintReturn(null)}
        salesReturn={printReturn}
        items={printReturn ? snapshot.salesReturnItems.filter((i) => i.returnId === printReturn.id) : []}
        settings={snapshot.settings}
      />
    </div>
  );
};
