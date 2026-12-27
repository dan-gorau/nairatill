import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Tags,
  Truck,
  User,
  UserCheck,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { usePWAInstall } from '../hooks/usePWA.ts';
import { getRoleLabel } from '../lib/money.ts';
import { PAGE_PERMISSIONS } from '../lib/permissions.ts';
import type { PageId, UserRole } from '../types/pos.ts';
import { Modal } from './ui.tsx';
import { getAll } from '../db/indexedDb.ts';
import type { BusinessSubscription, PlatformAnnouncement } from '../types/superAdmin.ts';

interface NavGroup {
  label: string;
  items: Array<{ id: PageId; label: string; icon: React.FC<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'pos', label: 'POS Checkout', icon: ShoppingCart },
      { id: 'shifts', label: 'Cash Register', icon: Clock },
    ],
  },
  {
    label: 'Sales & Customers',
    items: [
      { id: 'sales', label: 'Sales History', icon: Receipt },
      { id: 'returns', label: 'Returns & Refunds', icon: RotateCcw },
      { id: 'customers', label: 'Customers', icon: Users },
    ],
  },
  {
    label: 'Catalog & Stock',
    items: [
      { id: 'products', label: 'Products', icon: Package },
      { id: 'categories', label: 'Categories', icon: Tags },
      { id: 'inventory', label: 'Inventory', icon: Boxes },
      { id: 'stock_movements', label: 'Stock Ledger', icon: History },
    ],
  },
  {
    label: 'Purchasing',
    items: [
      { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
      { id: 'suppliers', label: 'Suppliers', icon: Truck },
    ],
  },
  {
    label: 'Finance & Admin',
    items: [
      { id: 'expenses', label: 'Expenses', icon: Wallet },
      { id: 'finance', label: 'Financial Overview', icon: BarChart3 },
      { id: 'reports', label: 'Reports', icon: FileText },
      { id: 'employees', label: 'Employees', icon: UserCheck },
      { id: 'billing', label: 'Billing & Plan', icon: CreditCard },
      { id: 'audit_logs', label: 'Audit Logs', icon: Shield },
      { id: 'settings', label: 'Shop Settings', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  pos: 'Point of Sale',
  sales: 'Sales History',
  sale_detail: 'Sale Details',
  products: 'Products',
  product_new: 'Add Product',
  product_edit: 'Edit Product',
  categories: 'Categories & Brands',
  inventory: 'Inventory Overview',
  stock_adjustment: 'Stock Adjustment',
  stock_movements: 'Stock Movement Ledger',
  purchases: 'Purchases & Restocking',
  purchase_new: 'New Purchase Order',
  suppliers: 'Suppliers',
  supplier_detail: 'Supplier Profile',
  customers: 'Customers',
  customer_detail: 'Customer Profile',
  expenses: 'Expenses',
  expense_new: 'Record Expense',
  returns: 'Returns & Refunds',
  finance: 'Financial Overview',
  reports: 'Reports & Analytics',
  employees: 'Employees & Roles',
  notifications: 'Notifications',
  shifts: 'Cash Register & Shifts',
  settings: 'Shop Settings',
  billing: 'Billing & Plan',
  profile: 'User Profile',
  audit_logs: 'Audit Logs',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    snapshot,
    route,
    navigate,
    can,
    logout,
    isOnline,
    pendingSyncCount,
    syncOfflineNow,
    switchDemoRole,
  } = useStore();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [liveAnnouncements, setLiveAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [dismissedAnn, setDismissedAnn] = useState<string[]>([]);
  const [shopSub, setShopSub] = useState<BusinessSubscription | null>(null);

  React.useEffect(() => {
    if (!user?.shopId) return;
    let active = true;
    (async () => {
      try {
        const [anns, subs] = await Promise.all([
          getAll<PlatformAnnouncement>('platform_announcements'),
          getAll<BusinessSubscription>('business_subscriptions'),
        ]);
        if (!active) return;
        const mySub = subs.find((s) => s.shopId === user.shopId) ?? null;
        setShopSub(mySub);
        setLiveAnnouncements(
          anns.filter(
            (a) =>
              a.status === 'published' &&
              (a.targetScope === 'all' || (a.targetScope === 'plan' && mySub && a.targetPlanId === mySub.planId)),
          ),
        );
      } catch {
        // Non-blocking banner fetch
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.shopId, route.page]);

  const unreadCount = useMemo(
    () => snapshot?.notifications.filter((n) => !n.isRead).length ?? 0,
    [snapshot],
  );

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !snapshot) return [];
    const results: Array<{ label: string; sub: string; page: PageId; id?: string }> = [];
    snapshot.products
      .filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((p) => results.push({ label: p.name, sub: `Product · ${p.sku} · Stock ${p.stockQuantity}`, page: 'products' }));
    snapshot.sales
      .filter((s) => s.receiptNumber.toLowerCase().includes(q) || s.customerName?.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((s) => results.push({ label: s.receiptNumber, sub: `Sale · ${s.customerName || 'Walk-in'}`, page: 'sale_detail', id: s.id }));
    snapshot.customers
      .filter((c) => c.fullName.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 3)
      .forEach((c) => results.push({ label: c.fullName, sub: `Customer · ${c.phone}`, page: 'customer_detail', id: c.id }));
    return results;
  }, [globalSearch, snapshot]);

  const isActive = (id: PageId) => {
    if (route.page === id) return true;
    if (id === 'products' && (route.page === 'product_new' || route.page === 'product_edit')) return true;
    if (id === 'sales' && route.page === 'sale_detail') return true;
    if (id === 'purchases' && route.page === 'purchase_new') return true;
    if (id === 'customers' && route.page === 'customer_detail') return true;
    if (id === 'suppliers' && route.page === 'supplier_detail') return true;
    if (id === 'expenses' && route.page === 'expense_new') return true;
    if (id === 'inventory' && route.page === 'stock_adjustment') return true;
    return false;
  };

  const renderNavContent = (onItemClick?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className={`flex h-16 shrink-0 items-center border-b border-slate-800 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        <button
          onClick={() => { navigate(user?.role === 'cashier' ? 'pos' : 'dashboard'); onItemClick?.(); }}
          className="flex min-w-0 items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 font-mono text-sm font-bold text-white">
            ₦
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">{snapshot?.settings.shopName ?? 'NairaTill'}</div>
            </div>
          )}
        </button>
        {!collapsed && (
          <button
            onClick={() => setCollapsed(true)}
            className="hidden rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:block"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            const req = PAGE_PERMISSIONS[item.id];
            return !req || can(req);
          });
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              {!collapsed && (
                <div className="mb-1.5 px-2.5 text-[11px] font-medium text-slate-400">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.id);
                  return (
                    <button
                      key={item.id}
                      onClick={() => { navigate(item.id); onItemClick?.(); }}
                      title={collapsed ? item.label : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
                        active
                          ? 'bg-emerald-600/20 font-medium text-emerald-300'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      } ${collapsed ? 'justify-center' : ''}`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                      {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Expand button when collapsed */}
      {collapsed && (
        <div className="hidden border-t border-slate-800 p-2 lg:block">
          <button
            onClick={() => setCollapsed(false)}
            className="flex w-full items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Demo mode role switcher */}
      {!collapsed && snapshot?.shop.isDemoData && (
        <div className="border-t border-slate-800 p-3">
          <div className="rounded-lg bg-slate-800/70 p-2.5">
            <p className="text-[11px] font-medium text-amber-300">Sample Data Mode</p>
            <p className="mt-0.5 text-[11px] text-slate-400">Preview role access:</p>
            <div className="mt-2 grid grid-cols-3 gap-1">
              {(['owner', 'manager', 'cashier'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  onClick={() => switchDemoRole(r)}
                  className={`rounded px-1.5 py-1 text-[11px] font-medium capitalize transition ${
                    user?.role === r ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Dark Sidebar */}
      <aside
        className={`no-print hidden shrink-0 bg-slate-900 transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex h-full w-[264px] flex-col bg-slate-900">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-3.5 right-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {renderNavContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">{snapshot?.settings.shopName}</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="truncate font-semibold text-slate-900">{PAGE_TITLES[route.page]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Search products, receipts..."
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none lg:w-64"
              />
              {searchFocused && searchResults.length > 0 && (
                <div className="absolute right-0 left-0 top-full mt-1.5 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {searchResults.map((res, idx) => (
                    <button
                      key={idx}
                      onMouseDown={() => {
                        navigate(res.page, res.id);
                        setGlobalSearch('');
                      }}
                      className="flex w-full flex-col px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <span className="text-xs font-medium text-slate-900">{res.label}</span>
                      <span className="text-[11px] text-slate-500">{res.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Real Offline / Pending Sync Action */}
            {(!isOnline || pendingSyncCount > 0) && (
              <button
                onClick={syncOfflineNow}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  !isOnline
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
              >
                {!isOnline ? <WifiOff className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>
                  {!isOnline ? 'Offline Mode' : `Sync ${pendingSyncCount} sale(s)`}
                </span>
              </button>
            )}

            {/* PWA Install Button */}
            {!isInstalled && isInstallable && (
              <button
                onClick={install}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                onClick={() => setShowIOSGuide(true)}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            {/* Notifications */}
            <button
              onClick={() => navigate('notifications')}
              className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              aria-label="Notifications"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-100"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                  {user?.fullName?.split(' ').map((n) => n[0]).slice(0, 2).join('') || 'U'}
                </div>
                <div className="hidden text-left sm:block">
                  <div className="max-w-[120px] truncate text-xs font-semibold text-slate-900">{user?.fullName}</div>
                  <div className="text-[11px] text-slate-500">{getRoleLabel(user?.role ?? 'cashier')}</div>
                </div>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 z-20 mt-1.5 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    <div className="border-b border-slate-100 px-3 py-2 text-xs">
                      <p className="font-semibold text-slate-900">{user?.fullName}</p>
                      <p className="truncate text-slate-500">{user?.email}</p>
                    </div>
                    <button
                      onClick={() => { navigate('profile'); setUserMenuOpen(false); }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      <User className="h-3.5 w-3.5" />
                      My Profile &amp; Password
                    </button>
                    {can('settings.manage') && (
                      <button
                        onClick={() => { navigate('settings'); setUserMenuOpen(false); }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Shop Settings
                      </button>
                    )}
                    <button
                      onClick={() => { setUserMenuOpen(false); logout(); }}
                      className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {!isOnline && (
            <div className="no-print mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                You are working offline. Sales and receipts continue normally and will reconcile automatically once connected.
              </span>
            </div>
          )}
          {shopSub && (shopSub.status === 'past_due' || shopSub.status === 'expired' || shopSub.status === 'suspended') && route.page !== 'billing' && (
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
              <span>
                <strong>Subscription {shopSub.status.replace(/_/g, ' ')}:</strong>{' '}
                Your store data is safe. Renew your plan to restore uninterrupted access and limits.
              </span>
              {can('settings.manage') && (
                <button
                  onClick={() => navigate('billing')}
                  className="font-semibold underline hover:text-red-900"
                >
                  Open Billing
                </button>
              )}
            </div>
          )}
          {liveAnnouncements
            .filter((a) => !dismissedAnn.includes(a.id))
            .slice(0, 1)
            .map((ann) => (
              <div
                key={ann.id}
                className="no-print mb-4 flex items-start justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900"
              >
                <div>
                  <strong className="font-semibold">{ann.title}:</strong> {ann.message}
                </div>
                <button
                  onClick={() => setDismissedAnn((prev) => [...prev, ann.id])}
                  className="shrink-0 text-blue-600 hover:text-blue-900"
                  aria-label="Dismiss announcement"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          {children}
        </main>
      </div>

      <Modal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="Install NairaTill on iPad / iPhone" maxWidth="max-w-sm">
        <div className="space-y-2 text-sm text-slate-600">
          <p>1. Tap the <strong>Share</strong> icon in Safari.</p>
          <p>2. Scroll down and select <strong>Add to Home Screen</strong>.</p>
          <p>3. Launch NairaTill directly from your home screen for offline POS use.</p>
        </div>
      </Modal>
    </div>
  );
};
