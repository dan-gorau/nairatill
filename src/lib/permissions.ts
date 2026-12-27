import type { PageId, Permission, PublicUser, UserRole } from '../types/pos.ts';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  owner: [
    'dashboard.view',
    'dashboard.view_profits',
    'pos.sell',
    'pos.discount',
    'pos.large_discount',
    'pos.credit_sale',
    'sales.view',
    'sales.view_all',
    'sales.reprint',
    'products.view',
    'products.manage',
    'products.view_cost',
    'products.archive',
    'inventory.view',
    'inventory.adjust',
    'purchases.view',
    'purchases.manage',
    'suppliers.view',
    'suppliers.manage',
    'customers.view',
    'customers.manage',
    'customers.payment',
    'expenses.view',
    'expenses.create',
    'expenses.edit',
    'expenses.void',
    'returns.view',
    'returns.process',
    'finance.view',
    'reports.view',
    'reports.view_profits',
    'shifts.manage',
    'users.manage',
    'settings.manage',
    'audit.view',
    'data.manage',
  ],
  manager: [
    'dashboard.view',
    'dashboard.view_profits',
    'pos.sell',
    'pos.discount',
    'pos.credit_sale',
    'sales.view',
    'sales.view_all',
    'sales.reprint',
    'products.view',
    'products.manage',
    'products.view_cost',
    'products.archive',
    'inventory.view',
    'inventory.adjust',
    'purchases.view',
    'purchases.manage',
    'suppliers.view',
    'suppliers.manage',
    'customers.view',
    'customers.manage',
    'customers.payment',
    'expenses.view',
    'expenses.create',
    'expenses.edit',
    'returns.view',
    'returns.process',
    'finance.view',
    'reports.view',
    'reports.view_profits',
    'shifts.manage',
    'audit.view',
  ],
  cashier: [
    'dashboard.view',
    'pos.sell',
    'pos.discount',
    'pos.credit_sale',
    'sales.view',
    'sales.reprint',
    'products.view',
    'inventory.view',
    'customers.view',
    'customers.manage',
    'customers.payment',
    'shifts.manage',
  ],
};

export function hasPermission(user: PublicUser | null | undefined, permission: Permission): boolean {
  if (!user || !user.active) return false;
  if (permission === 'returns.process' && user.role === 'cashier' && user.canAuthorizeReturns) {
    return true;
  }
  if (permission === 'returns.view' && user.role === 'cashier' && user.canAuthorizeReturns) {
    return true;
  }
  return ROLE_PERMISSIONS[user.role]?.includes(permission) ?? false;
}

export function requirePermission(user: PublicUser | null | undefined, permission: Permission): void {
  if (!hasPermission(user, permission)) {
    throw new Error(`Access denied: your role does not permit "${permission}".`);
  }
}

export const PAGE_PERMISSIONS: Partial<Record<PageId, Permission>> = {
  dashboard: 'dashboard.view',
  pos: 'pos.sell',
  sales: 'sales.view',
  sale_detail: 'sales.view',
  products: 'products.view',
  product_new: 'products.manage',
  product_edit: 'products.manage',
  categories: 'products.manage',
  inventory: 'inventory.view',
  stock_adjustment: 'inventory.adjust',
  stock_movements: 'inventory.view',
  purchases: 'purchases.view',
  purchase_new: 'purchases.manage',
  suppliers: 'suppliers.view',
  supplier_detail: 'suppliers.view',
  customers: 'customers.view',
  customer_detail: 'customers.view',
  expenses: 'expenses.view',
  expense_new: 'expenses.create',
  returns: 'returns.view',
  finance: 'finance.view',
  reports: 'reports.view',
  employees: 'users.manage',
  shifts: 'shifts.manage',
  settings: 'settings.manage',
  billing: 'settings.manage',
  audit_logs: 'audit.view',
};
