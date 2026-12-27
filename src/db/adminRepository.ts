import { generateId, hashPassword, verifyPassword } from '../lib/crypto.ts';
import { addMoney, round2, subMoney } from '../lib/money.ts';
import { requireAdminPermission } from '../lib/adminPermissions.ts';
import type {
  BillingInterval,
  BusinessSubscription,
  BusinessTenantMeta,
  PaymentProvider,
  PlatformAdmin,
  PlatformAdminRole,
  PlatformAdminSession,
  PlatformAnnouncement,
  PlatformAuditLog,
  PlatformLoginEvent,
  PlatformSettings,
  PublicPlatformAdmin,
  SubscriptionHistoryEntry,
  SubscriptionInvoice,
  SubscriptionPayment,
  SubscriptionPlan,
  SubscriptionPlanVersion,
  SubscriptionRefund,
  SubscriptionStatus,
  SupportTicket,
} from '../types/superAdmin.ts';
import type { Product, Sale, Shop, ShopSettings, UserProfile } from '../types/pos.ts';
import { getAll, getById, openPosDb, putRecord, reqToPromise, txComplete } from './indexedDb.ts';
import { buildDefaultPlatformSettings, ensurePlatformPlansAndSettings, seedSuperAdminDemoData } from './adminSeed.ts';

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export function toPublicAdmin(a: PlatformAdmin): PublicPlatformAdmin {
  const { passwordHash: _ph, passwordSalt: _ps, twoFactorSecret: _tf, ...rest } = a;
  return rest;
}

function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown device';
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua)) return 'Tablet Browser';
  if (/Mobile|Android|iPhone/i.test(ua)) return 'Mobile Browser';
  return 'Desktop Browser';
}

export async function getAdminBootstrapState(): Promise<{
  hasAdmins: boolean;
  adminCount: number;
}> {
  await ensurePlatformPlansAndSettings();
  const admins = await getAll<PlatformAdmin>('platform_admins');
  return { hasAdmins: admins.length > 0, adminCount: admins.length };
}

export async function bootstrapPlatformOwner(input: {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ admin: PublicPlatformAdmin; session: PlatformAdminSession }> {
  await ensurePlatformPlansAndSettings();
  const existing = await getAll<PlatformAdmin>('platform_admins');
  if (existing.length > 0) {
    throw new Error('Platform Owner already exists. Sign in via the Super Admin login form.');
  }
  if (input.password.length < 8) {
    throw new Error('Platform Owner password must be at least 8 characters.');
  }
  const { hash, salt } = await hashPassword(input.password);
  const now = new Date().toISOString();
  const admin: PlatformAdmin = {
    id: generateId('padmin'),
    fullName: input.fullName.trim(),
    username: input.username.trim().toLowerCase(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    role: 'platform_owner',
    passwordHash: hash,
    passwordSalt: salt,
    twoFactorEnabled: false,
    active: true,
    failedAttempts: 0,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord('platform_admins', admin);
  const session = await createAdminSession(admin);
  await logAdminAudit(toPublicAdmin(admin), 'admin.owner_provisioned', 'admin', admin.id, undefined, { role: admin.role }, 'Initial Platform Owner setup');
  return { admin: toPublicAdmin(admin), session };
}

export async function loadSuperAdminDemo(): Promise<{ admin: PublicPlatformAdmin; session: PlatformAdminSession }> {
  const admin = await seedSuperAdminDemoData();
  const session = await createAdminSession(admin);
  return { admin: toPublicAdmin(admin), session };
}

async function createAdminSession(admin: PlatformAdmin): Promise<PlatformAdminSession> {
  const now = Date.now();
  const session: PlatformAdminSession = {
    id: generateId('psess'),
    adminId: admin.id,
    adminName: admin.fullName,
    adminRole: admin.role,
    deviceLabel: getDeviceLabel(),
    ipLabel: 'local-session',
    startedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_DURATION_MS).toISOString(),
    active: true,
  };
  await putRecord('platform_admin_sessions', session);
  return session;
}

export async function authenticatePlatformAdmin(
  identifier: string,
  password: string,
  totpCode?: string,
): Promise<{ admin: PublicPlatformAdmin; session: PlatformAdminSession; requires2FA?: boolean }> {
  await ensurePlatformPlansAndSettings();
  const idLower = identifier.trim().toLowerCase();
  const admins = await getAll<PlatformAdmin>('platform_admins');
  const found = admins.find((a) => a.email.toLowerCase() === idLower || a.username.toLowerCase() === idLower);
  const nowIso = new Date().toISOString();

  if (!found) {
    await putRecord<PlatformLoginEvent>('platform_login_events', {
      id: generateId('plog'),
      identifier: identifier.trim(),
      success: false,
      reason: 'Unknown administrator account',
      deviceLabel: getDeviceLabel(),
      ipLabel: 'local-session',
      createdAt: nowIso,
    });
    throw new Error('Invalid administrator credentials.');
  }

  if (found.lockedUntil && new Date(found.lockedUntil).getTime() > Date.now()) {
    throw new Error('Account temporarily locked due to repeated failed attempts. Try again shortly.');
  }

  if (!found.active) {
    await putRecord<PlatformLoginEvent>('platform_login_events', {
      id: generateId('plog'),
      identifier: identifier.trim(),
      adminId: found.id,
      adminName: found.fullName,
      success: false,
      reason: 'Deactivated account attempted login',
      deviceLabel: getDeviceLabel(),
      ipLabel: 'local-session',
      createdAt: nowIso,
    });
    throw new Error('This administrator account is disabled.');
  }

  const ok = await verifyPassword(password, found.passwordHash, found.passwordSalt);
  if (!ok) {
    found.failedAttempts = (found.failedAttempts || 0) + 1;
    if (found.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      found.lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
    }
    found.updatedAt = nowIso;
    await putRecord('platform_admins', found);
    await putRecord<PlatformLoginEvent>('platform_login_events', {
      id: generateId('plog'),
      identifier: identifier.trim(),
      adminId: found.id,
      adminName: found.fullName,
      success: false,
      reason: `Wrong password (attempt ${found.failedAttempts})`,
      deviceLabel: getDeviceLabel(),
      ipLabel: 'local-session',
      createdAt: nowIso,
    });
    throw new Error('Invalid administrator credentials.');
  }

  if (found.twoFactorEnabled) {
    if (!totpCode) {
      return { admin: toPublicAdmin(found), session: null as unknown as PlatformAdminSession, requires2FA: true };
    }
    const cleanCode = totpCode.replace(/\s+/g, '');
    if (cleanCode !== (found.twoFactorSecret ?? '').trim()) {
      await putRecord<PlatformLoginEvent>('platform_login_events', {
        id: generateId('plog'),
        identifier: identifier.trim(),
        adminId: found.id,
        adminName: found.fullName,
        success: false,
        reason: 'Invalid 2FA verification code',
        deviceLabel: getDeviceLabel(),
        ipLabel: 'local-session',
        createdAt: nowIso,
      });
      throw new Error('Invalid two-factor verification code.');
    }
  }

  found.failedAttempts = 0;
  found.lockedUntil = undefined;
  found.lastLoginAt = nowIso;
  found.updatedAt = nowIso;
  await putRecord('platform_admins', found);

  const session = await createAdminSession(found);
  await putRecord<PlatformLoginEvent>('platform_login_events', {
    id: generateId('plog'),
    identifier: identifier.trim(),
    adminId: found.id,
    adminName: found.fullName,
    success: true,
    reason: 'Authenticated successfully',
    deviceLabel: getDeviceLabel(),
    ipLabel: 'local-session',
    createdAt: nowIso,
  });
  await logAdminAudit(toPublicAdmin(found), 'admin.login', 'admin', found.id, undefined, { sessionId: session.id }, 'Administrator signed in');
  return { admin: toPublicAdmin(found), session };
}

export async function endAdminSession(admin: PublicPlatformAdmin, sessionId?: string): Promise<void> {
  if (sessionId) {
    const sess = await getById<PlatformAdminSession>('platform_admin_sessions', sessionId);
    if (sess) {
      sess.active = false;
      sess.endedAt = new Date().toISOString();
      await putRecord('platform_admin_sessions', sess);
    }
  }
  await logAdminAudit(admin, 'admin.logout', 'admin', admin.id, undefined, undefined, 'Administrator signed out');
}

export async function resetAdminPassword(identifier: string, newPassword: string): Promise<void> {
  const admins = await getAll<PlatformAdmin>('platform_admins');
  const idLower = identifier.trim().toLowerCase();
  const target = admins.find((a) => a.email.toLowerCase() === idLower || a.username.toLowerCase() === idLower);
  if (!target) throw new Error('No administrator account matches that email or username.');
  if (newPassword.length < 8) throw new Error('Password must be at least 8 characters.');
  const { hash, salt } = await hashPassword(newPassword);
  target.passwordHash = hash;
  target.passwordSalt = salt;
  target.failedAttempts = 0;
  target.lockedUntil = undefined;
  target.updatedAt = new Date().toISOString();
  await putRecord('platform_admins', target);
  await logAdminAudit(toPublicAdmin(target), 'admin.password_reset', 'admin', target.id, undefined, undefined, 'Password reset completed via recovery flow');
}

export async function logAdminAudit(
  admin: PublicPlatformAdmin,
  action: string,
  targetEntity: string,
  targetId: string,
  previousState?: Record<string, unknown>,
  newState?: Record<string, unknown>,
  reason = '',
): Promise<void> {
  const entry: PlatformAuditLog = {
    id: generateId('paud'),
    correlationId: generateId('cor').slice(0, 14),
    adminId: admin.id,
    adminName: admin.fullName,
    adminRole: admin.role,
    action,
    targetEntity,
    targetId,
    previousState: previousState ? JSON.stringify(previousState) : undefined,
    newState: newState ? JSON.stringify(newState) : undefined,
    reason,
    ipLabel: 'local-session',
    createdAt: new Date().toISOString(),
  };
  await putRecord('platform_audit_logs', entry);
}

// ===================================================
// Synchronize Real Local POS Shop into Multi-Tenant SaaS Records
// (Called non-destructively on load — never modifies POS data!)
// ===================================================
export async function syncLocalShopTenantAndCheckExpiry(): Promise<BusinessSubscription | null> {
  await ensurePlatformPlansAndSettings();
  const shops = await getAll<Shop>('shops');
  if (shops.length === 0) return null;

  const shop = shops[0];
  const [settingsArr, users, products, customers, sales, subs, plans, platformSettingsArr] = await Promise.all([
    getAll<ShopSettings>('shop_settings'),
    getAll<UserProfile>('profiles'),
    getAll<unknown>('products'),
    getAll<unknown>('customers'),
    getAll<Sale>('sales'),
    getAll<BusinessSubscription>('business_subscriptions'),
    getAll<SubscriptionPlan>('subscription_plans'),
    getAll<PlatformSettings>('platform_settings'),
  ]);

  const settings = settingsArr[0];
  const pSettings = platformSettingsArr[0] ?? buildDefaultPlatformSettings();
  const owner = users.find((u) => u.role === 'owner') ?? users[0];
  const nowIso = new Date().toISOString();

  const existingMeta = await getById<BusinessTenantMeta>('business_tenants', shop.id);
  const tenantMeta: BusinessTenantMeta = {
    id: shop.id,
    businessName: settings?.shopName ?? shop.name,
    logoUrl: settings?.logoUrl,
    ownerName: owner?.fullName ?? 'Shop Owner',
    ownerEmail: owner?.email ?? settings?.email ?? '',
    ownerPhone: owner?.phone ?? settings?.phone ?? '',
    address: settings?.address ?? '',
    businessType: existingMeta?.businessType ?? 'Retail Shop',
    accountStatus: existingMeta?.accountStatus ?? 'active',
    suspensionReason: existingMeta?.suspensionReason,
    employeeCount: users.length,
    productCount: (products as Product[]).filter((p) => p.status === 'active').length,
    customerCount: customers.length,
    transactionCount: sales.length,
    totalSalesVolume: addMoney(...sales.map((s) => s.totalAmount)),
    lastLoginAt: owner?.lastLoginAt ?? existingMeta?.lastLoginAt,
    lastActivityAt: sales[0]?.createdAt ?? nowIso,
    isDemoData: shop.isDemoData,
    registeredAt: existingMeta?.registeredAt ?? shop.createdAt,
    updatedAt: nowIso,
  };
  await putRecord('business_tenants', tenantMeta);

  // Ensure the real local shop has a subscription record (default trial if configured)
  let sub = subs.find((s) => s.shopId === shop.id);
  if (!sub) {
    const defaultPlan = plans.find((p) => p.id === pSettings.defaultPlanId) ?? plans.find((p) => p.id === 'plan_pro') ?? plans[0];
    if (!defaultPlan) return null;
    const isTrial = pSettings.freeTrialsEnabled && pSettings.defaultTrialDays > 0 && defaultPlan.monthlyPrice > 0;
    const expiresDate = new Date();
    expiresDate.setDate(expiresDate.getDate() + (isTrial ? pSettings.defaultTrialDays : 30));

    sub = {
      id: `sub_${shop.id}`,
      shopId: shop.id,
      businessName: tenantMeta.businessName,
      planId: defaultPlan.id,
      planVersionId: `planver_${defaultPlan.id}_v${defaultPlan.currentVersion}`,
      planName: defaultPlan.name,
      billingInterval: 'monthly',
      status: isTrial ? 'trial' : defaultPlan.monthlyPrice === 0 ? 'free' : 'active',
      amount: isTrial ? 0 : defaultPlan.monthlyPrice,
      currencyCode: pSettings.defaultCurrencyCode,
      isTrial,
      isComplimentary: false,
      trialStartsAt: isTrial ? nowIso : undefined,
      trialEndsAt: isTrial ? expiresDate.toISOString() : undefined,
      startsAt: nowIso,
      expiresAt: expiresDate.toISOString(),
      autoRenew: false,
      termsSnapshot: {
        maxEmployees: defaultPlan.maxEmployees,
        maxBranches: defaultPlan.maxBranches,
        maxProducts: defaultPlan.maxProducts,
        maxMonthlyTransactions: defaultPlan.maxMonthlyTransactions,
        features: { ...defaultPlan.features },
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await putRecord('business_subscriptions', sub);
    await putRecord<SubscriptionHistoryEntry>('subscription_history', {
      id: generateId('subh'),
      subscriptionId: sub.id,
      shopId: shop.id,
      businessName: tenantMeta.businessName,
      action: isTrial ? 'trial_started' : 'created',
      newPlanName: defaultPlan.name,
      newStatus: sub.status,
      amount: sub.amount,
      reason: isTrial ? `${pSettings.defaultTrialDays}-day free trial automatically assigned at registration` : 'Default plan assigned',
      performedById: 'system',
      performedByName: 'Platform Automation',
      createdAt: nowIso,
    });
  }

  // Run automatic expiration / grace-period check on ALL subscriptions
  await evaluateAllSubscriptionExpirations(pSettings);

  return (await getById<BusinessSubscription>('business_subscriptions', sub.id)) ?? sub;
}

export async function evaluateAllSubscriptionExpirations(settings: PlatformSettings): Promise<void> {
  const subs = await getAll<BusinessSubscription>('business_subscriptions');
  const now = Date.now();
  const graceMs = settings.defaultGracePeriodDays * 86400000;

  for (const sub of subs) {
    if (sub.status === 'suspended' || sub.status === 'cancelled' || sub.status === 'free') continue;
    const expTime = new Date(sub.expiresAt).getTime();
    if (Number.isNaN(expTime) || expTime > now) continue;

    // Past expiration date
    if (sub.status === 'trial') {
      sub.status = 'expired';
      sub.updatedAt = new Date().toISOString();
      await putRecord('business_subscriptions', sub);
    } else if (sub.status === 'active') {
      if (settings.expiredPolicy === 'grace_period' && settings.defaultGracePeriodDays > 0) {
        const graceEnd = new Date(expTime + graceMs).toISOString();
        if (now < expTime + graceMs) {
          sub.status = 'past_due';
          sub.graceEndsAt = graceEnd;
        } else {
          sub.status = 'expired';
        }
      } else {
        sub.status = 'expired';
      }
      sub.updatedAt = new Date().toISOString();
      await putRecord('business_subscriptions', sub);
    } else if (sub.status === 'past_due' && sub.graceEndsAt) {
      if (now >= new Date(sub.graceEndsAt).getTime()) {
        sub.status = 'expired';
        sub.updatedAt = new Date().toISOString();
        await putRecord('business_subscriptions', sub);
      }
    }
  }
}

// ===================================================
// Complete Super Admin Snapshot
// ===================================================
export interface SuperAdminSnapshot {
  settings: PlatformSettings;
  admins: PublicPlatformAdmin[];
  sessions: PlatformAdminSession[];
  loginEvents: PlatformLoginEvent[];
  plans: SubscriptionPlan[];
  planVersions: SubscriptionPlanVersion[];
  tenants: BusinessTenantMeta[];
  globalUsers: Array<{
    id: string;
    shopId: string;
    businessName: string;
    fullName: string;
    email: string;
    phone: string;
    role: string;
    active: boolean;
    lastLoginAt?: string;
    registeredAt: string;
    subscriptionStatus: SubscriptionStatus;
  }>;
  subscriptions: BusinessSubscription[];
  history: SubscriptionHistoryEntry[];
  payments: SubscriptionPayment[];
  invoices: SubscriptionInvoice[];
  refunds: SubscriptionRefund[];
  announcements: PlatformAnnouncement[];
  tickets: SupportTicket[];
  auditLogs: PlatformAuditLog[];
}

export async function loadSuperAdminSnapshot(): Promise<SuperAdminSnapshot> {
  await syncLocalShopTenantAndCheckExpiry();
  const [
    settingsArr,
    admins,
    sessions,
    loginEvents,
    plans,
    planVersions,
    tenants,
    localUsers,
    subscriptions,
    history,
    payments,
    invoices,
    refunds,
    announcements,
    tickets,
    auditLogs,
  ] = await Promise.all([
    getAll<PlatformSettings>('platform_settings'),
    getAll<PlatformAdmin>('platform_admins'),
    getAll<PlatformAdminSession>('platform_admin_sessions'),
    getAll<PlatformLoginEvent>('platform_login_events'),
    getAll<SubscriptionPlan>('subscription_plans'),
    getAll<SubscriptionPlanVersion>('subscription_plan_versions'),
    getAll<BusinessTenantMeta>('business_tenants'),
    getAll<UserProfile>('profiles'),
    getAll<BusinessSubscription>('business_subscriptions'),
    getAll<SubscriptionHistoryEntry>('subscription_history'),
    getAll<SubscriptionPayment>('subscription_payments'),
    getAll<SubscriptionInvoice>('subscription_invoices'),
    getAll<SubscriptionRefund>('subscription_refunds'),
    getAll<PlatformAnnouncement>('platform_announcements'),
    getAll<SupportTicket>('support_tickets'),
    getAll<PlatformAuditLog>('platform_audit_logs'),
  ]);

  const tenantMap = new Map(tenants.map((t) => [t.id, t]));
  const subByShop = new Map(subscriptions.map((s) => [s.shopId, s]));

  // Combine real local shop users (never exposing passwords!) with tenant owner summary records
  const globalUsers: SuperAdminSnapshot['globalUsers'] = [];
  const seenEmails = new Set<string>();

  for (const u of localUsers) {
    seenEmails.add(u.email.toLowerCase());
    globalUsers.push({
      id: u.id,
      shopId: u.shopId,
      businessName: tenantMap.get(u.shopId)?.businessName ?? 'Local Shop',
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      active: u.active,
      lastLoginAt: u.lastLoginAt,
      registeredAt: u.createdAt,
      subscriptionStatus: subByShop.get(u.shopId)?.status ?? 'free',
    });
  }

  for (const t of tenants) {
    if (!seenEmails.has(t.ownerEmail.toLowerCase()) && t.ownerEmail) {
      globalUsers.push({
        id: `usr_${t.id}`,
        shopId: t.id,
        businessName: t.businessName,
        fullName: t.ownerName,
        email: t.ownerEmail,
        phone: t.ownerPhone,
        role: 'owner',
        active: t.accountStatus === 'active',
        lastLoginAt: t.lastLoginAt,
        registeredAt: t.registeredAt,
        subscriptionStatus: subByShop.get(t.id)?.status ?? 'free',
      });
    }
  }

  return {
    settings: settingsArr[0] ?? buildDefaultPlatformSettings(),
    admins: admins.map(toPublicAdmin),
    sessions: sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    loginEvents: loginEvents.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    plans: plans.sort((a, b) => a.displayOrder - b.displayOrder),
    planVersions: planVersions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tenants: tenants.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt)),
    globalUsers: globalUsers.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt)),
    subscriptions: subscriptions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    history: history.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    payments: payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    invoices: invoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    refunds: refunds.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    announcements: announcements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tickets: tickets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    auditLogs: auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

// ===================================================
// BUSINESS / TENANT MANAGEMENT
// ===================================================
export async function updateBusinessTenantStatus(
  admin: PublicPlatformAdmin,
  shopId: string,
  status: 'active' | 'suspended',
  reason: string,
): Promise<void> {
  requireAdminPermission(admin, 'admin.businesses.suspend');
  const tenant = await getById<BusinessTenantMeta>('business_tenants', shopId);
  if (!tenant) throw new Error('Business not found.');
  const prevStatus = tenant.accountStatus;
  tenant.accountStatus = status;
  tenant.suspensionReason = status === 'suspended' ? reason.trim() : undefined;
  tenant.updatedAt = new Date().toISOString();
  await putRecord('business_tenants', tenant);

  const subs = await getAll<BusinessSubscription>('business_subscriptions');
  const sub = subs.find((s) => s.shopId === shopId);
  if (sub) {
    const prevSubStatus = sub.status;
    sub.status = status === 'suspended' ? 'suspended' : 'active';
    sub.updatedAt = tenant.updatedAt;
    await putRecord('business_subscriptions', sub);
    await putRecord<SubscriptionHistoryEntry>('subscription_history', {
      id: generateId('subh'),
      subscriptionId: sub.id,
      shopId,
      businessName: tenant.businessName,
      action: status === 'suspended' ? 'suspended' : 'activated',
      previousPlanName: sub.planName,
      newPlanName: sub.planName,
      previousStatus: prevSubStatus,
      newStatus: sub.status,
      amount: 0,
      reason: reason.trim() || `Business ${status}`,
      performedById: admin.id,
      performedByName: admin.fullName,
      createdAt: tenant.updatedAt,
    });
  }

  await logAdminAudit(
    admin,
    status === 'suspended' ? 'business.suspended' : 'business.activated',
    'business',
    shopId,
    { accountStatus: prevStatus },
    { accountStatus: status },
    reason,
  );
}

export async function updateBusinessDetails(
  admin: PublicPlatformAdmin,
  shopId: string,
  patch: Partial<Pick<BusinessTenantMeta, 'businessName' | 'ownerName' | 'ownerEmail' | 'ownerPhone' | 'address' | 'businessType'>>,
): Promise<void> {
  requireAdminPermission(admin, 'admin.businesses.manage');
  const tenant = await getById<BusinessTenantMeta>('business_tenants', shopId);
  if (!tenant) throw new Error('Business not found.');
  const prev = { businessName: tenant.businessName, address: tenant.address, ownerPhone: tenant.ownerPhone };
  Object.assign(tenant, patch, { updatedAt: new Date().toISOString() });
  await putRecord('business_tenants', tenant);
  await logAdminAudit(admin, 'business.updated', 'business', shopId, prev, patch, 'Updated business details');
}

export async function toggleUserAccountStatus(
  admin: PublicPlatformAdmin,
  userId: string,
  active: boolean,
  reason: string,
): Promise<void> {
  requireAdminPermission(admin, 'admin.users.manage');
  const localUser = await getById<UserProfile>('profiles', userId);
  if (localUser) {
    localUser.active = active;
    localUser.updatedAt = new Date().toISOString();
    await putRecord('profiles', localUser);
    await logAdminAudit(admin, active ? 'user.restored' : 'user.suspended', 'user', userId, { active: !active }, { active }, reason);
    return;
  }
  throw new Error('Only accounts belonging to locally provisioned stores can be toggled directly in this environment.');
}

// ===================================================
// SUBSCRIPTION PLANS & VERSIONING
// ===================================================
export async function saveSubscriptionPlan(
  admin: PublicPlatformAdmin,
  input: Omit<SubscriptionPlan, 'id' | 'currentVersion' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<SubscriptionPlan> {
  requireAdminPermission(admin, 'admin.plans.manage');
  const now = new Date().toISOString();
  const existing = input.id ? await getById<SubscriptionPlan>('subscription_plans', input.id) : undefined;
  const planId = input.id ?? generateId('plan');
  const versionNum = (existing?.currentVersion ?? 0) + 1;

  const plan: SubscriptionPlan = {
    ...input,
    id: planId,
    currentVersion: versionNum,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  // Preserve immutable plan version snapshot so existing subscribers keep purchased terms!
  const version: SubscriptionPlanVersion = {
    id: `planver_${planId}_v${versionNum}`,
    planId,
    version: versionNum,
    planName: plan.name,
    monthlyPrice: plan.monthlyPrice,
    quarterlyPrice: plan.quarterlyPrice,
    annualPrice: plan.annualPrice,
    maxEmployees: plan.maxEmployees,
    maxBranches: plan.maxBranches,
    maxProducts: plan.maxProducts,
    maxMonthlyTransactions: plan.maxMonthlyTransactions,
    storageAllowanceMb: plan.storageAllowanceMb,
    features: { ...plan.features },
    createdBy: admin.fullName,
    createdAt: now,
  };

  const db = await openPosDb();
  const tx = db.transaction(['subscription_plans', 'subscription_plan_versions'], 'readwrite');
  tx.objectStore('subscription_plans').put(plan);
  tx.objectStore('subscription_plan_versions').put(version);
  await txComplete(tx);

  await logAdminAudit(
    admin,
    existing ? 'plan.updated_versioned' : 'plan.created',
    'plan',
    planId,
    existing ? { version: existing.currentVersion, monthlyPrice: existing.monthlyPrice } : undefined,
    { version: versionNum, monthlyPrice: plan.monthlyPrice, name: plan.name },
    `Saved plan version v${versionNum}`,
  );
  return plan;
}

// ===================================================
// SUBSCRIPTION MANAGEMENT, EXTENSIONS & FREE GRANTS
// ===================================================
export async function adminChangeSubscription(
  admin: PublicPlatformAdmin,
  input: {
    subscriptionId: string;
    action: 'change_plan' | 'extend' | 'grant_free' | 'cancel' | 'suspend' | 'activate';
    planId?: string;
    interval?: BillingInterval;
    durationDays?: number;
    reason: string;
  },
): Promise<BusinessSubscription> {
  if (input.action === 'grant_free') {
    requireAdminPermission(admin, 'admin.subscriptions.grant_free');
  } else {
    requireAdminPermission(admin, 'admin.subscriptions.manage');
  }
  if (!input.reason.trim()) {
    throw new Error('A clear administrative reason is required for subscription changes.');
  }

  const sub = await getById<BusinessSubscription>('business_subscriptions', input.subscriptionId);
  if (!sub) throw new Error('Subscription not found.');

  const prevPlan = sub.planName;
  const prevStatus = sub.status;
  const now = new Date();
  const nowIso = now.toISOString();
  let histAction: SubscriptionHistoryEntry['action'] = 'plan_changed';

  if (input.action === 'change_plan' && input.planId) {
    const plan = await getById<SubscriptionPlan>('subscription_plans', input.planId);
    if (!plan) throw new Error('Target plan not found.');
    const interval = input.interval ?? sub.billingInterval;
    const price =
      interval === 'annual' ? plan.annualPrice : interval === 'quarterly' ? plan.quarterlyPrice : plan.monthlyPrice;
    const isUpgrade = price >= sub.amount;

    sub.planId = plan.id;
    sub.planVersionId = `planver_${plan.id}_v${plan.currentVersion}`;
    sub.planName = plan.name;
    sub.billingInterval = interval;
    sub.amount = price;
    sub.isTrial = false;
    sub.status = price === 0 ? 'free' : 'active';
    sub.termsSnapshot = {
      maxEmployees: plan.maxEmployees,
      maxBranches: plan.maxBranches,
      maxProducts: plan.maxProducts,
      maxMonthlyTransactions: plan.maxMonthlyTransactions,
      features: { ...plan.features },
    };
    const days = interval === 'annual' ? 365 : interval === 'quarterly' ? 90 : 30;
    sub.expiresAt = new Date(now.getTime() + days * 86400000).toISOString();
    sub.renewsAt = sub.expiresAt;
    histAction = isUpgrade ? 'upgraded' : 'downgraded';
  } else if (input.action === 'extend' || input.action === 'grant_free') {
    const days = Math.max(1, input.durationDays ?? 30);
    const baseTime = Math.max(now.getTime(), new Date(sub.expiresAt).getTime());
    sub.expiresAt = new Date(baseTime + days * 86400000).toISOString();
    if (sub.isTrial) sub.trialEndsAt = sub.expiresAt;
    sub.status = sub.isTrial && input.action === 'extend' ? 'trial' : 'active';
    if (input.action === 'grant_free') {
      sub.isComplimentary = true;
      sub.complimentaryReason = input.reason.trim();
      sub.amount = 0;
      if (input.planId) {
        const plan = await getById<SubscriptionPlan>('subscription_plans', input.planId);
        if (plan) {
          sub.planId = plan.id;
          sub.planName = plan.name;
          sub.planVersionId = `planver_${plan.id}_v${plan.currentVersion}`;
          sub.termsSnapshot = {
            maxEmployees: plan.maxEmployees,
            maxBranches: plan.maxBranches,
            maxProducts: plan.maxProducts,
            maxMonthlyTransactions: plan.maxMonthlyTransactions,
            features: { ...plan.features },
          };
        }
      }
      histAction = 'free_grant';
    } else {
      histAction = sub.isTrial ? 'trial_extended' : 'extended';
    }
  } else if (input.action === 'cancel') {
    sub.status = 'cancelled';
    sub.autoRenew = false;
    sub.cancelledAt = nowIso;
    sub.cancelReason = input.reason.trim();
    histAction = 'cancelled';
  } else if (input.action === 'suspend') {
    sub.status = 'suspended';
    histAction = 'suspended';
  } else if (input.action === 'activate') {
    sub.status = sub.amount === 0 ? 'free' : 'active';
    histAction = 'activated';
  }

  sub.updatedAt = nowIso;
  await putRecord('business_subscriptions', sub);

  await putRecord<SubscriptionHistoryEntry>('subscription_history', {
    id: generateId('subh'),
    subscriptionId: sub.id,
    shopId: sub.shopId,
    businessName: sub.businessName,
    action: histAction,
    previousPlanName: prevPlan,
    newPlanName: sub.planName,
    previousStatus: prevStatus,
    newStatus: sub.status,
    amount: sub.amount,
    reason: input.reason.trim(),
    performedById: admin.id,
    performedByName: admin.fullName,
    createdAt: nowIso,
  });

  await logAdminAudit(
    admin,
    `subscription.${histAction}`,
    'subscription',
    sub.id,
    { plan: prevPlan, status: prevStatus },
    { plan: sub.planName, status: sub.status, expiresAt: sub.expiresAt },
    input.reason,
  );
  return sub;
}

// ===================================================
// VERIFIED PAYMENT WEBHOOK PROCESSOR (IDEMPOTENT) + INVOICES + REFUNDS
// ===================================================
export async function verifyAndProcessSubscriptionPayment(
  input: {
    reference: string;
    idempotencyKey: string;
    shopId: string;
    planId: string;
    billingInterval: BillingInterval;
    provider: PaymentProvider;
    paymentMethod: string;
    simulatedOutcome: 'successful' | 'failed';
    actorName: string;
    actorId: string;
    failureReason?: string;
  },
): Promise<{ payment: SubscriptionPayment; invoice?: SubscriptionInvoice; duplicate: boolean }> {
  // Strict duplicate-webhook prevention using unique idempotencyKey index
  const db = await openPosDb();
  const txCheck = db.transaction(['subscription_payments'], 'readonly');
  const existingPay = await reqToPromise(
    txCheck.objectStore('subscription_payments').index('idempotencyKey').get(input.idempotencyKey),
  );
  if (existingPay) {
    return { payment: existingPay as SubscriptionPayment, duplicate: true };
  }

  const [tenant, plan, pSettingsArr, subs] = await Promise.all([
    getById<BusinessTenantMeta>('business_tenants', input.shopId),
    getById<SubscriptionPlan>('subscription_plans', input.planId),
    getAll<PlatformSettings>('platform_settings'),
    getAll<BusinessSubscription>('business_subscriptions'),
  ]);
  if (!tenant) throw new Error('Business tenant not found.');
  if (!plan) throw new Error('Subscription plan not found.');

  const pSettings = pSettingsArr[0] ?? buildDefaultPlatformSettings();
  const sub = subs.find((s) => s.shopId === input.shopId);
  if (!sub) throw new Error('Business subscription record not found.');

  const gross =
    input.billingInterval === 'annual'
      ? plan.annualPrice
      : input.billingInterval === 'quarterly'
        ? plan.quarterlyPrice
        : plan.monthlyPrice;
  const taxRate = pSettings.platformTaxRatePercent / 100;
  const taxAmount = taxRate > 0 ? round2(gross - gross / (1 + taxRate)) : 0;
  const baseAmount = subMoney(gross, taxAmount);
  const now = new Date();
  const nowIso = now.toISOString();
  const days = input.billingInterval === 'annual' ? 365 : input.billingInterval === 'quarterly' ? 90 : 30;
  const periodEnd = new Date(now.getTime() + days * 86400000).toISOString();

  const invSeq = pSettings.nextInvoiceNumber;
  const invoiceId = generateId('inv');
  const invoice: SubscriptionInvoice = {
    id: invoiceId,
    invoiceNumber: `${pSettings.invoicePrefix}-${invSeq}`,
    shopId: tenant.id,
    businessName: tenant.businessName,
    ownerName: tenant.ownerName,
    billingAddress: tenant.address || 'Nigeria',
    subscriptionId: sub.id,
    planName: plan.name,
    billingInterval: input.billingInterval,
    periodStart: nowIso,
    periodEnd,
    amount: baseAmount,
    discountAmount: 0,
    taxAmount,
    totalAmount: gross,
    currencyCode: pSettings.defaultCurrencyCode,
    status: input.simulatedOutcome === 'successful' ? 'paid' : 'failed',
    paymentReference: input.reference,
    issueDate: nowIso,
    dueDate: new Date(now.getTime() + 7 * 86400000).toISOString(),
    createdAt: nowIso,
  };

  const payment: SubscriptionPayment = {
    id: generateId('subpay'),
    reference: input.reference,
    idempotencyKey: input.idempotencyKey,
    shopId: tenant.id,
    businessName: tenant.businessName,
    customerName: tenant.ownerName,
    subscriptionId: sub.id,
    planId: plan.id,
    planName: plan.name,
    billingInterval: input.billingInterval,
    amount: baseAmount,
    discountAmount: 0,
    taxAmount,
    totalPaid: gross,
    currencyCode: pSettings.defaultCurrencyCode,
    provider: input.provider,
    paymentMethod: input.paymentMethod,
    status: input.simulatedOutcome,
    verifiedOnServer: input.simulatedOutcome === 'successful',
    invoiceId,
    failureReason: input.simulatedOutcome === 'failed' ? input.failureReason || 'Payment verification failed' : undefined,
    refundedAmount: 0,
    paidAt: input.simulatedOutcome === 'successful' ? nowIso : undefined,
    createdAt: nowIso,
  };

  const tx = db.transaction(
    ['platform_settings', 'subscription_payments', 'subscription_invoices', 'business_subscriptions', 'subscription_history'],
    'readwrite',
  );
  pSettings.nextInvoiceNumber = invSeq + 1;
  pSettings.updatedAt = nowIso;
  tx.objectStore('platform_settings').put(pSettings);
  tx.objectStore('subscription_invoices').put(invoice);
  tx.objectStore('subscription_payments').put(payment);

  // ONLY activate subscription when payment is verified successful!
  if (input.simulatedOutcome === 'successful') {
    const prevPlan = sub.planName;
    const prevStatus = sub.status;
    sub.planId = plan.id;
    sub.planVersionId = `planver_${plan.id}_v${plan.currentVersion}`;
    sub.planName = plan.name;
    sub.billingInterval = input.billingInterval;
    sub.amount = gross;
    sub.isTrial = false;
    sub.isComplimentary = false;
    sub.status = 'active';
    sub.startsAt = nowIso;
    sub.expiresAt = periodEnd;
    sub.renewsAt = periodEnd;
    sub.graceEndsAt = undefined;
    sub.termsSnapshot = {
      maxEmployees: plan.maxEmployees,
      maxBranches: plan.maxBranches,
      maxProducts: plan.maxProducts,
      maxMonthlyTransactions: plan.maxMonthlyTransactions,
      features: { ...plan.features },
    };
    sub.updatedAt = nowIso;
    tx.objectStore('business_subscriptions').put(sub);

    tx.objectStore('subscription_history').put({
      id: generateId('subh'),
      subscriptionId: sub.id,
      shopId: tenant.id,
      businessName: tenant.businessName,
      action: prevStatus === 'active' ? 'renewed' : 'upgraded',
      previousPlanName: prevPlan,
      newPlanName: plan.name,
      previousStatus: prevStatus,
      newStatus: 'active',
      amount: gross,
      reason: `Verified payment ${input.reference} via ${input.provider}`,
      performedById: input.actorId,
      performedByName: input.actorName,
      createdAt: nowIso,
    } satisfies SubscriptionHistoryEntry);
  }

  await txComplete(tx);
  return { payment, invoice, duplicate: false };
}

export async function issueSubscriptionRefund(
  admin: PublicPlatformAdmin,
  paymentId: string,
  amount: number,
  reason: string,
): Promise<SubscriptionRefund> {
  requireAdminPermission(admin, 'admin.payments.refund');
  if (!reason.trim()) throw new Error('A refund reason is required.');

  const payment = await getById<SubscriptionPayment>('subscription_payments', paymentId);
  if (!payment) throw new Error('Payment record not found.');
  if (payment.status !== 'successful') throw new Error('Only successful payments can be refunded.');
  const maxRef = subMoney(payment.totalPaid, payment.refundedAmount);
  if (amount <= 0 || amount > maxRef) {
    throw new Error(`Refund must be between 1 and ${maxRef}.`);
  }

  const nowIso = new Date().toISOString();
  payment.refundedAmount = addMoney(payment.refundedAmount, amount);
  if (payment.refundedAmount >= payment.totalPaid - 0.01) {
    payment.status = 'refunded';
  }
  await putRecord('subscription_payments', payment);

  if (payment.invoiceId) {
    const inv = await getById<SubscriptionInvoice>('subscription_invoices', payment.invoiceId);
    if (inv && payment.status === 'refunded') {
      inv.status = 'refunded';
      await putRecord('subscription_invoices', inv);
    }
  }

  const refund: SubscriptionRefund = {
    id: generateId('sref'),
    paymentId: payment.id,
    paymentReference: payment.reference,
    shopId: payment.shopId,
    businessName: payment.businessName,
    amount: round2(amount),
    currencyCode: payment.currencyCode,
    provider: payment.provider,
    reason: reason.trim(),
    processedById: admin.id,
    processedByName: admin.fullName,
    createdAt: nowIso,
  };
  await putRecord('subscription_refunds', refund);
  await logAdminAudit(admin, 'payment.refunded', 'payment', payment.id, { status: 'successful' }, { refundedAmount: payment.refundedAmount, status: payment.status }, reason);
  return refund;
}

// ===================================================
// ANNOUNCEMENTS, SUPPORT, ADMINS & PLATFORM SETTINGS
// ===================================================
export async function saveAnnouncement(
  admin: PublicPlatformAdmin,
  data: Omit<PlatformAnnouncement, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<PlatformAnnouncement> {
  requireAdminPermission(admin, 'admin.announcements.manage');
  const nowIso = new Date().toISOString();
  const existing = data.id ? await getById<PlatformAnnouncement>('platform_announcements', data.id) : undefined;
  const ann: PlatformAnnouncement = {
    ...data,
    id: data.id ?? generateId('ann'),
    publishedAt: data.status === 'published' ? existing?.publishedAt ?? nowIso : undefined,
    createdBy: existing?.createdBy ?? admin.fullName,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  await putRecord('platform_announcements', ann);
  await logAdminAudit(admin, existing ? 'announcement.updated' : 'announcement.created', 'announcement', ann.id, undefined, { status: ann.status, title: ann.title }, `Saved announcement (${ann.status})`);
  return ann;
}

export async function createSupportTicket(input: {
  shopId: string;
  businessName: string;
  requesterName: string;
  requesterEmail: string;
  subject: string;
  category: SupportTicket['category'];
  priority: SupportTicket['priority'];
  message: string;
}): Promise<SupportTicket> {
  const existing = await getAll<SupportTicket>('support_tickets');
  const nowIso = new Date().toISOString();
  const ticket: SupportTicket = {
    id: generateId('tkt'),
    ticketNumber: `SUP-${401 + existing.length}`,
    shopId: input.shopId,
    businessName: input.businessName,
    requesterName: input.requesterName,
    requesterEmail: input.requesterEmail,
    subject: input.subject.trim(),
    category: input.category,
    priority: input.priority,
    status: 'open',
    replies: [
      {
        id: generateId('rep'),
        authorName: input.requesterName,
        authorType: 'business',
        message: input.message.trim(),
        createdAt: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await putRecord('support_tickets', ticket);
  return ticket;
}

export async function replyAndUpdateSupportTicket(
  admin: PublicPlatformAdmin,
  ticketId: string,
  status: SupportTicket['status'],
  replyMessage?: string,
): Promise<void> {
  requireAdminPermission(admin, 'admin.support.manage');
  const ticket = await getById<SupportTicket>('support_tickets', ticketId);
  if (!ticket) throw new Error('Ticket not found.');
  const nowIso = new Date().toISOString();
  const prevStatus = ticket.status;
  ticket.status = status;
  ticket.assignedAdminId = admin.id;
  ticket.assignedAdminName = admin.fullName;
  if (replyMessage?.trim()) {
    ticket.replies.push({
      id: generateId('rep'),
      authorName: admin.fullName,
      authorType: 'admin',
      message: replyMessage.trim(),
      createdAt: nowIso,
    });
  }
  ticket.updatedAt = nowIso;
  await putRecord('support_tickets', ticket);
  await logAdminAudit(admin, 'support.updated', 'ticket', ticket.id, { status: prevStatus }, { status }, replyMessage ? 'Replied and updated status' : 'Updated status');
}

export async function savePlatformAdministrator(
  actor: PublicPlatformAdmin,
  data: {
    id?: string;
    fullName: string;
    username: string;
    email: string;
    phone: string;
    role: PlatformAdminRole;
    password?: string;
    active: boolean;
    twoFactorEnabled: boolean;
    twoFactorSecret?: string;
  },
): Promise<PublicPlatformAdmin> {
  requireAdminPermission(actor, 'admin.admins.manage');
  const all = await getAll<PlatformAdmin>('platform_admins');
  const nowIso = new Date().toISOString();

  if (data.id) {
    const existing = all.find((a) => a.id === data.id);
    if (!existing) throw new Error('Administrator not found.');
    if (existing.role === 'platform_owner' && actor.id !== existing.id && data.role !== 'platform_owner') {
      throw new Error('Cannot demote another Platform Owner.');
    }
    let passwordHash = existing.passwordHash;
    let passwordSalt = existing.passwordSalt;
    if (data.password && data.password.length >= 8) {
      const h = await hashPassword(data.password);
      passwordHash = h.hash;
      passwordSalt = h.salt;
    }
    const updated: PlatformAdmin = {
      ...existing,
      fullName: data.fullName.trim(),
      phone: data.phone.trim(),
      role: existing.role === 'platform_owner' ? 'platform_owner' : data.role,
      active: existing.role === 'platform_owner' ? true : data.active,
      twoFactorEnabled: data.twoFactorEnabled,
      twoFactorSecret: data.twoFactorEnabled ? data.twoFactorSecret?.trim() || '123456' : undefined,
      passwordHash,
      passwordSalt,
      updatedAt: nowIso,
    };
    await putRecord('platform_admins', updated);
    await logAdminAudit(actor, 'admin.updated', 'admin', updated.id, { role: existing.role, active: existing.active }, { role: updated.role, active: updated.active }, 'Updated administrator account');
    return toPublicAdmin(updated);
  }

  if (!data.password || data.password.length < 8) {
    throw new Error('Administrator password must be at least 8 characters.');
  }
  if (all.some((a) => a.email.toLowerCase() === data.email.toLowerCase() || a.username.toLowerCase() === data.username.toLowerCase())) {
    throw new Error('An administrator with that email or username already exists.');
  }
  const { hash, salt } = await hashPassword(data.password);
  const created: PlatformAdmin = {
    id: generateId('padmin'),
    fullName: data.fullName.trim(),
    username: data.username.trim().toLowerCase(),
    email: data.email.trim().toLowerCase(),
    phone: data.phone.trim(),
    role: data.role,
    passwordHash: hash,
    passwordSalt: salt,
    twoFactorEnabled: data.twoFactorEnabled,
    twoFactorSecret: data.twoFactorEnabled ? data.twoFactorSecret?.trim() || '123456' : undefined,
    active: true,
    failedAttempts: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await putRecord('platform_admins', created);
  await logAdminAudit(actor, 'admin.created', 'admin', created.id, undefined, { role: created.role, email: created.email }, 'Provisioned new platform administrator');
  return toPublicAdmin(created);
}

export async function savePlatformSettings(
  admin: PublicPlatformAdmin,
  patch: Partial<PlatformSettings>,
): Promise<PlatformSettings> {
  requireAdminPermission(admin, 'admin.settings.manage');
  const existing = (await getById<PlatformSettings>('platform_settings', 'platform_main')) ?? buildDefaultPlatformSettings();
  const updated: PlatformSettings = {
    ...existing,
    ...patch,
    id: 'platform_main',
    updatedAt: new Date().toISOString(),
  };
  await putRecord('platform_settings', updated);
  await logAdminAudit(admin, 'settings.updated', 'platform_settings', 'platform_main', { defaultTrialDays: existing.defaultTrialDays, expiredPolicy: existing.expiredPolicy }, { defaultTrialDays: updated.defaultTrialDays, expiredPolicy: updated.expiredPolicy }, 'Updated platform configuration');
  return updated;
}

// ===================================================
// EXACT SAAS REVENUE & KPI CALCULATOR
// ===================================================
export function computePlatformMetrics(snap: SuperAdminSnapshot) {
  const totalBusinesses = snap.tenants.length;
  const activeBusinesses = snap.tenants.filter((t) => t.accountStatus === 'active').length;
  const suspendedBusinesses = snap.tenants.filter((t) => t.accountStatus === 'suspended').length;
  const totalUsers = snap.globalUsers.length;
  const activeUsers = snap.globalUsers.filter((u) => u.active).length;

  const activeTrials = snap.subscriptions.filter((s) => s.status === 'trial').length;
  const activePaid = snap.subscriptions.filter((s) => s.status === 'active' && !s.isComplimentary && s.amount > 0).length;
  const expiredSubs = snap.subscriptions.filter((s) => s.status === 'expired').length;
  const cancelledSubs = snap.subscriptions.filter((s) => s.status === 'cancelled').length;
  const pastDueSubs = snap.subscriptions.filter((s) => s.status === 'past_due').length;

  // Monthly Recurring Revenue (MRR) normalized cleanly (excluding free & complimentary!)
  const mrr = round2(
    snap.subscriptions
      .filter((s) => s.status === 'active' && !s.isComplimentary && s.amount > 0)
      .reduce((acc, s) => {
        if (s.billingInterval === 'annual') return acc + s.amount / 12;
        if (s.billingInterval === 'quarterly') return acc + s.amount / 3;
        return acc + s.amount;
      }, 0),
  );
  const arr = round2(mrr * 12);

  const successfulPayments = snap.payments.filter((p) => p.status === 'successful');
  const failedPayments = snap.payments.filter((p) => p.status === 'failed');
  const totalRefunded = addMoney(...snap.refunds.map((r) => r.amount));
  const totalSubscriptionRevenue = subMoney(addMoney(...successfulPayments.map((p) => p.totalPaid)), totalRefunded);
  const outstandingPayments = addMoney(...snap.invoices.filter((i) => i.status === 'pending' || i.status === 'failed').map((i) => i.totalAmount));

  const eligibleForRenewal = activePaid + expiredSubs + cancelledSubs;
  const renewalRate = eligibleForRenewal > 0 ? round2((activePaid / eligibleForRenewal) * 100) : 100;
  const cancellationRate = eligibleForRenewal > 0 ? round2((cancelledSubs / eligibleForRenewal) * 100) : 0;

  // Trial conversion rate from history
  const trialStarts = snap.history.filter((h) => h.action === 'trial_started').length || activeTrials;
  const trialConverts = snap.history.filter((h) => h.action === 'upgraded' && h.previousStatus === 'trial').length;
  const trialConversionRate = trialStarts > 0 ? round2((trialConverts / trialStarts) * 100) : 0;

  return {
    totalBusinesses,
    activeBusinesses,
    suspendedBusinesses,
    totalUsers,
    activeUsers,
    activeTrials,
    activePaid,
    expiredSubs,
    cancelledSubs,
    pastDueSubs,
    mrr,
    arr,
    totalSubscriptionRevenue,
    totalRefunded,
    outstandingPayments,
    successfulPaymentsCount: successfulPayments.length,
    failedPaymentsCount: failedPayments.length,
    renewalRate,
    cancellationRate,
    trialConversionRate,
  };
}
