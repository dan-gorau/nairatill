import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, Store } from 'lucide-react';
import { Button, Field, inputCls } from '../../components/ui.tsx';
import { useSuperAdmin } from '../../context/SuperAdminContext.tsx';
import { resetAdminPassword } from '../../db/adminRepository.ts';

type Mode = 'login' | 'setup' | 'forgot';

export const AdminAuthPage: React.FC = () => {
  const { hasAdmins, login, setupOwner, loadDemo, exitToPos, notify } = useSuperAdmin();
  const [mode, setMode] = useState<Mode>(hasAdmins ? 'login' : 'setup');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [pendingAdminName, setPendingAdminName] = useState('');

  // Owner setup state
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [setupPassword, setSetupPassword] = useState('');

  // Forgot password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetDone, setResetDone] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await login(identifier, password, requires2FA ? totpCode : undefined);
      if (res.requires2FA) {
        setRequires2FA(true);
        setPendingAdminName(res.adminName ?? 'Administrator');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await setupOwner({ fullName, username, email, phone, password: setupPassword });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Platform Owner.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await resetAdminPassword(resetIdentifier, resetNewPassword);
      setResetDone(true);
      notify('success', 'Administrator password updated', 'You can now sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLaunch = async () => {
    setError('');
    setSubmitting(true);
    try {
      await loadDemo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo control center.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 lg:flex-row">
      {/* Left Brand Panel */}
      <div className="relative flex flex-col justify-between bg-slate-900 px-8 py-10 text-white lg:w-[44%] lg:px-14 lg:py-14">
        <div>
          <button
            onClick={exitToPos}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Shop POS Login
          </button>

          <div className="mt-12 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 font-mono text-xl font-bold text-emerald-400 ring-1 ring-emerald-500/30">
              ₦
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight text-white">NairaTill Control Center</p>
              <p className="text-xs text-slate-400">SaaS Platform Administration</p>
            </div>
          </div>

          <h1 className="mt-10 text-3xl font-bold tracking-tight text-white lg:text-4xl">
            Manage every store, plan, and billing cycle in one console.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
            Restricted control plane for authorized platform owners, billing managers, and support teams.
            Shop owners and cashiers cannot access this workspace.
          </p>

          <div className="mt-10 space-y-4 border-t border-slate-800 pt-8 text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <p className="font-medium text-white">Role-Based Platform Access</p>
                <p className="text-xs text-slate-400">
                  Five distinct administrative roles with repository-level permission checks and audit trails.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <p className="font-medium text-white">Locked-In Plan Versioning</p>
                <p className="text-xs text-slate-400">
                  Updating prices creates immutable plan snapshots without altering active subscriber terms.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Store className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <p className="font-medium text-white">Zero-Destruction Expiry Policies</p>
                <p className="text-xs text-slate-400">
                  Expired subscriptions move to grace period or restricted access while keeping all shop records safe.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-10 text-xs text-slate-500">
          Security notice: Public administrator registration is disabled. New admins can only be provisioned by an authorized Platform Owner.
        </p>
      </div>

      {/* Right Auth Card */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-12 lg:px-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          {mode === 'login' && (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">
                  {requires2FA ? 'Two-Factor Verification' : 'Administrator Sign In'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {requires2FA
                    ? `Enter the 6-digit verification code for ${pendingAdminName}.`
                    : 'Sign in with your authorized platform administrator credentials.'}
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                {!requires2FA ? (
                  <>
                    <Field label="Email or Username" required>
                      <input
                        className={inputCls}
                        type="text"
                        autoComplete="username"
                        placeholder="superadmin or email@domain.com"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                      />
                    </Field>
                    <Field label="Password" required>
                      <input
                        className={inputCls}
                        type="password"
                        autoComplete="current-password"
                        placeholder="Enter administrator password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                    </Field>
                  </>
                ) : (
                  <Field
                    label="6-Digit Verification Code"
                    hint="Configured in Administrator Management (default demo code: 123456)."
                    required
                  >
                    <input
                      className={`${inputCls} font-mono tracking-widest`}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      autoFocus
                      required
                    />
                  </Field>
                )}

                <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                  <KeyRound className="h-4 w-4" />
                  {submitting ? 'Verifying...' : requires2FA ? 'Verify & Enter Console' : 'Sign In to Control Center'}
                </Button>
              </form>

              <div className="mt-4 flex items-center justify-between text-xs">
                {requires2FA ? (
                  <button
                    onClick={() => {
                      setRequires2FA(false);
                      setTotpCode('');
                      setError('');
                    }}
                    className="font-medium text-slate-600 hover:text-slate-900"
                  >
                    Use another account
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setResetDone(false);
                    }}
                    className="font-medium text-slate-600 hover:text-slate-900"
                  >
                    Forgot password?
                  </button>
                )}
                {!hasAdmins && (
                  <button
                    onClick={() => {
                      setMode('setup');
                      setError('');
                    }}
                    className="font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    Provision Platform Owner
                  </button>
                )}
              </div>
            </>
          )}

          {mode === 'setup' && (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Initial Platform Owner Setup</h2>
                <p className="mt-1 text-xs text-slate-500">
                  No platform administrator exists yet. Provision the primary Platform Owner account.
                  This form is permanently locked once created.
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSetup} className="space-y-3.5">
                <Field label="Full Name" required>
                  <input
                    className={inputCls}
                    placeholder="Chinedu Okonkwo"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Username" required>
                    <input
                      className={inputCls}
                      placeholder="owner"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Phone" required>
                    <input
                      className={inputCls}
                      placeholder="0803 000 0000"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </Field>
                </div>
                <Field label="Email Address" required>
                  <input
                    className={inputCls}
                    type="email"
                    placeholder="owner@nairatill.ng"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Password" hint="Minimum 8 characters." required>
                  <input
                    className={inputCls}
                    type="password"
                    placeholder="Create a strong password"
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    required
                  />
                </Field>

                <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                  {submitting ? 'Provisioning...' : 'Create Platform Owner'}
                </Button>
              </form>

              {hasAdmins && (
                <button
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="mt-4 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Back to Sign In
                </button>
              )}
            </>
          )}

          {mode === 'forgot' && (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Reset Administrator Password</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Local recovery workflow. In production, password resets must be verified via signed email tokens.
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              {resetDone ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                  Password has been reset and failed login lockouts cleared.
                </div>
              ) : (
                <form onSubmit={handleReset} className="space-y-4">
                  <Field label="Admin Email or Username" required>
                    <input
                      className={inputCls}
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="New Password" hint="Minimum 8 characters." required>
                    <input
                      className={inputCls}
                      type="password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      required
                    />
                  </Field>
                  <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                    {submitting ? 'Updating...' : 'Reset Password'}
                  </Button>
                </form>
              )}

              <button
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className="mt-4 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            </>
          )}

          {/* Demo Workspace Sandbox */}
          <div className="mt-7 border-t border-slate-200 pt-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold text-slate-800">Explore with Sample SaaS Data</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Loads 5 sample Nigerian retail businesses, billing history, support tickets, and demo admin accounts
                without altering your local shop POS records. Demo credentials:{' '}
                <span className="font-mono font-medium text-slate-700">superadmin</span> /{' '}
                <span className="font-mono font-medium text-slate-700">admin1234</span>.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3 w-full"
                onClick={handleDemoLaunch}
                disabled={submitting}
              >
                Launch Demo Super Admin Console
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
