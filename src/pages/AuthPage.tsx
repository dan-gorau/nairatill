import React, { useState } from 'react';
import { ArrowLeft, Download, KeyRound, ShieldCheck, Store } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { resetUserPasswordWithRecovery } from '../db/repository.ts';
import { usePWAInstall } from '../hooks/usePWA.ts';
import { setupOwnerSchema } from '../lib/validation.ts';
import { Button, Field, inputCls } from '../components/ui.tsx';

export const AuthPage: React.FC = () => {
  const { initialized, login, setupOwner, startDemo, notify } = useStore();
  const { isInstallable, install } = usePWAInstall();
  const [mode, setMode] = useState<'login' | 'setup' | 'forgot'>(initialized ? 'login' : 'setup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Setup state
  const [shopName, setShopName] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('owner');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+234 ');
  const [newPassword, setNewPassword] = useState('');

  // Recovery state
  const [recoverId, setRecoverId] = useState('');
  const [recoverPassword, setRecoverPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(identifier, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = setupOwnerSchema.safeParse({
      shopName,
      fullName,
      username,
      email,
      phone,
      password: newPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check your form details.');
      return;
    }
    setBusy(true);
    try {
      await setupOwner({
        shopName: parsed.data.shopName,
        ownerName: parsed.data.fullName,
        ownerUsername: parsed.data.username,
        ownerEmail: parsed.data.email,
        ownerPhone: parsed.data.phone,
        ownerPassword: parsed.data.password,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shop.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setBusy(true);
    try {
      await startDemo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample store.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await resetUserPasswordWithRecovery(recoverId, recoverPassword);
      notify('success', 'Password Updated', 'You can now sign in with your new password.');
      setMode('login');
      setIdentifier(recoverId);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-slate-50 lg:grid-cols-12">
      {/* Left Brand / Retail Context Panel */}
      <div className="relative hidden flex-col justify-between bg-slate-900 p-12 text-white lg:col-span-5 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 font-mono text-lg font-bold text-white">
            ₦
          </div>
          <span className="text-xl font-bold tracking-tight">NairaTill</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-balance">
            Fast retail checkout, real-time stock ledger, and clear profit reporting.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Designed for Nigerian retail shops and supermarkets. Works online or offline with
            installable desktop and tablet support, printable thermal receipts, and strict role-based permissions.
          </p>
          <div className="space-y-3 border-t border-slate-800 pt-6 text-xs text-slate-300">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>PBKDF2 hashed passwords &amp; atomic stock transactions</span>
            </div>
            <div className="flex items-center gap-3">
              <Store className="h-4 w-4 text-blue-400" />
              <span>Carton-to-piece unit conversion &amp; barcode scanning</span>
            </div>
            <div className="flex items-center gap-3">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <span>Owner, Manager, and Cashier access controls</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          NairaTill Retail Operations · Offline-First IndexedDB Engine · NGN (₦) / Africa/Lagos
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 font-mono text-base font-bold text-emerald-400">
                ₦
              </div>
              <span className="text-lg font-bold tracking-tight text-slate-900">NairaTill</span>
            </div>
            {isInstallable && (
              <Button variant="secondary" size="sm" onClick={install}>
                <Download className="h-3.5 w-3.5" />
                Install App
              </Button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-xs">
            {mode === 'setup' && (
              <>
                <h2 className="text-xl font-bold text-slate-900">Set up your retail shop</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Create your Shop Owner account to start fresh, or explore with realistic sample data first.
                </p>

                <form onSubmit={handleSetup} className="mt-5 space-y-4">
                  <Field label="Shop / Business Name" required>
                    <input
                      className={inputCls}
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g., Sunrise Supermart"
                      required
                    />
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Owner Full Name" required>
                      <input
                        className={inputCls}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Tunde Balogun"
                        required
                      />
                    </Field>
                    <Field label="Username" required>
                      <input
                        className={inputCls}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Email Address" required>
                      <input
                        className={inputCls}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@shop.ng"
                        required
                      />
                    </Field>
                    <Field label="Phone Number" required>
                      <input
                        className={inputCls}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <Field label="Owner Password" hint="Minimum 6 characters · stored securely hashed" required>
                    <input
                      className={inputCls}
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong password"
                      required
                    />
                  </Field>

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <Button type="submit" variant="emerald" className="w-full" disabled={busy}>
                    {busy ? 'Creating shop...' : 'Create Shop & Continue'}
                  </Button>
                </form>

                <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                  <div className="h-px flex-1 bg-slate-200" />
                  <span>or</span>
                  <div className="h-px flex-1 bg-slate-200" />
                </div>

                <Button type="button" variant="secondary" className="w-full" onClick={handleDemo} disabled={busy}>
                  Explore with Sample Shop Data (Harmony Retail Mart)
                </Button>
              </>
            )}

            {mode === 'login' && (
              <>
                <h2 className="text-xl font-bold text-slate-900">Sign in to NairaTill</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Enter your email or username and password to access your shop workspace.
                </p>

                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <Field label="Email or Username" required>
                    <input
                      className={inputCls}
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="owner@harmonymart.ng or owner"
                      autoFocus
                      required
                    />
                  </Field>
                  <Field label="Password" required>
                    <input
                      className={inputCls}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                    />
                  </Field>

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                    {busy ? 'Signing in...' : 'Sign In'}
                  </Button>
                </form>

                <div className="mt-4 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => { setError(''); setMode('forgot'); }}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                  {!initialized && (
                    <button
                      type="button"
                      onClick={() => { setError(''); setMode('setup'); }}
                      className="font-medium text-slate-600 hover:underline"
                    >
                      New shop setup
                    </button>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-200 pt-4">
                  <p className="text-[11px] font-medium text-slate-500">
                    Quick Demo Store Access
                  </p>
                  <Button type="button" variant="secondary" size="sm" className="mt-2 w-full" onClick={handleDemo} disabled={busy}>
                    Load Sample Store (owner / password123)
                  </Button>
                </div>
              </>
            )}

            {mode === 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={() => { setError(''); setMode('login'); }}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-bold text-slate-900">Reset local password</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Update the password for an existing shop staff account stored on this device.
                </p>

                <form onSubmit={handleReset} className="mt-5 space-y-4">
                  <Field label="Email or Username" required>
                    <input
                      className={inputCls}
                      value={recoverId}
                      onChange={(e) => setRecoverId(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="New Password" hint="Minimum 6 characters" required>
                    <input
                      className={inputCls}
                      type="password"
                      value={recoverPassword}
                      onChange={(e) => setRecoverPassword(e.target.value)}
                      required
                    />
                  </Field>
                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {error}
                    </div>
                  )}
                  <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                    {busy ? 'Resetting...' : 'Reset Password'}
                  </Button>
                </form>
              </>
            )}
          </div>
          <p className="mt-5 text-center text-xs text-slate-400">
            Platform operator?{' '}
            <button
              type="button"
              onClick={() => {
                window.location.hash = 'super-admin';
              }}
              className="font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
            >
              Open Super Admin Console
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
