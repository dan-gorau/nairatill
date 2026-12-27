import React from 'react';
import { Printer } from 'lucide-react';
import { formatCurrency, formatDate } from '../lib/money.ts';
import type { SubscriptionInvoice, SubscriptionStatus } from '../types/superAdmin.ts';
import { Button, Modal } from './ui.tsx';

export const StatusText: React.FC<{ status: string }> = ({ status }) => {
  const s = status.toLowerCase();
  let cls = 'text-slate-600';
  if (['active', 'paid', 'successful', 'resolved', 'published'].includes(s)) {
    cls = 'text-emerald-700';
  } else if (['suspended', 'failed', 'expired', 'refunded', 'cancelled', 'urgent', 'high'].includes(s)) {
    cls = 'text-red-700';
  } else if (['trial', 'past_due', 'pending', 'pending_payment', 'in_progress', 'scheduled', 'medium'].includes(s)) {
    cls = 'text-amber-700';
  } else if (['free', 'open', 'draft', 'closed', 'low'].includes(s)) {
    cls = 'text-blue-700';
  }
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs font-semibold whitespace-nowrap ${cls}`}>{label}</span>;
};

export function formatSubStatusLabel(status: SubscriptionStatus): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatPlanLimit(value: number): string {
  return value < 0 ? 'Unlimited' : value.toLocaleString('en-NG');
}

export const InvoicePrintModal: React.FC<{
  invoice: SubscriptionInvoice | null;
  onClose: () => void;
  platformName?: string;
  platformEmail?: string;
  currencySymbol?: string;
}> = ({ invoice, onClose, platformName = 'NairaTill SaaS Platform', platformEmail = 'billing@nairatill.ng', currencySymbol = '₦' }) => {
  if (!invoice) return null;

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`Invoice ${invoice.invoiceNumber}`}
      subtitle={`Issued ${formatDate(invoice.issueDate)}`}
      maxWidth="max-w-2xl"
    >
      <div className="print-area space-y-6 text-sm text-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-lg font-bold text-slate-900">{platformName}</p>
            <p className="text-xs text-slate-500">{platformEmail}</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-base font-bold text-slate-900">{invoice.invoiceNumber}</p>
            <div className="mt-1">
              <StatusText status={invoice.status} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Billed To</p>
            <p className="mt-1 font-semibold text-slate-900">{invoice.businessName}</p>
            <p className="text-xs text-slate-600">{invoice.ownerName}</p>
            <p className="text-xs text-slate-500">{invoice.billingAddress}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Billing Details</p>
            <p className="mt-1 text-xs text-slate-600">
              Issue Date: <span className="font-mono">{formatDate(invoice.issueDate)}</span>
            </p>
            <p className="text-xs text-slate-600">
              Due Date: <span className="font-mono">{formatDate(invoice.dueDate)}</span>
            </p>
            {invoice.paymentReference && (
              <p className="text-xs text-slate-600">
                Reference: <span className="font-mono">{invoice.paymentReference}</span>
              </p>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Description</th>
                <th className="px-4 py-2.5 font-semibold">Period</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {invoice.planName} Plan ({invoice.billingInterval})
                </td>
                <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                  {formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                  {formatCurrency(invoice.amount, currencySymbol)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="ml-auto w-full max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatCurrency(invoice.amount, currencySymbol)}</span>
          </div>
          {invoice.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span className="font-mono tabular-nums">-{formatCurrency(invoice.discountAmount, currencySymbol)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-600">
            <span>Tax (VAT)</span>
            <span className="font-mono tabular-nums">{formatCurrency(invoice.taxAmount, currencySymbol)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatCurrency(invoice.totalAmount, currencySymbol)}</span>
          </div>
        </div>

        <div className="no-print flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </div>
      </div>
    </Modal>
  );
};
