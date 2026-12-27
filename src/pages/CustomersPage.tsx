import React, { useState } from 'react';
import { ArrowLeft, Download, Plus, Search } from 'lucide-react';
import { Button, EmptyState, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { recordCustomerPayment, saveCustomer } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { formatCurrency, formatDate, getPaymentMethodLabel } from '../lib/money.ts';
import { customerSchema } from '../lib/validation.ts';
import type { Customer, PaymentMethod } from '../types/pos.ts';

export const CustomersPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    phone: '+234 ',
    email: '',
    address: '',
    customerType: 'retail' as Customer['customerType'],
    creditLimit: '50000',
  });

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;
  const filtered = snapshot.customers.filter(
    (c) =>
      c.fullName.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search) ||
      c.email.toLowerCase().includes(search.toLowerCase()),
  );

  const openModal = (cust?: Customer) => {
    setEditing(cust ?? null);
    setForm({
      fullName: cust?.fullName ?? '',
      phone: cust?.phone ?? '+234 ',
      email: cust?.email ?? '',
      address: cust?.address ?? '',
      customerType: cust?.customerType ?? 'retail',
      creditLimit: String(cust?.creditLimit ?? 50000),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) {
      notify('error', 'Validation Error', parsed.error.issues[0]?.message);
      return;
    }
    try {
      await saveCustomer(user, { id: editing?.id, ...parsed.data });
      await refresh(user);
      setModalOpen(false);
      notify('success', editing ? 'Customer Updated' : 'Customer Registered');
    } catch (err) {
      notify('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save customer.');
    }
  };

  const handleExport = () => {
    downloadCsv(
      'nairatill-customers',
      ['Name', 'Phone', 'Email', 'Type', 'CreditLimit', 'TotalPurchases', 'OutstandingBalance'],
      filtered.map((c) => [c.fullName, c.phone, c.email, c.customerType, c.creditLimit, c.totalPurchases, c.outstandingBalance]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">Customer accounts, purchase history, and credit balances</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          {can('customers.manage') && (
            <Button variant="emerald" size="sm" onClick={() => openModal()}>
              <Plus className="h-3.5 w-3.5" /> Register Customer
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, phone, or email..." className={`${inputCls} pl-9`} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Credit Limit</th>
                <th className="px-4 py-3 text-right font-medium">Total Purchases</th>
                <th className="px-4 py-3 text-right font-medium">Balance Due</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <button onClick={() => navigate('customer_detail', c.id)} className="font-semibold text-blue-700 hover:underline">
                      {c.fullName}
                    </button>
                    <div className="text-[11px] text-slate-500">{c.address || c.email || '—'}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700">{c.phone}</td>
                  <td className="px-4 py-3 capitalize text-slate-700">{c.customerType}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">{formatCurrency(c.creditLimit, sym)}</td>
                  <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">{formatCurrency(c.totalPurchases, sym)}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums ${c.outstandingBalance > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}`}>
                    {c.outstandingBalance > 0 ? formatCurrency(c.outstandingBalance, sym) : 'Clear'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openModal(c)} className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Customer' : 'Register Customer'}>
        <form onSubmit={handleSave} className="space-y-3">
          <Field label="Full Name" required>
            <input className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone Number" required>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </Field>
            <Field label="Customer Type">
              <select className={inputCls} value={form.customerType} onChange={(e) => setForm({ ...form, customerType: e.target.value as Customer['customerType'] })}>
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
                <option value="vip">VIP</option>
              </select>
            </Field>
          </div>
          <Field label="Email (optional)">
            <input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Address (optional)">
            <input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label={`Credit Limit (${sym})`}>
            <input type="number" min="0" className={`${inputCls} font-mono`} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald">Save Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const CustomerDetailPage: React.FC<{ customerId?: string }> = ({ customerId }) => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [ref, setRef] = useState('');
  const [saleId, setSaleId] = useState('');

  if (!snapshot || !user) return null;
  const cust = snapshot.customers.find((c) => c.id === customerId);
  if (!cust) return <EmptyState title="Customer not found" description="Return to customer list." action={<Button onClick={() => navigate('customers')}>Back</Button>} />;

  const sym = snapshot.settings.currencySymbol;
  const custSales = snapshot.sales.filter((s) => s.customerId === cust.id);
  const unpaidSales = custSales.filter((s) => s.balanceDue > 0);
  const payments = snapshot.customerPayments.filter((p) => p.customerId === cust.id);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await recordCustomerPayment(user, {
        customerId: cust.id,
        saleId: saleId || undefined,
        amount: Number(amount),
        method,
        reference: ref || undefined,
      });
      await refresh(user);
      setPayOpen(false);
      notify('success', 'Repayment Recorded', `Updated debt balance for ${cust.fullName}.`);
    } catch (err) {
      notify('error', 'Payment Failed', err instanceof Error ? err.message : 'Could not record payment.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button onClick={() => navigate('customers')} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
          </button>
          <h1 className="text-2xl font-bold text-slate-900">{cust.fullName}</h1>
          <p className="text-xs text-slate-500 capitalize">{cust.customerType} · {cust.phone} · {cust.address || 'No address'}</p>
        </div>
        {cust.outstandingBalance > 0 && can('customers.payment') && (
          <Button
            variant="emerald"
            size="sm"
            onClick={() => {
              setSaleId(unpaidSales[0]?.id ?? '');
              setAmount(String(cust.outstandingBalance));
              setPayOpen(true);
            }}
          >
            Record Payment
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Purchases</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums">{formatCurrency(cust.totalPurchases, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Outstanding Debt</p>
          <p className={`mt-1 font-mono text-xl font-bold tabular-nums ${cust.outstandingBalance > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {formatCurrency(cust.outstandingBalance, sym)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Credit Limit</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums">{formatCurrency(cust.creditLimit, sym)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Purchase History</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {custSales.map((s) => (
              <div key={s.id} className="flex cursor-pointer justify-between py-2.5 hover:bg-slate-50" onClick={() => navigate('sale_detail', s.id)}>
                <div>
                  <p className="font-mono font-semibold text-blue-700">{s.receiptNumber}</p>
                  <p className="text-[11px] text-slate-500">{formatDate(s.createdAt, snapshot.settings.dateFormat)} · {s.paymentStatus}</p>
                </div>
                <div className="text-right font-mono">
                  <p className="font-semibold">{formatCurrency(s.totalAmount, sym)}</p>
                  {s.balanceDue > 0 && <p className="text-[11px] text-red-700">Owes {formatCurrency(s.balanceDue, sym)}</p>}
                </div>
              </div>
            ))}
            {custSales.length === 0 && <p className="py-6 text-center text-slate-500">No sales yet.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Payment History</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between py-2.5">
                <div>
                  <p className="font-medium text-slate-900">{getPaymentMethodLabel(p.method)}{p.receiptNumber ? ` · ${p.receiptNumber}` : ''}</p>
                  <p className="text-[11px] text-slate-500">{formatDate(p.createdAt, snapshot.settings.dateFormat)} · {p.recordedByName}</p>
                </div>
                <span className="font-mono font-semibold text-emerald-700">{formatCurrency(p.amount, sym)}</span>
              </div>
            ))}
            {payments.length === 0 && <p className="py-6 text-center text-slate-500">No debt repayments recorded yet.</p>}
          </div>
        </div>
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Record Payment · ${cust.fullName}`} maxWidth="max-w-sm">
        <form onSubmit={handlePay} className="space-y-3">
          {unpaidSales.length > 0 && (
            <Field label="Apply to Receipt (optional)">
              <select className={inputCls} value={saleId} onChange={(e) => setSaleId(e.target.value)}>
                <option value="">General Account Balance</option>
                {unpaidSales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.receiptNumber} — Due {formatCurrency(s.balanceDue, sym)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Amount" required>
            <input type="number" min="1" max={cust.outstandingBalance} step="any" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
          <Field label="Method" required>
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="pos_terminal">POS Terminal</option>
            </select>
          </Field>
          <Field label="Reference (optional)">
            <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald">Save Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
