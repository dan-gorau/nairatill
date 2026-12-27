import type {
  AdminPageId,
  AdminPermission,
  BusinessSubscription,
  PlanFeatures,
  PlatformAdminRole,
  PublicPlatformAdmin,
} from '../types/superAdmin.ts';

const ADMIN_ROLE_PERMISSIONS: Record<PlatformAdminRole, AdminPermission[]> = {
  platform_owner: [
    'admin.overview.view',
    'admin.businesses.view',
    'admin.businesses.manage',
    'admin.businesses.suspend',
    'admin.users.view',
    'admin.users.manage',
    'admin.plans.view',
    'admin.plans.manage',
    'admin.subscriptions.view',
    'admin.subscriptions.manage',
    'admin.subscriptions.grant_free',
    'admin.payments.view',
    'admin.payments.verify',
    'admin.payments.refund',
    'admin.invoices.view',
    'admin.trials.view',
    'admin.trials.manage',
    'admin.revenue.view',
    'admin.announcements.view',
    'admin.announcements.manage',
    'admin.support.view',
    'admin.support.manage',
    'admin.audit.view',
    'admin.admins.view',
    'admin.admins.manage',
    'admin.settings.view',
    'admin.settings.manage',
  ],
  platform_admin: [
    'admin.overview.view',
    'admin.businesses.view',
    'admin.businesses.manage',
    'admin.businesses.suspend',
    'admin.users.view',
    'admin.users.manage',
    'admin.plans.view',
    'admin.plans.manage',
    'admin.subscriptions.view',
    'admin.subscriptions.manage',
    'admin.subscriptions.grant_free',
    'admin.payments.view',
    'admin.invoices.view',
    'admin.trials.view',
    'admin.trials.manage',
    'admin.revenue.view',
    'admin.announcements.view',
    'admin.announcements.manage',
    'admin.support.view',
    'admin.support.manage',
    'admin.audit.view',
  ],
  billing_admin: [
    'admin.overview.view',
    'admin.businesses.view',
    'admin.plans.view',
    'admin.subscriptions.view',
    'admin.subscriptions.manage',
    'admin.payments.view',
    'admin.payments.verify',
    'admin.payments.refund',
    'admin.invoices.view',
    'admin.trials.view',
    'admin.revenue.view',
    'admin.audit.view',
  ],
  support_admin: [
    'admin.overview.view',
    'admin.businesses.view',
    'admin.businesses.suspend',
    'admin.users.view',
    'admin.users.manage',
    'admin.subscriptions.view',
    'admin.trials.view',
    'admin.announcements.view',
    'admin.announcements.manage',
    'admin.support.view',
    'admin.support.manage',
    'admin.audit.view',
  ],
  read_only_admin: [
    'admin.overview.view',
    'admin.businesses.view',
    'admin.users.view',
    'admin.plans.view',
    'admin.subscriptions.view',
    'admin.payments.view',
    'admin.invoices.view',
    'admin.trials.view',
    'admin.revenue.view',
    'admin.announcements.view',
    'admin.support.view',
    'admin.audit.view',
  ],
};

export function hasAdminPermission(
  admin: PublicPlatformAdmin | null | undefined,
  perm: AdminPermission,
): boolean {
  if (!admin || !admin.active) return false;
  return ADMIN_ROLE_PERMISSIONS[admin.role]?.includes(perm) ?? false;
}

export function requireAdminPermission(
  admin: PublicPlatformAdmin | null | undefined,
  perm: AdminPermission,
): void {
  if (!hasAdminPermission(admin, perm)) {
    throw new Error(`Administrator permission denied: "${perm}" is restricted for your role.`);
  }
}

export function getAdminRoleLabel(role: PlatformAdminRole): string {
  switch (role) {
    case 'platform_owner':
      return 'Platform Owner';
    case 'platform_admin':
      return 'Platform Administrator';
    case 'billing_admin':
      return 'Billing Administrator';
    case 'support_admin':
      return 'Support Administrator';
    case 'read_only_admin':
      return 'Read-Only Administrator';
  }
}

export const ADMIN_PAGE_PERMISSIONS: Record<AdminPageId, AdminPermission> = {
  overview: 'admin.overview.view',
  businesses: 'admin.businesses.view',
  business_detail: 'admin.businesses.view',
  users: 'admin.users.view',
  plans: 'admin.plans.view',
  subscriptions: 'admin.subscriptions.view',
  payments: 'admin.payments.view',
  invoices: 'admin.invoices.view',
  trials: 'admin.trials.view',
  revenue: 'admin.revenue.view',
  announcements: 'admin.announcements.view',
  support: 'admin.support.view',
  audit_logs: 'admin.audit.view',
  admins: 'admin.admins.view',
  settings: 'admin.settings.view',
};

export function checkFeatureEntitlement(
  subscription: BusinessSubscription | null | undefined,
  feature: keyof PlanFeatures,
): { allowed: boolean; reason?: string } {
  if (!subscription) return { allowed: true };
  if (subscription.status === 'suspended') {
    return { allowed: false, reason: 'Business account is suspended. Contact platform support.' };
  }
  if (subscription.status === 'expired') {
    return { allowed: false, reason: 'Subscription expired. Please renew your plan in Billing.' };
  }
  if (subscription.status === 'cancelled') {
    return { allowed: false, reason: 'Subscription cancelled. Renew to restore paid features.' };
  }
  const hasFeat = subscription.termsSnapshot.features[feature];
  if (!hasFeat) {
    return { allowed: false, reason: `This feature requires a plan upgrade beyond ${subscription.planName}.` };
  }
  return { allowed: true };
}

export function checkLimitEntitlement(
  subscription: BusinessSubscription | null | undefined,
  limitKey: 'maxProducts' | 'maxEmployees',
  currentCount: number,
): { allowed: boolean; reason?: string } {
  if (!subscription) return { allowed: true };
  if (subscription.status === 'suspended' || subscription.status === 'expired' || subscription.status === 'cancelled') {
    return {
      allowed: false,
      reason: `Cannot add new records while subscription is ${subscription.status}. Renew your plan in Billing.`,
    };
  }
  const limit = subscription.termsSnapshot[limitKey];
  if (limit >= 0 && currentCount >= limit) {
    const label = limitKey === 'maxProducts' ? 'products' : 'employees';
    return {
      allowed: false,
      reason: `Your ${subscription.planName} limit of ${limit} ${label} has been reached. Upgrade your plan in Billing.`,
    };
  }
  return { allowed: true };
}
