import React, { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell.tsx';
import { SuperAdminShell } from './components/SuperAdminShell.tsx';
import { Button } from './components/ui.tsx';
import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { SuperAdminProvider, useSuperAdmin } from './context/SuperAdminContext.tsx';
import { ADMIN_PAGE_PERMISSIONS } from './lib/adminPermissions.ts';
import { PAGE_PERMISSIONS } from './lib/permissions.ts';
import { AuditLogsPage, EmployeesPage, NotificationsPage, ProfilePage, SettingsPage } from './pages/AdminPages.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { BillingPage } from './pages/BillingPage.tsx';
import { CustomerDetailPage, CustomersPage } from './pages/CustomersPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ExpenseNewPage, ExpensesPage } from './pages/ExpensesPage.tsx';
import { FinancePage } from './pages/FinancePage.tsx';
import { InventoryPage, StockAdjustmentPage, StockMovementsPage } from './pages/InventoryPage.tsx';
import { PosPage } from './pages/PosPage.tsx';
import { CategoriesPage, ProductFormPage, ProductsPage } from './pages/ProductsPage.tsx';
import { NewPurchasePage, PurchasesPage } from './pages/PurchasesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { ReturnsPage } from './pages/ReturnsPage.tsx';
import { SaleDetailPage, SalesPage } from './pages/SalesPage.tsx';
import { ShiftsPage } from './pages/ShiftsPage.tsx';
import { SupplierDetailPage, SuppliersPage } from './pages/SuppliersPage.tsx';
import { AdminAuthPage } from './pages/superadmin/AdminAuthPage.tsx';
import { AdminInvoicesPage, AdminPaymentsPage, AdminRevenuePage } from './pages/superadmin/AdminBillingPages.tsx';
import { AdminBusinessDetailPage, AdminBusinessesPage } from './pages/superadmin/AdminBusinessesPage.tsx';
import {
  AdminAnnouncementsPage,
  AdminAuditLogsPage,
  AdminSettingsPage,
  AdminSupportPage,
} from './pages/superadmin/AdminOpsPages.tsx';
import { AdminOverviewPage } from './pages/superadmin/AdminOverviewPage.tsx';
import { AdminPlansPage, AdminSubscriptionsPage, AdminTrialsPage } from './pages/superadmin/AdminSubscriptionsPages.tsx';
import { AdminManagementPage, AdminUsersPage } from './pages/superadmin/AdminUsersAdminsPages.tsx';

const SuperAdminRouterView: React.FC = () => {
  const { loading, admin, route, can, navigate } = useSuperAdmin();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 font-mono text-xl font-bold text-emerald-400 ring-1 ring-emerald-500/30">
            ₦
          </div>
          <p className="mt-3 text-sm font-medium text-slate-300">Loading Control Center...</p>
        </div>
      </div>
    );
  }

  if (!admin) {
    return <AdminAuthPage />;
  }

  const requiredPerm = ADMIN_PAGE_PERMISSIONS[route.page];
  if (requiredPerm && !can(requiredPerm)) {
    return (
      <SuperAdminShell>
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-slate-900">Restricted Admin Module</h2>
          <p className="mt-1 text-sm text-slate-500">
            Your administrator role does not have permission to access this section.
          </p>
          <Button className="mt-4" onClick={() => navigate('overview')}>
            Back to Overview
          </Button>
        </div>
      </SuperAdminShell>
    );
  }

  const renderAdminPage = () => {
    switch (route.page) {
      case 'overview':
        return <AdminOverviewPage />;
      case 'businesses':
        return <AdminBusinessesPage />;
      case 'business_detail':
        return <AdminBusinessDetailPage shopId={route.entityId} />;
      case 'users':
        return <AdminUsersPage />;
      case 'plans':
        return <AdminPlansPage />;
      case 'subscriptions':
        return <AdminSubscriptionsPage />;
      case 'payments':
        return <AdminPaymentsPage />;
      case 'invoices':
        return <AdminInvoicesPage />;
      case 'trials':
        return <AdminTrialsPage />;
      case 'revenue':
        return <AdminRevenuePage />;
      case 'announcements':
        return <AdminAnnouncementsPage />;
      case 'support':
        return <AdminSupportPage />;
      case 'audit_logs':
        return <AdminAuditLogsPage />;
      case 'admins':
        return <AdminManagementPage />;
      case 'settings':
        return <AdminSettingsPage />;
      default:
        return <AdminOverviewPage />;
    }
  };

  return <SuperAdminShell>{renderAdminPage()}</SuperAdminShell>;
};

const RouterView: React.FC = () => {
  const { loading, user, route, can, navigate } = useStore();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 font-mono text-xl font-bold text-emerald-400">
            ₦
          </div>
          <p className="mt-3 text-sm font-medium text-slate-600">Loading NairaTill...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const requiredPerm = PAGE_PERMISSIONS[route.page];
  if (requiredPerm && !can(requiredPerm)) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-slate-900">Restricted Section</h2>
          <p className="mt-1 text-sm text-slate-500">
            Your current role does not have permission to open this module.
          </p>
          <Button className="mt-4" onClick={() => navigate(user.role === 'cashier' ? 'pos' : 'dashboard')}>
            Go to Workspace
          </Button>
        </div>
      </AppShell>
    );
  }

  const renderPage = () => {
    switch (route.page) {
      case 'dashboard':
        return <DashboardPage />;
      case 'pos':
        return <PosPage />;
      case 'sales':
        return <SalesPage />;
      case 'sale_detail':
        return <SaleDetailPage saleId={route.entityId} />;
      case 'products':
        return <ProductsPage />;
      case 'product_new':
        return <ProductFormPage />;
      case 'product_edit':
        return <ProductFormPage productId={route.entityId} />;
      case 'categories':
        return <CategoriesPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'stock_adjustment':
        return <StockAdjustmentPage />;
      case 'stock_movements':
        return <StockMovementsPage />;
      case 'purchases':
        return <PurchasesPage />;
      case 'purchase_new':
        return <NewPurchasePage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'supplier_detail':
        return <SupplierDetailPage supplierId={route.entityId} />;
      case 'customers':
        return <CustomersPage />;
      case 'customer_detail':
        return <CustomerDetailPage customerId={route.entityId} />;
      case 'expenses':
        return <ExpensesPage />;
      case 'expense_new':
        return <ExpenseNewPage />;
      case 'returns':
        return <ReturnsPage initialReceipt={route.entityId} />;
      case 'finance':
        return <FinancePage />;
      case 'reports':
        return <ReportsPage />;
      case 'employees':
        return <EmployeesPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'shifts':
        return <ShiftsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'billing':
        return <BillingPage />;
      case 'profile':
        return <ProfilePage />;
      case 'audit_logs':
        return <AuditLogsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
};

function isSuperAdminHash(): boolean {
  return window.location.hash.startsWith('#super-admin');
}

export default function App() {
  const [adminMode, setAdminMode] = useState<boolean>(isSuperAdminHash);

  useEffect(() => {
    const onHash = () => setAdminMode(isSuperAdminHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (adminMode) {
    return (
      <SuperAdminProvider
        onExitToPos={() => {
          window.location.hash = '';
          setAdminMode(false);
        }}
      >
        <SuperAdminRouterView />
      </SuperAdminProvider>
    );
  }

  return (
    <StoreProvider>
      <RouterView />
    </StoreProvider>
  );
}
