import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { formatCurrency, formatDateTime, formatQty, getPaymentMethodLabel } from '../lib/money.ts';
import type { Sale, SaleItem, SalePayment, SalesReturn, SalesReturnItem, ShopSettings } from '../types/pos.ts';
import { BarcodeSvg } from './BarcodeSvg.tsx';
import { Button } from './ui.tsx';

export const ReceiptModal: React.FC<{
  open: boolean;
  onClose: () => void;
  sale: Sale | null;
  items: SaleItem[];
  payments: SalePayment[];
  settings: ShopSettings;
}> = ({ open, onClose, sale, items, payments, settings }) => {
  const [paperMode, setPaperMode] = useState<'80' | '58' | 'a4'>(settings.thermalPaperWidth);

  if (!open || !sale) return null;

  const sym = settings.currencySymbol;
  const printClass =
    paperMode === '58'
      ? 'thermal-58 max-w-[260px]'
      : paperMode === '80'
        ? 'thermal-80 max-w-[340px]'
        : 'max-w-[640px]';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Receipt Preview · {sale.receiptNumber}</h3>
            <p className="text-xs text-slate-500">Thermal 58mm/80mm or standard printer format</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
              {(['58', '80', 'a4'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setPaperMode(m)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    paperMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'a4' ? 'Standard' : `${m}mm`}
                </button>
              ))}
            </div>
            <Button variant="emerald" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6">
          <div
            className={`print-area ${paperMode === '58' ? 'thermal-58' : paperMode === '80' ? 'thermal-80' : ''} mx-auto rounded-lg border border-slate-200 bg-white p-5 font-mono text-xs text-slate-900 shadow-xs ${printClass}`}
          >
            <div className="text-center">
              <p className="font-sans text-base font-bold tracking-tight">{settings.shopName}</p>
              {settings.tagline && <p className="text-[11px] text-slate-600">{settings.tagline}</p>}
              <p className="mt-1 text-[11px] text-slate-600">{settings.address}</p>
              <p className="text-[11px] text-slate-600">Tel: {settings.phone}</p>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt:</span>
                <span className="font-semibold">{sale.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date:</span>
                <span className="tabular-nums">{formatDateTime(sale.createdAt, settings.dateFormat, settings.timeZone)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cashier:</span>
                <span>{sale.cashierName}</span>
              </div>
              {sale.customerName && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer:</span>
                  <span>{sale.customerName}</span>
                </div>
              )}
              {sale.syncStatus === 'pending_sync' && (
                <p className="pt-1 text-center text-[10px] font-semibold text-amber-700">
                  Recorded Offline · Pending Sync
                </p>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <table className="w-full text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="pb-1.5 font-medium">Item</th>
                  <th className="pb-1.5 text-right font-medium">Qty</th>
                  <th className="pb-1.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-1.5 pr-2 align-top">
                      <div className="font-sans font-medium text-slate-900">{item.productName}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {formatCurrency(item.unitPrice, sym)} / {item.unitName}
                        {item.discount > 0 ? ` · Disc -${formatCurrency(item.discount, sym)}` : ''}
                      </div>
                    </td>
                    <td className="py-1.5 text-right align-top tabular-nums">{formatQty(item.quantity)}</td>
                    <td className="py-1.5 text-right align-top font-medium tabular-nums">
                      {formatCurrency(item.lineTotal, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span>{formatCurrency(sale.subtotal, sym)}</span>
              </div>
              {sale.discountTotal > 0 && (
                <div className="flex justify-between text-red-700">
                  <span>Discount</span>
                  <span>-{formatCurrency(sale.discountTotal, sym)}</span>
                </div>
              )}
              {sale.taxTotal > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>VAT ({settings.defaultTaxRate}% {sale.taxInclusive ? 'incl.' : 'excl.'})</span>
                  <span>{formatCurrency(sale.taxTotal, sym)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold">
                <span>TOTAL</span>
                <span>{formatCurrency(sale.totalAmount, sym)}</span>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px] tabular-nums">
              {payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-slate-600">
                    {getPaymentMethodLabel(p.method)}
                    {p.reference ? ` (${p.reference})` : ''}
                  </span>
                  <span>{formatCurrency(p.amount, sym)}</span>
                </div>
              ))}
              <div className="flex justify-between font-semibold">
                <span>Amount Paid</span>
                <span>{formatCurrency(sale.amountPaid, sym)}</span>
              </div>
              {sale.changeGiven > 0 && (
                <div className="flex justify-between">
                  <span>Change Given</span>
                  <span>{formatCurrency(sale.changeGiven, sym)}</span>
                </div>
              )}
              {sale.balanceDue > 0 && (
                <div className="flex justify-between font-semibold text-red-700">
                  <span>Balance Due</span>
                  <span>{formatCurrency(sale.balanceDue, sym)}</span>
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-center">
              <BarcodeSvg value={sale.receiptNumber.replace(/[^A-Z0-9]/g, '')} height={34} showText={false} />
            </div>

            <p className="mt-3 text-center font-sans text-[11px] leading-relaxed text-slate-600">
              {settings.receiptFooter}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ReturnReceiptModal: React.FC<{
  open: boolean;
  onClose: () => void;
  salesReturn: SalesReturn | null;
  items: SalesReturnItem[];
  settings: ShopSettings;
}> = ({ open, onClose, salesReturn, items, settings }) => {
  if (!open || !salesReturn) return null;
  const sym = settings.currencySymbol;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-2xl">
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Return Receipt · {salesReturn.returnNumber}</h3>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
            <button onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto p-6">
          <div className="print-area thermal-80 mx-auto max-w-[340px] rounded-lg border border-slate-200 bg-white p-5 font-mono text-xs text-slate-900">
            <div className="text-center">
              <p className="font-sans text-base font-bold">{settings.shopName}</p>
              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-red-700">
                Sales Return / Refund Slip
              </p>
              <p className="mt-1 text-[11px] text-slate-600">{settings.address}</p>
            </div>
            <div className="my-3 border-t border-dashed border-slate-300" />
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Return No:</span>
                <span className="font-semibold">{salesReturn.returnNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Orig. Receipt:</span>
                <span>{salesReturn.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date:</span>
                <span>{formatDateTime(salesReturn.createdAt, settings.dateFormat, settings.timeZone)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Approved By:</span>
                <span>{salesReturn.approvedByName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Reason:</span>
                <span className="capitalize">{salesReturn.reason.replace(/_/g, ' ')}</span>
              </div>
            </div>
            <div className="my-3 border-t border-dashed border-slate-300" />
            <div className="space-y-1.5 text-[11px]">
              {items.map((it) => (
                <div key={it.id} className="flex justify-between gap-2">
                  <div>
                    <div className="font-sans font-medium">{it.productName}</div>
                    <div className="text-[10px] text-slate-500">
                      {it.quantity} × {it.unitName} · {it.disposition}
                    </div>
                  </div>
                  <span className="tabular-nums font-medium">{formatCurrency(it.refundAmount, sym)}</span>
                </div>
              ))}
            </div>
            <div className="my-3 border-t border-dashed border-slate-300" />
            <div className="flex justify-between text-sm font-bold tabular-nums">
              <span>TOTAL REFUND</span>
              <span>{formatCurrency(salesReturn.totalRefund, sym)}</span>
            </div>
            <div className="mt-1 flex justify-between text-[11px]">
              <span className="text-slate-500">Refund Method:</span>
              <span>{getPaymentMethodLabel(salesReturn.refundMethod)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
