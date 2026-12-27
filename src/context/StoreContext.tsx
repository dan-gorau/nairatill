import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ToastContainer, type ToastMessage } from '../components/ui.tsx';
import {
  authenticateUser,
  demoSwitchRole,
  getBootstrapState,
  initializeNewShop,
  loadDemoShop,
  loadStoreSnapshot,
  syncPendingOfflineSales,
  type StoreSnapshot,
} from '../db/repository.ts';
import { useOnlineStatus } from '../hooks/usePWA.ts';
import { hasPermission } from '../lib/permissions.ts';
import type { AppRouteState, PageId, Permission, PublicUser, UserRole } from '../types/pos.ts';

interface StoreContextValue {
  loading: boolean;
  initialized: boolean;
  user: PublicUser | null;
  snapshot: StoreSnapshot | null;
  route: AppRouteState;
  isOnline: boolean;
  pendingSyncCount: number;
  navigate: (page: PageId, entityId?: string) => void;
  refresh: (activeUser?: PublicUser | null) => Promise<void>;
  notify: (type: ToastMessage['type'], title: string, message?: string) => void;
  can: (permission: Permission) => boolean;
  login: (identifier: string, password: string) => Promise<void>;
  setupOwner: (params: {
    shopName: string;
    ownerName: string;
    ownerUsername: string;
    ownerEmail: string;
    ownerPhone: string;
    ownerPassword: string;
  }) => Promise<void>;
  startDemo: () => Promise<void>;
  switchDemoRole: (role: UserRole) => Promise<void>;
  logout: () => void;
  syncOfflineNow: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const SESSION_KEY = 'nairatill_active_user_id';

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [snapshot, setSnapshot] = useState<StoreSnapshot | null>(null);
  const [route, setRoute] = useState<AppRouteState>({ page: 'dashboard' });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const isOnline = useOnlineStatus();

  const notify = useCallback((type: ToastMessage['type'], title: string, message?: string) => {
    setToasts((prev) => [
      ...prev.slice(-3),
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, title, message },
    ]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refresh = useCallback(async (activeUser?: PublicUser | null) => {
    const boot = await getBootstrapState();
    setInitialized(boot.initialized);
    const effectiveUser = activeUser === undefined ? user : activeUser;
    if (boot.initialized) {
      const snap = await loadStoreSnapshot(effectiveUser);
      setSnapshot(snap);
      if (effectiveUser && snap) {
        const updatedSelf = snap.users.find((u) => u.id === effectiveUser.id);
        if (updatedSelf && updatedSelf.active) {
          setUser(updatedSelf);
        }
      }
    } else {
      setSnapshot(null);
    }
  }, [user]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const boot = await getBootstrapState();
        if (!mounted) return;
        setInitialized(boot.initialized);
        if (boot.initialized) {
          const savedUserId = sessionStorage.getItem(SESSION_KEY);
          const snap = await loadStoreSnapshot(null);
          const restored = savedUserId ? snap?.users.find((u) => u.id === savedUserId && u.active) ?? null : null;
          if (restored) {
            setUser(restored);
            const scoped = await loadStoreSnapshot(restored);
            if (mounted) setSnapshot(scoped);
            if (restored.role === 'cashier') setRoute({ page: 'pos' });
          } else {
            if (mounted) setSnapshot(snap);
          }
        }
      } catch (err) {
        console.error('Initialization failed:', err);
        notify('error', 'Database Error', 'Could not open local browser database.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify]);

  const navigate = useCallback((page: PageId, entityId?: string) => {
    setRoute({ page, entityId });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const can = useCallback((permission: Permission) => hasPermission(user, permission), [user]);

  const login = useCallback(async (identifier: string, password: string) => {
    const authUser = await authenticateUser(identifier, password);
    sessionStorage.setItem(SESSION_KEY, authUser.id);
    setUser(authUser);
    await refresh(authUser);
    setRoute({ page: authUser.role === 'cashier' ? 'pos' : 'dashboard' });
    notify('success', `Welcome back, ${authUser.fullName}`);
  }, [refresh, notify]);

  const setupOwner = useCallback(async (params: {
    shopName: string;
    ownerName: string;
    ownerUsername: string;
    ownerEmail: string;
    ownerPhone: string;
    ownerPassword: string;
  }) => {
    const owner = await initializeNewShop(params);
    sessionStorage.setItem(SESSION_KEY, owner.id);
    setUser(owner);
    await refresh(owner);
    setRoute({ page: 'dashboard' });
    notify('success', 'Shop Created', `${params.shopName} is ready for daily sales.`);
  }, [refresh, notify]);

  const startDemo = useCallback(async () => {
    const owner = await loadDemoShop();
    sessionStorage.setItem(SESSION_KEY, owner.id);
    setUser(owner);
    await refresh(owner);
    setRoute({ page: 'dashboard' });
    notify('info', 'Sample Store Loaded', 'Harmony Retail Mart demo records are ready.');
  }, [refresh, notify]);

  const switchDemoRole = useCallback(async (role: UserRole) => {
    const target = await demoSwitchRole(role);
    sessionStorage.setItem(SESSION_KEY, target.id);
    setUser(target);
    await refresh(target);
    setRoute({ page: role === 'cashier' ? 'pos' : 'dashboard' });
    notify('info', `Switched to ${target.fullName}`, `Viewing as ${role}.`);
  }, [refresh, notify]);

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
    setRoute({ page: 'dashboard' });
    notify('info', 'Signed Out', 'Your session has been closed securely.');
  }, [notify]);

  const pendingSyncCount =
    snapshot?.offlineQueue.filter((q) => q.status === 'pending').length ?? 0;

  const syncOfflineNow = useCallback(async () => {
    if (!user) return;
    if (!isOnline) {
      notify('warning', 'Still Offline', 'Reconnect to the internet before syncing.');
      return;
    }
    const result = await syncPendingOfflineSales(user);
    await refresh(user);
    if (result.synced > 0) {
      notify('success', 'Sync Complete', `Reconciled ${result.synced} offline transaction(s).`);
    } else if (result.conflicts > 0) {
      notify('warning', 'Sync Attention Needed', `${result.conflicts} transaction(s) flagged.`);
    }
  }, [user, isOnline, refresh, notify]);

  // Automatically reconcile offline transactions when connectivity returns
  useEffect(() => {
    if (isOnline && user && pendingSyncCount > 0) {
      syncOfflineNow();
    }
  }, [isOnline, user, pendingSyncCount, syncOfflineNow]);

  return (
    <StoreContext.Provider
      value={{
        loading,
        initialized,
        user,
        snapshot,
        route,
        isOnline,
        pendingSyncCount,
        navigate,
        refresh,
        notify,
        can,
        login,
        setupOwner,
        startDemo,
        switchDemoRole,
        logout,
        syncOfflineNow,
      }}
    >
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </StoreContext.Provider>
  );
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
