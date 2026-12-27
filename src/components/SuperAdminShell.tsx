import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  Clock,
  CreditCard,
  FileText,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useSuperAdmin } from '../context/SuperAdminContext.tsx';
import { ADMIN_PAGE_PERMISSIONS, getAdminRoleLabel } from '../lib/adminPermissions.ts';
import type { AdminPageId } from '../types/superAdmin.ts';

interface NavGroup {
  label: string;
  items: Array<{ id: AdminPageId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Control Plane',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'businesses', label: 'Businesses', icon: Building2 },
      { id: 'users', label: 'Users', icon: Users },
    ],
  },
  {
    label: 'Monetization',
    items: [
      { id: 'plans', label: 'Subscription Plans', icon: Layers },
      { id: 'subscriptions', label: 'Subscriptions', icon: Repeat },
      { id: 'trials', label: 'Trials', icon: Clock },
      { id: 'payments', label: 'Payments', icon: CreditCard },
      { id: 'invoices', label: 'Invoices', icon: FileText },
      { id: 'revenue', label: 'Revenue Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'announcements', label: 'Platform Notifications', icon: Bell },
      { id: 'support', label: 'Support Center', icon: LifeBuoy },
      { id: 'audit_logs', label: 'Audit Logs', icon: ScrollText },
      { id: 'admins', label: 'Administrator Management', icon: ShieldCheck },
      { id: 'settings', label: 'Platform Settings', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<AdminPageId, string> = {
  overview: 'Platform Overview',
  businesses: 'Businesses Directory',
  business_detail: 'Business Details',
  users: 'Global Users',
  plans: 'Subscription Plans',
  subscriptions: 'Subscriptions',
  payments: 'Payments & Billing',
  invoices: 'Invoices & Receipts',
  trials: 'Free Trial Management',
  revenue: 'Revenue Analytics',
  announcements: 'Platform Notifications',
  support: 'Support Center',
  audit_logs: 'Audit Logs',
  admins: 'Administrator Management',
  settings: 'Platform Settings',
};

export const SuperAdminShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { admin, session, snapshot, route, navigate, can, logout, exitToPos } = useSuperAdmin();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const openTickets = snapshot?.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length ?? 0;

  const renderNav = (onSelect?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 px-4">
        <button
          onClick={() => {
            navigate('overview');
            onSelect?.();
          }}
          className="flex items-center gap-2.5 overflow-hidden text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 font-mono text-base font-bold text-emerald-400 ring-1 ring-emerald-500/30">
            ₦
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">NairaTill Admin</p>
              <p className="truncate text-[11px] text-slate-400">SaaS Control Center</p>
            </div>
          )}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => can(ADMIN_PAGE_PERMISSIONS[item.id]));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    route.page === item.id ||
                    (item.id === 'businesses' && route.page === 'business_detail');
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        navigate(item.id);
                        onSelect?.();
                      }}
                      title={collapsed ? item.label : undefined}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {!collapsed && item.id === 'support' && openTickets > 0 && (
                        <span
                          className={`font-mono text-[10px] font-semibold tabular-nums ${
                            active ? 'text-white' : 'text-amber-400'
                          }`}
                        >
                          {openTickets}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom Controls */}
      <div className="shrink-0 space-y-1 border-t border-slate-800 p-3">
        <button
          onClick={exitToPos}
          title={collapsed ? 'Open Shop POS' : undefined}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <Store className="h-4 w-4 shrink-0 text-emerald-400" />
          {!collapsed && <span>Open Shop POS</span>}
        </button>
        <button
          onClick={logout}
          title={collapsed ? 'Logout' : undefined}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-red-500/15 hover:text-red-300"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  const pageTitle = PAGE_TITLES[route.page] ?? 'Control Center';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden shrink-0 bg-slate-900 transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-64 bg-slate-900">{renderNav(() => setMobileOpen(false))}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
              aria-label="Toggle sidebar"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span>Super Admin</span>
                <span>/</span>
                <span className="truncate font-medium text-slate-900">{pageTitle}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {session && (
              <span className="hidden text-xs text-slate-500 sm:inline">
                Session expires{' '}
                <span className="font-mono font-medium text-slate-700 tabular-nums">
                  {new Date(session.expiresAt).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </span>
            )}
            <div className="flex items-center gap-2.5 border-l border-slate-200 pl-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-emerald-400">
                {(admin?.fullName ?? 'SA')
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() ?? '')
                  .join('')}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold leading-tight text-slate-900">{admin?.fullName}</p>
                <p className="text-[11px] leading-tight text-slate-500">
                  {admin ? getAdminRoleLabel(admin.role) : ''}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
