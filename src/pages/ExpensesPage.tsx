import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Plus, Search, Trash2 } from 'lucide-react';
import { Button, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { saveExpense, voidExpense } from '../db/repository.ts';
import { downloadCsv } from '../lib/csv.ts';
import { addMoney, formatCurrency, formatDate, getPaymentMethodLabel, toISODateLocal } from '../lib/money.ts';
import { expenseSchema } from '../lib/validation.ts';
import type { Expense, PaymentMethod } from '../types/pos.ts';

export const ExpensesPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [voidTarget, setVoidTarget] = useState<Expense | null>(null);
  const [voidReason, setVoidReason] = useState('');

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.expenses.filter((e) => {
      if (catFilter !== 'all' && e.categoryId !== catFilter) return false;
      if (!q) return true;
      return e.title.toLowerCase().includes(q) || e.categoryName.toLowerCase().includes(q) || e.description.toLowerCase().includes(q);
    });
  }, [snapshot.expenses, search, catFilter]);

  const activeTotal = addMoney(...filtered.filter((e) => e.approvalStatus !== 'voided').map((e) => e.amount));

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    try {
      await voidExpense(user, voidTarget.id, voidReason);
      await refresh(user);
      setVoidTarget(null);
      setVoidReason('');
      notify('info', 'Expense Voided', voidTarget.title);
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to void expense.');
    }
  };

  const handleExport = () => {
    downloadCsv(
      'nairatill-expenses',
      ['Date', 'Title', 'Category', 'Amount', 'Method', 'Status', 'Recurring', 'RecordedBy', 'Description'],
      filtered.map((e) => [e.expenseDate, e.title, e.categoryName, e.amount, e.paymentMethod, e.approvalStatus, e.isRecurring ? e.recurringInterval : 'No', e.recordedByName, e.description]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Expenses</h1>
          <p className="text-sm text-slate-500">
            Total approved in view: <strong className="font-mono text-red-700">{formatCurrency(activeTotal, sym)}</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          {can('expenses.create') && (
            <Button variant="primary" size="sm" onClick={() => navigate('expense_new')}>
              <Plus className="h-3.5 w-3.5" /> Record Expense
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search expense title or notes..." className={`${inputCls} pl-9`} />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Categories</option>
          {snapshot.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Expense</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 font-medium">Recorded By</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((e) => (
                <tr key={e.id} className={`hover:bg-slate-50 ${e.approvalStatus === 'voided' ? 'opacity-50 line-through' : ''}`}>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{formatDate(e.expenseDate, snapshot.settings.dateFormat)}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{e.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {e.description || '—'}
                      {e.isRecurring ? ` · Recurring (${e.recurringInterval})` : ''}
                      {e.voidReason ? ` · Voided: ${e.voidReason}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{e.categoryName}</td>
                  <td className="px-4 py-3 text-slate-600">{getPaymentMethodLabel(e.paymentMethod)}</td>
                  <td className="px-4 py-3 text-slate-600">{e.recordedByName}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-red-700 tabular-nums">{formatCurrency(e.amount, sym)}</td>
                  <td className="px-4 py-3 text-right">
                    {e.approvalStatus !== 'voided' && can('expenses.void') && (
                      <button
                        onClick={() => setVoidTarget(e)}
                        className="rounded p-1.5 text-red-500 hover:bg-red-50"
                        title="Void expense"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="Void Expense" maxWidth="max-w-sm">
        <form onSubmit={handleVoid} className="space-y-3">
          <p className="text-xs text-slate-600">Voiding preserves the audit trail. State the reason below:</p>
          <Field label="Reason" required>
            <textarea className={inputCls} rows={2} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} required />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVoidTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger">Confirm Void</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const ExpenseNewPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify } = useStore();
  const [form, setForm] = useState({
    title: '',
    categoryId: snapshot?.expenseCategories[0]?.id ?? '',
    amount: '',
    expenseDate: toISODateLocal(),
    paymentMethod: 'cash' as PaymentMethod,
    description: '',
    isRecurring: false,
    recurringInterval: 'monthly' as Expense['recurringInterval'],
    receiptImageUrl: '',
  });
  const [saving, setSaving] = useState(false);

  if (!snapshot || !user) return null;

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      notify('warning', 'File Too Large', 'Attach a receipt image smaller than 400KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, receiptImageUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = expenseSchema.safeParse({
      ...form,
      amount: Number(form.amount),
      paymentMethod: form.paymentMethod === 'credit' ? 'other' : form.paymentMethod,
    });
    if (!parsed.success) {
      notify('error', 'Validation Error', parsed.error.issues[0]?.message);
      return;
    }
    setSaving(true);
    try {
      await saveExpense(user, {
        ...parsed.data,
        receiptImageUrl: form.receiptImageUrl || undefined,
      });
      await refresh(user);
      notify('success', 'Expense Recorded', parsed.data.title);
      navigate('expenses');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <button onClick={() => navigate('expenses')} className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Expenses
        </button>
        <h1 className="text-2xl font-bold text-slate-900">Record Operating Expense</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <Field label="Expense Title" required>
          <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Generator Diesel, Packaging Bags" required />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category" required>
            <select className={inputCls} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
              {snapshot.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label={`Amount (${snapshot.settings.currencySymbol})`} required>
            <input type="number" min="1" step="any" className={`${inputCls} font-mono`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </Field>
          <Field label="Date" required>
            <input type="date" className={inputCls} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} required />
          </Field>
          <Field label="Payment Method" required>
            <select className={inputCls} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}>
              <option value="cash">Cash (deducts from open register)</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="pos_terminal">POS Terminal</option>
              <option value="other">Other</option>
            </select>
          </Field>
        </div>
        <Field label="Description">
          <textarea className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.isRecurring} onChange={(e) => setForm({ ...form, isRecurring: e.target.checked })} />
            Recurring expense
          </label>
          {form.isRecurring && (
            <select className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs" value={form.recurringInterval} onChange={(e) => setForm({ ...form, recurringInterval: e.target.value as Expense['recurringInterval'] })}>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          )}
        </div>
        <Field label="Receipt Attachment (optional)">
          <input type="file" accept="image/*" onChange={handleReceiptUpload} className="text-xs text-slate-600" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => navigate('expenses')}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving...' : 'Save Expense'}</Button>
        </div>
      </form>
    </div>
  );
};
