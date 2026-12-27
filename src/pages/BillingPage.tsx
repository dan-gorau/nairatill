import React, { useEffect, useState } from 'react';
import { LifeBuoy, Printer } from 'lucide-react';
import { InvoicePrintModal, StatusText, formatPlanLimit } from '../components/superAdminShared.tsx';
import { Button, Field, Modal, inputCls } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  createSupportTicket,
  syncLocalShopTenantAndCheckExpiry,
  verifyAndProcessSubscriptionPayment,
} from '../db/adminRepository.ts';
import { getAll } from '../db/indexedDb.ts';
import { formatCurrency, formatDate } from '../lib/money.ts';
import type {
  BillingInterval,
  BusinessSubscription,
  SubscriptionInvoice,
  SubscriptionPlan,
  SupportTicket,
} from '../types/superAdmin.ts';

export const BillingPage: React.FC = () => {
  const { user, snapshot, notify, refresh } = useStore();
  const settings = snapshot?.settings;
  const [subscription, setSubscription] = useState<BusinessSubscription | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionInvoice | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    subject: '',
    category: 'billing' as SupportTicket['category'],
    priority: 'medium' as SupportTicket['priority'],
    message: '',
  });
  const [busy, setBusy] = useState(false);

  const sym = settings?.currencySymbol ?? '₦';

  const loadBilling = async () => {
    if (!user) return;
    const sub = await syncLocalShopTenantAndCheckExpiry();
    const [allPlans, allInvoices, allTickets] = await Promise.all([
      getAll<SubscriptionPlan>('subscription_plans'),
      getAll<SubscriptionInvoice>('subscription_invoices'),
      getAll<SupportTicket>('support_tickets'),
    ]);
    setSubscription(sub);
    setPlans(allPlans.filter((p) => p.active).sort((a, b) => a.displayOrder - b.displayOrder));
    // Strictly tenant-scoped to THIS business only
    setInvoices(allInvoices.filter((i) => i.shopId === user.shopId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setTickets(allTickets.filter((t) => t.shopId === user.shopId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  };

  useEffect(() => {
    void loadBilling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.shopId]);

  if (!user) return null;

  const activeProducts = snapshot?.products.filter((p) => p.status === 'active').length ?? 0;
  const employeesCount = snapshot?.users.length ?? 0;
  const daysLeft = subscription
    ? Math.ceil((new Date(subscription.expiresAt).getTime() - Date.now()) / 86400000)
    : 0;

  const getPrice = (p: SubscriptionPlan) =>
    interval === 'annual' ? p.annualPrice : interval === 'quarterly' ? p.quarterlyPrice : p.monthlyPrice;

  const handleCheckoutConfirm = async () => {
    if (!checkoutPlan) return;
    setBusy(true);
    try {
      const ref = `TEST-${Date.now().toString().slice(-6)}`;
      const res = await verifyAndProcessSubscriptionPayment({
        reference: ref,
        idempotencyKey: `shop_upgrade_${user.shopId}_${Date.now()}`,
        shopId: user.shopId,
        planId: checkoutPlan.id,
        billingInterval: interval,
        provider: 'paystack',
        paymentMethod: 'test_checkout',
        simulatedOutcome: 'successful',
        actorId: user.id,
        actorName: user.fullName,
      });
      setCheckoutPlan(null);
      await loadBilling();
      await refresh();
      notify('success', `Plan updated to ${checkoutPlan.name}`, `Invoice ${res.invoice?.invoiceNumber ?? ''} generated.`);
    } catch (err) {
      notify('error', 'Upgrade failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createSupportTicket({
        shopId: user.shopId,
        businessName: settings?.shopName ?? 'Shop',
        requesterName: user.fullName,
        requesterEmail: user.email,
        ...ticketForm,
      });
      setTicketOpen(false);
      setTicketForm({ subject: '', category: 'billing', priority: 'medium', message: '' });
      await loadBilling();
      notify('success', 'Support ticket submitted', 'The platform support team can view it in the Control Center.');
    } catch (err) {
      notify('error', 'Submission failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Billing & Subscription</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage your store plan, review usage limits, download invoices, and reach platform support.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setTicketOpen(true)}>
          <LifeBuoy className="h-4 w-4" />
          Contact Platform Support
        </Button>
      </div>

      {/* Current Subscription Summary */}
      {subscription && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Current Plan</p>
              <div className="mt-1 flex items-center gap-3">
                <h2 className="text-xl font-bold text-slate-900">{subscription.planName}</h2>
                <StatusText status={subscription.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Billing interval: <span className="capitalize">{subscription.billingInterval}</span> · Expires{' '}
                <span className="font-mono font-medium text-slate-700">{formatDate(subscription.expiresAt)}</span>
                {daysLeft > 0 ? ` (${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining)` : ' (Expired)'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Plan Amount</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatCurrency(subscription.amount, sym, false)}
                <span className="text-xs font-normal text-slate-500">/{subscription.billingInterval}</span>
              </p>
            </div>
          </div>

          {/* Usage Progress */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-600">Active Products</span>
                <span className="font-mono text-slate-900">
                  {activeProducts} / {formatPlanLimit(subscription.termsSnapshot.maxProducts)}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-emerald-600"
                  style={{
                    width:
                      subscription.termsSnapshot.maxProducts < 0
                        ? '12%'
                        : `${Math.min(100, (activeProducts / Math.max(1, subscription.termsSnapshot.maxProducts)) * 100)}%`,
                  }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-600">Staff Accounts</span>
                <span className="font-mono text-slate-900">
                  {employeesCount} / {formatPlanLimit(subscription.termsSnapshot.maxEmployees)}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-slate-900"
                  style={{
                    width:
                      subscription.termsSnapshot.maxEmployees < 0
                        ? '12%'
                        : `${Math.min(100, (employeesCount / Math.max(1, subscription.termsSnapshot.maxEmployees)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Available Plans */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Available Plans</h2>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs">
            {(['monthly', 'quarterly', 'annual'] as BillingInterval[]).map((opt) => (
              <button
                key={opt}
                onClick={() => setInterval(opt)}
                className={`rounded-md px-3 py-1.5 font-medium capitalize transition ${
                  interval === opt ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => {
            const isCurrent = subscription?.planId === p.id && subscription?.status === 'active';
            return (
              <div
                key={p.id}
                className={`flex flex-col rounded-xl border bg-white p-5 ${
                  p.featured ? 'border-emerald-600 ring-1 ring-emerald-600/20' : 'border-slate-200'
                }`}
              >
                <h3 className="text-base font-bold text-slate-900">{p.name}</h3>
                <p className="mt-1 min-h-[32px] text-xs text-slate-500">{p.description}</p>
                <p className="mt-4 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {formatCurrency(getPrice(p), sym, false)}
                  <span className="text-xs font-normal text-slate-500">/{interval}</span>
                </p>
                <ul className="mt-4 flex-1 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <li>Products: <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxProducts)}</strong></li>
                  <li>Employees: <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxEmployees)}</strong></li>
                  <li>Branches: <strong className="font-mono text-slate-900">{formatPlanLimit(p.maxBranches)}</strong></li>
                  <li>Reports: {p.features.financialReports ? 'Full P&L & Analytics' : 'Basic Sales Reports'}</li>
                </ul>
                <Button
                  className="mt-4 w-full"
                  size="sm"
                  variant={isCurrent ? 'secondary' : 'emerald'}
                  disabled={isCurrent}
                  onClick={() => setCheckoutPlan(p)}
                >
                  {isCurrent ? 'Current Active Plan' : subscription?.planId === p.id ? 'Renew Plan' : `Select ${p.name}`}
                </Button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invoices (Tenant-Scoped) */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Your Subscription Invoices</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Invoice #</th>
                <th className="px-4 py-2.5 font-semibold">Plan</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                <th className="px-4 py-2.5 font-semibold">Issued</th>
                <th className="px-4 py-2.5 text-right font-semibold">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 text-slate-700">{inv.planName}</td>
                  <td className="px-4 py-3">
                    <StatusText status={inv.status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(inv.totalAmount, sym)}</td>
                  <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{formatDate(inv.issueDate)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedInvoice(inv)}>
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </Button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No subscription invoices yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Support Tickets */}
      {tickets.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Your Support Requests</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {tickets.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-4 px-5 py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500">{t.ticketNumber}</span> · {t.subject}
                  </p>
                  <p className="mt-0.5 text-slate-500">{t.replies[t.replies.length - 1]?.message}</p>
                </div>
                <StatusText status={t.status} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Checkout Confirmation Modal */}
      <Modal
        open={Boolean(checkoutPlan)}
        onClose={() => setCheckoutPlan(null)}
        title={`Confirm ${checkoutPlan?.name ?? ''} Plan`}
        subtitle={`${interval} billing cycle`}
      >
        {checkoutPlan && (
          <div className="space-y-4 text-xs text-slate-600">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <strong>Test / Local Verification Mode:</strong> Live Paystack & Flutterwave card charging requires a
              hosted backend with secret API keys. Confirming below runs the idempotent payment verifier locally so you
              can test plan upgrades, entitlements, and invoice generation.
            </div>
            <div className="flex justify-between border-y border-slate-200 py-3 text-sm font-bold text-slate-900">
              <span>Amount Due</span>
              <span className="font-mono tabular-nums">{formatCurrency(getPrice(checkoutPlan), sym)}</span>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCheckoutPlan(null)}>
                Cancel
              </Button>
              <Button variant="emerald" disabled={busy} onClick={handleCheckoutConfirm}>
                {busy ? 'Processing...' : 'Complete Test Verification'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Support Ticket Modal */}
      <Modal open={ticketOpen} onClose={() => setTicketOpen(false)} title="Contact Platform Support">
        <form onSubmit={handleCreateTicket} className="space-y-3.5">
          <Field label="Subject" required>
            <input className={inputCls} required value={ticketForm.subject} onChange={(e) => setTicketForm((f) => ({ ...f, subject: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <select className={inputCls} value={ticketForm.category} onChange={(e) => setTicketForm((f) => ({ ...f, category: e.target.value as SupportTicket['category'] }))}>
                <option value="billing">Billing</option>
                <option value="technical">Technical</option>
                <option value="account">Account</option>
                <option value="feature_request">Feature Request</option>
              </select>
            </Field>
            <Field label="Priority">
              <select className={inputCls} value={ticketForm.priority} onChange={(e) => setTicketForm((f) => ({ ...f, priority: e.target.value as SupportTicket['priority'] }))}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </Field>
          </div>
          <Field label="Message" required>
            <textarea className={inputCls} rows={4} required value={ticketForm.message} onChange={(e) => setTicketForm((f) => ({ ...f, message: e.target.value }))} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTicketOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Sending...' : 'Submit Ticket'}
            </Button>
          </div>
        </form>
      </Modal>

      <InvoicePrintModal invoice={selectedInvoice} onClose={() => setSelectedInvoice(null)} currencySymbol={sym} />
    </div>
  );
};
