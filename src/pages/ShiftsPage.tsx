import React, { useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Clock, Lock, Printer } from 'lucide-react';
import { Button, Field, inputCls, Modal } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { closeCashShift, openCashShift, recordShiftCashMovement } from '../db/repository.ts';
import { formatCurrency, formatDateTime } from '../lib/money.ts';
import type { CashRegisterShift } from '../types/pos.ts';

export const ShiftsPage: React.FC = () => {
  const { user, snapshot, refresh, notify } = useStore();
  const [openingCash, setOpeningCash] = useState('50000');
  const [moveOpen, setMoveOpen] = useState<'deposit' | 'withdrawal' | null>(null);
  const [moveAmt, setMoveAmt] = useState('');
  const [moveDesc, setMoveDesc] = useState('');
  const [closeOpen, setCloseOpen] = useState(false);
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [reportShift, setReportShift] = useState<CashRegisterShift | null>(null);

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;
  const openShift = snapshot.shifts.find((s) => s.status === 'open');
  const openMovements = openShift
    ? snapshot.cashMovements.filter((m) => m.shiftId === openShift.id)
    : [];

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await openCashShift(user, Number(openingCash) || 0);
      await refresh(user);
      notify('success', 'Shift Opened', 'Cash register drawer is ready.');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to open shift.');
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift || !moveOpen) return;
    try {
      await recordShiftCashMovement(user, openShift.id, moveOpen, Number(moveAmt), moveDesc);
      await refresh(user);
      setMoveOpen(null);
      setMoveAmt('');
      setMoveDesc('');
      notify('success', moveOpen === 'deposit' ? 'Cash Deposited' : 'Cash Withdrawn');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to record movement.');
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift) return;
    try {
      const closed = await closeCashShift(user, openShift.id, Number(actualCash), closeNotes);
      await refresh(user);
      setCloseOpen(false);
      setReportShift(closed);
      notify('info', 'Shift Closed', `Discrepancy: ${formatCurrency(closed.discrepancy ?? 0, sym)}`);
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to close shift.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Cash Register &amp; Shift Management</h1>
          <p className="text-sm text-slate-500">Track opening float, cash sales, expenses, withdrawals, and closing reconciliation</p>
        </div>
      </div>

      {openShift ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Open Shift · {openShift.registerName}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Opened by {openShift.openedByName} on {formatDateTime(openShift.openedAt, snapshot.settings.dateFormat)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setMoveOpen('deposit')}>
                  <ArrowDownCircle className="h-3.5 w-3.5 text-emerald-600" /> Cash In
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setMoveOpen('withdrawal')}>
                  <ArrowUpCircle className="h-3.5 w-3.5 text-red-600" /> Cash Out
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => { setActualCash(String(openShift.expectedCash)); setCloseOpen(true); }}
                >
                  <Lock className="h-3.5 w-3.5" /> Close Shift
                </Button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              <div className="text-xs"><p className="text-slate-500">Opening Cash</p><p className="mt-1 font-mono font-bold tabular-nums">{formatCurrency(openShift.openingCash, sym)}</p></div>
              <div className="text-xs"><p className="text-slate-500">Cash Sales</p><p className="mt-1 font-mono font-bold text-emerald-700 tabular-nums">+{formatCurrency(openShift.cashSales, sym)}</p></div>
              <div className="text-xs"><p className="text-slate-500">Debt Repayments</p><p className="mt-1 font-mono font-bold text-emerald-700 tabular-nums">+{formatCurrency(openShift.customerCashPayments, sym)}</p></div>
              <div className="text-xs"><p className="text-slate-500">Cash Deposits</p><p className="mt-1 font-mono font-bold text-emerald-700 tabular-nums">+{formatCurrency(openShift.cashDeposits, sym)}</p></div>
              <div className="text-xs"><p className="text-slate-500">Cash Expenses</p><p className="mt-1 font-mono font-bold text-red-700 tabular-nums">−{formatCurrency(openShift.cashExpenses, sym)}</p></div>
              <div className="text-xs"><p className="text-slate-500">Refunds &amp; Out</p><p className="mt-1 font-mono font-bold text-red-700 tabular-nums">−{formatCurrency(openShift.cashRefunds + openShift.cashWithdrawals, sym)}</p></div>
              <div className="rounded-lg bg-slate-900 p-2.5 text-xs text-white"><p className="text-slate-300">Expected Cash</p><p className="mt-0.5 font-mono text-sm font-bold tabular-nums">{formatCurrency(openShift.expectedCash, sym)}</p></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Active Shift Cash Movements</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {openMovements.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-medium text-slate-900 capitalize">{m.type.replace('_', ' ')} · {m.description}</p>
                    <p className="text-[11px] text-slate-500">{formatDateTime(m.createdAt, snapshot.settings.dateFormat)} · {m.recordedByName}</p>
                  </div>
                  <span className={`font-mono font-semibold tabular-nums ${m.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {m.amount >= 0 ? '+' : ''}{formatCurrency(m.amount, sym)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleOpen} className="max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-slate-600" />
            Open New Register Shift
          </div>
          <p className="text-xs text-slate-500">Count starting float cash in the drawer before beginning sales.</p>
          <Field label={`Opening Cash Float (${sym})`} required>
            <input type="number" min="0" step="any" className={`${inputCls} font-mono`} value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} required />
          </Field>
          <Button type="submit" variant="emerald">Open Shift</Button>
        </form>
      )}

      {/* Closed Shifts History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Shift History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-medium">Opened</th>
                <th className="px-4 py-3 font-medium">Staff</th>
                <th className="px-4 py-3 text-right font-medium">Expected</th>
                <th className="px-4 py-3 text-right font-medium">Actual</th>
                <th className="px-4 py-3 text-right font-medium">Shortage / Surplus</th>
                <th className="px-4 py-3 text-right font-medium">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.shifts.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-[11px]">{formatDateTime(s.openedAt, snapshot.settings.dateFormat)}</td>
                  <td className="px-4 py-3">{s.openedByName} · <span className="capitalize text-slate-500">{s.status}</span></td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCurrency(s.expectedCash, sym)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{s.actualClosingCash !== undefined ? formatCurrency(s.actualClosingCash, sym) : '—'}</td>
                  <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${(s.discrepancy ?? 0) < 0 ? 'text-red-700' : (s.discrepancy ?? 0) > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {s.discrepancy !== undefined ? formatCurrency(s.discrepancy, sym) : 'Open'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setReportShift(s)} className="rounded p-1.5 text-slate-600 hover:bg-slate-200">
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(moveOpen)} onClose={() => setMoveOpen(null)} title={moveOpen === 'deposit' ? 'Cash Deposit into Drawer' : 'Cash Withdrawal from Drawer'} maxWidth="max-w-sm">
        <form onSubmit={handleMovement} className="space-y-3">
          <Field label="Amount" required>
            <input type="number" min="1" step="any" className={`${inputCls} font-mono`} value={moveAmt} onChange={(e) => setMoveAmt(e.target.value)} required />
          </Field>
          <Field label="Description" required>
            <input className={inputCls} value={moveDesc} onChange={(e) => setMoveDesc(e.target.value)} placeholder="e.g., Added change float / Bank drop" required />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMoveOpen(null)}>Cancel</Button>
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal open={closeOpen} onClose={() => setCloseOpen(false)} title="Close Cash Register Shift" maxWidth="max-w-sm">
        <form onSubmit={handleClose} className="space-y-3">
          <p className="text-xs text-slate-600">Expected cash in drawer: <strong className="font-mono">{formatCurrency(openShift?.expectedCash ?? 0, sym)}</strong></p>
          <Field label="Actual Counted Cash" required>
            <input type="number" min="0" step="any" className={`${inputCls} font-mono`} value={actualCash} onChange={(e) => setActualCash(e.target.value)} required />
          </Field>
          <Field label="Closing Notes">
            <textarea className={inputCls} rows={2} value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCloseOpen(false)}>Cancel</Button>
            <Button type="submit" variant="danger">Confirm &amp; Close Shift</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reportShift)} onClose={() => setReportShift(null)} title="Shift Reconciliation Report" maxWidth="max-w-md">
        {reportShift && (
          <div className="space-y-4">
            <div className="no-print flex justify-end">
              <Button size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print Report</Button>
            </div>
            <div className="print-area space-y-2 rounded-lg border border-slate-200 bg-white p-5 font-mono text-xs">
              <p className="text-center font-sans text-sm font-bold">{snapshot.settings.shopName}</p>
              <p className="text-center text-[11px] text-slate-500">Cash Register Shift Report</p>
              <div className="my-2 border-t border-dashed border-slate-300" />
              <div className="flex justify-between"><span>Opened:</span><span>{formatDateTime(reportShift.openedAt, snapshot.settings.dateFormat)}</span></div>
              <div className="flex justify-between"><span>Opened By:</span><span>{reportShift.openedByName}</span></div>
              {reportShift.closedAt && <div className="flex justify-between"><span>Closed:</span><span>{formatDateTime(reportShift.closedAt, snapshot.settings.dateFormat)}</span></div>}
              <div className="my-2 border-t border-dashed border-slate-300" />
              <div className="flex justify-between"><span>Opening Cash</span><span>{formatCurrency(reportShift.openingCash, sym)}</span></div>
              <div className="flex justify-between"><span>+ Cash Sales</span><span>{formatCurrency(reportShift.cashSales, sym)}</span></div>
              <div className="flex justify-between"><span>+ Debt Payments</span><span>{formatCurrency(reportShift.customerCashPayments, sym)}</span></div>
              <div className="flex justify-between"><span>+ Deposits</span><span>{formatCurrency(reportShift.cashDeposits, sym)}</span></div>
              <div className="flex justify-between"><span>− Cash Expenses</span><span>{formatCurrency(reportShift.cashExpenses, sym)}</span></div>
              <div className="flex justify-between"><span>− Cash Refunds</span><span>{formatCurrency(reportShift.cashRefunds, sym)}</span></div>
              <div className="flex justify-between"><span>− Withdrawals</span><span>{formatCurrency(reportShift.cashWithdrawals, sym)}</span></div>
              <div className="flex justify-between border-t border-slate-300 pt-2 font-bold"><span>Expected Cash</span><span>{formatCurrency(reportShift.expectedCash, sym)}</span></div>
              {reportShift.actualClosingCash !== undefined && (
                <>
                  <div className="flex justify-between"><span>Actual Counted</span><span>{formatCurrency(reportShift.actualClosingCash, sym)}</span></div>
                  <div className="flex justify-between font-bold"><span>Discrepancy</span><span>{formatCurrency(reportShift.discrepancy ?? 0, sym)}</span></div>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
