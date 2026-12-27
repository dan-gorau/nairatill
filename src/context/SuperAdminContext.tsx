import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ToastContainer, type ToastMessage } from '../components/ui.tsx';
import {
  authenticatePlatformAdmin,
  bootstrapPlatformOwner,
  endAdminSession,
  getAdminBootstrapState,
  loadSuperAdminDemo,
  loadSuperAdminSnapshot,
  type SuperAdminSnapshot,
} from '../db/adminRepository.ts';
import { hasAdminPermission } from '../lib/adminPermissions.ts';
import { generateId } from '../lib/crypto.ts';
import type {
  AdminPageId,
  AdminPermission,
  PlatformAdminSession,
  PublicPlatformAdmin,
} from '../types/superAdmin.ts';

const SESSION_KEY = 'nairatill_superadmin_session';

export interface AdminRoute {
  page: AdminPageId;
  entityId?: string;
}

interface StoredAdminSession {
  admin: PublicPlatformAdmin;
  session: PlatformAdminSession;
}

interface SuperAdminContextValue {
  loading: boolean;
  hasAdmins: boolean;
  admin: PublicPlatformAdmin | null;
  session: PlatformAdminSession | null;
  snapshot: SuperAdminSnapshot | null;
  route: AdminRoute;
  navigate: (page: AdminPageId, entityId?: string) => void;
  refresh: () => Promise<void>;
  can: (perm: AdminPermission) => boolean;
  login: (
    identifier: string,
    password: string,
    totpCode?: string,
  ) => Promise<{ requires2FA?: boolean; adminName?: string }>;
  setupOwner: (input: {
    fullName: string;
    username: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<void>;
  loadDemo: () => Promise<void>;
  logout: () => Promise<void>;
  notify: (type: ToastMessage['type'], title: string, message?: string) => void;
  exitToPos: () => void;
}

const SuperAdminContext = createContext<SuperAdminContextValue | null>(null);

function readStoredSession(): StoredAdminSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAdminSession;
    if (!parsed?.admin?.id || !parsed?.session?.expiresAt) return null;
    if (new Date(parsed.session.expiresAt).getTime() <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const SuperAdminProvider: React.FC<{
  onExitToPos: () => void;
  children: React.ReactNode;
}> = ({ onExitToPos, children }) => {
  const [loading, setLoading] = useState(true);
  const [hasAdmins, setHasAdmins] = useState(false);
  const [admin, setAdmin] = useState<PublicPlatformAdmin | null>(null);
  const [session, setSession] = useState<PlatformAdminSession | null>(null);
  const [snapshot, setSnapshot] = useState<SuperAdminSnapshot | null>(null);
  const [route, setRoute] = useState<AdminRoute>({ page: 'overview' });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], title: string, message?: string) => {
    setToasts((prev) => [...prev.slice(-3), { id: generateId('toast'), type, title, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((page: AdminPageId, entityId?: string) => {
    setRoute({ page, entityId });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const refresh = useCallback(async () => {
    const state = await getAdminBootstrapState();
    setHasAdmins(state.hasAdmins);
    const snap = await loadSuperAdminSnapshot();
    setSnapshot(snap);
    setAdmin((prev) => {
      if (!prev) return null;
      const latest = snap.admins.find((a) => a.id === prev.id);
      if (!latest || !latest.active) {
        sessionStorage.removeItem(SESSION_KEY);
        setSession(null);
        return null;
      }
      return latest;
    });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const state = await getAdminBootstrapState();
        if (!active) return;
        setHasAdmins(state.hasAdmins);

        const stored = readStoredSession();
        if (stored && state.hasAdmins) {
          const snap = await loadSuperAdminSnapshot();
          if (!active) return;
          const latest = snap.admins.find((a) => a.id === stored.admin.id);
          if (latest && latest.active) {
            setAdmin(latest);
            setSession(stored.session);
            setSnapshot(snap);
          } else {
            sessionStorage.removeItem(SESSION_KEY);
          }
        }
      } catch (err) {
        if (active) {
          notify('error', 'Failed to initialize console', err instanceof Error ? err.message : undefined);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [notify]);

  // Periodically check session expiry
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      if (new Date(session.expiresAt).getTime() <= Date.now()) {
        sessionStorage.removeItem(SESSION_KEY);
        setAdmin(null);
        setSession(null);
        notify('warning', 'Session expired', 'Please sign in again to continue managing the platform.');
      }
    }, 30_000);
    return () => clearInterval(interval);
  }, [session, notify]);

  const login = useCallback(
    async (identifier: string, password: string, totpCode?: string) => {
      const res = await authenticatePlatformAdmin(identifier, password, totpCode);
      if (res.requires2FA) {
        return { requires2FA: true, adminName: res.admin.fullName };
      }
      const stored: StoredAdminSession = { admin: res.admin, session: res.session };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored));
      setAdmin(res.admin);
      setSession(res.session);
      setHasAdmins(true);
      const snap = await loadSuperAdminSnapshot();
      setSnapshot(snap);
      setRoute({ page: 'overview' });
      notify('success', `Welcome back, ${res.admin.fullName}`);
      return {};
    },
    [notify],
  );

  const setupOwner = useCallback(
    async (input: {
      fullName: string;
      username: string;
      email: string;
      phone: string;
      password: string;
    }) => {
      const res = await bootstrapPlatformOwner(input);
      const stored: StoredAdminSession = { admin: res.admin, session: res.session };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored));
      setAdmin(res.admin);
      setSession(res.session);
      setHasAdmins(true);
      const snap = await loadSuperAdminSnapshot();
      setSnapshot(snap);
      setRoute({ page: 'overview' });
      notify('success', 'Platform Owner account created');
    },
    [notify],
  );

  const loadDemo = useCallback(async () => {
    const res = await loadSuperAdminDemo();
    const stored: StoredAdminSession = { admin: res.admin, session: res.session };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored));
    setAdmin(res.admin);
    setSession(res.session);
    setHasAdmins(true);
    const snap = await loadSuperAdminSnapshot();
    setSnapshot(snap);
    setRoute({ page: 'overview' });
    notify('info', 'Demo Platform Control Center loaded', 'Signed in as Platform Owner with sample SaaS tenants.');
  }, [notify]);

  const logout = useCallback(async () => {
    if (admin) {
      try {
        await endAdminSession(admin, session?.id);
      } catch {
        // Proceed with local logout even if logging fails
      }
    }
    sessionStorage.removeItem(SESSION_KEY);
    setAdmin(null);
    setSession(null);
    setRoute({ page: 'overview' });
    notify('info', 'Signed out of Super Admin console');
  }, [admin, session, notify]);

  const can = useCallback((perm: AdminPermission) => hasAdminPermission(admin, perm), [admin]);

  return (
    <SuperAdminContext.Provider
      value={{
        loading,
        hasAdmins,
        admin,
        session,
        snapshot,
        route,
        navigate,
        refresh,
        can,
        login,
        setupOwner,
        loadDemo,
        logout,
        notify,
        exitToPos: onExitToPos,
      }}
    >
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </SuperAdminContext.Provider>
  );
};

export function useSuperAdmin(): SuperAdminContextValue {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) throw new Error('useSuperAdmin must be used inside SuperAdminProvider');
  return ctx;
}
