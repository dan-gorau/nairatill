import React, { useState } from 'react';
import { ArrowLeft, Download, Plus, Search } from 'lucide-react';
import { Button, EmptyState, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { recordSupplierPayment, saveSupplier } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { formatCurrency, formatDate, getPaymentMethodLabel } from '../lib/money.ts';
import { supplierSchema } from '../lib/validation.ts';
import type { PaymentMethod, Supplier } from '../types/pos.ts';

export const SuppliersPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState({ name: '', contactPerson: '', phone: '+234 ', email: '', address: '', businessInfo: '' });

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;
  const filtered = snapshot.suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.contactPerson.toLowerCase().includes(search.toLowerCase()) ||
      s.phone.includes(search),
  );

  const openModal = (sup?: Supplier) => {
    setEditing(sup ?? null);
    setForm({
      name: sup?.name ?? '',
      contactPerson: sup?.contactPerson ?? '',
      phone: sup?.phone ?? '+234 ',
      email: sup?.email ?? '',
      address: sup?.address ?? '',
      businessInfo: sup?.businessInfo ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = supplierSchema.safeParse(form);
    if (!parsed.success) {
      notify('error', 'Validation Error', parsed.error.issues[0]?.message);
      return;
    }
    try {
      await saveSupplier(user, { id: editing?.id, ...parsed.data });
      await refresh(user);
      setModalOpen(false);
      notify('success', editing ? 'Supplier Updated' : 'Supplier Added');
    } catch (err) {
      notify('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save supplier.');
    }
  };

  const handleExport = () => {
    downloadCsv(
      'nairatill-suppliers',
      ['Name', 'Contact', 'Phone', 'Email', 'Address', 'TotalPurchased', 'OutstandingBalance'],
      filtered.map((s) => [s.name, s.contactPerson, s.phone, s.email, s.address, s.totalPurchased, s.outstandingBalance]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Suppliers</h1>
          <p className="text-sm text-slate-500">Vendor directory, purchase history, and outstanding balances</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          {can('suppliers.manage') && (
            <Button variant="emerald" size="sm" onClick={() => openModal()}>
              <Plus className="h-3.5 w-3.5" /> Add Supplier
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search suppliers..." className={`${inputCls} pl-9`} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 text-right font-medium">Total Purchased</th>
                <th className="px-4 py-3 text-right font-medium">Balance Due</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <button onClick={() => navigate('supplier_detail', s.id)} className="font-semibold text-blue-700 hover:underline">
                      {s.name}
                    </button>
                    <div className="text-[11px] text-slate-500">{s.businessInfo}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <div>{s.contactPerson || '—'}</div>
                    <div className="font-mono text-[11px] text-slate-500">{s.phone}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(s.totalPurchased, sym)}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums ${s.outstandingBalance > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}`}>
                    {s.outstandingBalance > 0 ? formatCurrency(s.outstandingBalance, sym) : 'Settled'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openModal(s)} className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Supplier' : 'Add Supplier'}>
        <form onSubmit={handleSave} className="space-y-3">
          <Field label="Supplier Name" required>
            <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Person">
              <input className={inputCls} value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </Field>
            <Field label="Phone" required>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </Field>
          </div>
          <Field label="Email">
            <input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Address">
            <input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="Business Notes">
            <textarea className={inputCls} rows={2} value={form.businessInfo} onChange={(e) => setForm({ ...form, businessInfo: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="emerald">Save Supplier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const SupplierDetailPage: React.FC<{ supplierId?: string }> = ({ supplierId }) => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [ref, setRef] = useState('');

  if (!snapshot || !user) return null;
  const sup = snapshot.suppliers.find((s) => s.id === supplierId);
  if (!sup) return <EmptyState title="Supplier not found" description="Go back to the suppliers directory." action={<Button onClick={() => navigate('suppliers')}>Back</Button>} />;

  const sym = snapshot.settings.currencySymbol;
  const orders = snapshot.purchases.filter((p) => p.supplierId === sup.id);
  const payments = snapshot.supplierPayments.filter((p) => p.supplierId === sup.id);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await recordSupplierPayment(user, { supplierId: sup.id, amount: Number(amount), method, reference: ref || undefined });
      await refresh(user);
      setPayOpen(false);
      notify('success', 'Payment Recorded', `Paid ${sup.name}.`);
    } catch (err) {
      notify('error', 'Payment Failed', err instanceof Error ? err.message : 'Unable to record payment.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button onClick={() => navigate('suppliers')} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Suppliers
          </button>
          <h1 className="text-2xl font-bold text-slate-900">{sup.name}</h1>
          <p className="text-xs text-slate-500">{sup.contactPerson} · {sup.phone} · {sup.address}</p>
        </div>
        {sup.outstandingBalance > 0 && can('suppliers.manage') && (
          <Button variant="emerald" size="sm" onClick={() => { setAmount(String(sup.outstandingBalance)); setPayOpen(true); }}>
            Record Payment
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Purchased</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums">{formatCurrency(sup.totalPurchased, sym)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Outstanding Balance</p>
          <p className={`mt-1 font-mono text-xl font-bold tabular-nums ${sup.outstandingBalance > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {formatCurrency(sup.outstandingBalance, sym)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Purchase Orders</p>
          <p className="mt-1 font-mono text-xl font-bold">{orders.length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Purchase History</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {orders.map((po) => (
              <div key={po.id} className="flex justify-between py-2.5">
                <div>
                  <p className="font-mono font-semibold text-slate-900">{po.purchaseNumber}</p>
                  <p className="text-[11px] text-slate-500 capitalize">{po.status.replace('_', ' ')} · {formatDate(po.createdAt, snapshot.settings.dateFormat)}</p>
                </div>
                <div className="text-right font-mono">
                  <p className="font-semibold">{formatCurrency(po.totalAmount, sym)}</p>
                  {po.balanceDue > 0 && <p className="text-[11px] text-red-700">Due {formatCurrency(po.balanceDue, sym)}</p>}
                </div>
              </div>
            ))}
            {orders.length === 0 && <p className="py-6 text-center text-slate-500">No purchase orders yet.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Payment History</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between py-2.5">
                <div>
                  <p className="font-medium text-slate-900">{getPaymentMethodLabel(p.method)}{p.purchaseNumber ? ` · ${p.purchaseNumber}` : ''}</p>
                  <p className="text-[11px] text-slate-500">{formatDate(p.createdAt, snapshot.settings.dateFormat)} · {p.recordedByName}</p>
                </div>
                <span className="font-mono font-semibold text-emerald-700">{formatCurrency(p.amount, sym)}</span>
              </div>
            ))}
            {payments.length === 0 && <p className="py-6 text-center text-slate-500">No payments recorded yet.</p>}
          </div>
        </div>
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Record Payment to ${sup.name}`} maxWidth="max-w-sm">
        <form onSubmit={handlePay} className="space-y-3">
          <Field label="Amount" required>
            <input type="number" min="1" max={sup.outstandingBalance} step="any" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
          <Field label="Method" required>
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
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
