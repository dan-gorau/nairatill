import { generateId, hashPassword } from '../lib/crypto.ts';
import type {
  BusinessSubscription,
  BusinessTenantMeta,
  PlatformAdmin,
  PlatformAnnouncement,
  PlatformAuditLog,
  PlatformLoginEvent,
  PlatformSettings,
  SubscriptionHistoryEntry,
  SubscriptionInvoice,
  SubscriptionPayment,
  SubscriptionPlan,
  SubscriptionPlanVersion,
  SupportTicket,
} from '../types/superAdmin.ts';
import { getAll, openPosDb, txComplete } from './indexedDb.ts';

function daysOffsetISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function buildDefaultPlans(): {
  plans: SubscriptionPlan[];
  versions: SubscriptionPlanVersion[];
} {
  const now = new Date().toISOString();
  const plans: SubscriptionPlan[] = [
    {
      id: 'plan_free',
      name: 'Free',
      code: 'FREE',
      description: 'Essential checkout and product tracking for new solo shops.',
      monthlyPrice: 0,
      quarterlyPrice: 0,
      annualPrice: 0,
      trialDurationDays: 0,
      maxEmployees: 2,
      maxBranches: 1,
      maxProducts: 50,
      maxMonthlyTransactions: 200,
      storageAllowanceMb: 100,
      features: {
        pos: true,
        inventory: true,
        basicReports: true,
        expenses: false,
        purchases: false,
        customers: false,
        suppliers: false,
        advancedReports: false,
        financialReports: false,
        multiPayment: false,
        multiBranch: false,
        advancedPermissions: false,
        prioritySupport: false,
        offlineSync: true,
      },
      active: true,
      displayOrder: 1,
      featured: false,
      currentVersion: 1,
      createdAt: daysOffsetISO(-180),
      updatedAt: now,
    },
    {
      id: 'plan_starter',
      name: 'Starter',
      code: 'STARTER',
      description: 'Core retail POS, stock management, and expense tracking for growing stores.',
      monthlyPrice: 12000,
      quarterlyPrice: 32000,
      annualPrice: 120000,
      trialDurationDays: 14,
      maxEmployees: 5,
      maxBranches: 1,
      maxProducts: 500,
      maxMonthlyTransactions: 2500,
      storageAllowanceMb: 500,
      features: {
        pos: true,
        inventory: true,
        basicReports: true,
        expenses: true,
        purchases: true,
        customers: true,
        suppliers: false,
        advancedReports: false,
        financialReports: false,
        multiPayment: true,
        multiBranch: false,
        advancedPermissions: false,
        prioritySupport: false,
        offlineSync: true,
      },
      active: true,
      displayOrder: 2,
      featured: false,
      currentVersion: 1,
      createdAt: daysOffsetISO(-180),
      updatedAt: now,
    },
    {
      id: 'plan_pro',
      name: 'Professional',
      code: 'PRO',
      description: 'Complete retail operations with supplier management, P&L finance, and split payments.',
      monthlyPrice: 28000,
      quarterlyPrice: 78000,
      annualPrice: 285000,
      trialDurationDays: 14,
      maxEmployees: 20,
      maxBranches: 3,
      maxProducts: 5000,
      maxMonthlyTransactions: -1,
      storageAllowanceMb: 2048,
      features: {
        pos: true,
        inventory: true,
        basicReports: true,
        expenses: true,
        purchases: true,
        customers: true,
        suppliers: true,
        advancedReports: true,
        financialReports: true,
        multiPayment: true,
        multiBranch: false,
        advancedPermissions: true,
        prioritySupport: false,
        offlineSync: true,
      },
      active: true,
      displayOrder: 3,
      featured: true,
      currentVersion: 1,
      createdAt: daysOffsetISO(-180),
      updatedAt: now,
    },
    {
      id: 'plan_enterprise',
      name: 'Enterprise',
      code: 'ENTERPRISE',
      description: 'Multi-branch retail chains with unlimited catalogs, custom governance, and priority SLA.',
      monthlyPrice: 65000,
      quarterlyPrice: 185000,
      annualPrice: 690000,
      trialDurationDays: 30,
      maxEmployees: -1,
      maxBranches: 15,
      maxProducts: -1,
      maxMonthlyTransactions: -1,
      storageAllowanceMb: 10240,
      features: {
        pos: true,
        inventory: true,
        basicReports: true,
        expenses: true,
        purchases: true,
        customers: true,
        suppliers: true,
        advancedReports: true,
        financialReports: true,
        multiPayment: true,
        multiBranch: true,
        advancedPermissions: true,
        prioritySupport: true,
        offlineSync: true,
      },
      active: true,
      displayOrder: 4,
      featured: false,
      currentVersion: 1,
      createdAt: daysOffsetISO(-180),
      updatedAt: now,
    },
  ];

  const versions: SubscriptionPlanVersion[] = plans.map((p) => ({
    id: `planver_${p.id}_v1`,
    planId: p.id,
    version: 1,
    planName: p.name,
    monthlyPrice: p.monthlyPrice,
    quarterlyPrice: p.quarterlyPrice,
    annualPrice: p.annualPrice,
    maxEmployees: p.maxEmployees,
    maxBranches: p.maxBranches,
    maxProducts: p.maxProducts,
    maxMonthlyTransactions: p.maxMonthlyTransactions,
    storageAllowanceMb: p.storageAllowanceMb,
    features: { ...p.features },
    createdBy: 'System Bootstrap',
    createdAt: p.createdAt,
  }));

  return { plans, versions };
}

export function buildDefaultPlatformSettings(): PlatformSettings {
  return {
    id: 'platform_main',
    platformName: 'NairaTill Cloud SaaS',
    platformDescription: 'Multi-tenant Point of Sale & Inventory Management Platform for Nigerian retailers.',
    contactEmail: 'admin@nairatill.ng',
    supportPhone: '+234 800 624 7284',
    websiteUrl: 'https://nairatill.ng',
    defaultCurrencySymbol: '₦',
    defaultCurrencyCode: 'NGN',
    timeZone: 'Africa/Lagos',
    registrationEnabled: true,
    requireEmailVerification: true,
    requireBusinessVerification: false,
    defaultBusinessStatus: 'active',
    defaultPlanId: 'plan_pro',
    defaultTrialDays: 14,
    subscriptionsEnabled: true,
    freeTrialsEnabled: true,
    defaultGracePeriodDays: 7,
    autoRenewEnabled: true,
    allowCancellation: true,
    expiredPolicy: 'grace_period',
    activeProvider: 'paystack',
    paystackPublicConfigured: false,
    flutterwavePublicConfigured: false,
    invoicePrefix: 'NT-INV',
    nextInvoiceNumber: 2026,
    platformTaxRatePercent: 7.5,
    requireBackendWebhookVerification: true,
    emailNotificationsEnabled: true,
    trialReminderDaysBefore: 3,
    renewalReminderDaysBefore: 5,
    failedPaymentAlerts: true,
    suspensionAlerts: true,
    updatedAt: new Date().toISOString(),
  };
}

export async function ensurePlatformPlansAndSettings(): Promise<void> {
  const existingPlans = await getAll<SubscriptionPlan>('subscription_plans');
  const existingSettings = await getAll<PlatformSettings>('platform_settings');
  if (existingPlans.length > 0 && existingSettings.length > 0) return;

  const db = await openPosDb();
  const tx = db.transaction(
    ['subscription_plans', 'subscription_plan_versions', 'platform_settings'],
    'readwrite',
  );
  if (existingPlans.length === 0) {
    const { plans, versions } = buildDefaultPlans();
    for (const p of plans) tx.objectStore('subscription_plans').put(p);
    for (const v of versions) tx.objectStore('subscription_plan_versions').put(v);
  }
  if (existingSettings.length === 0) {
    tx.objectStore('platform_settings').put(buildDefaultPlatformSettings());
  }
  await txComplete(tx);
}

export async function seedSuperAdminDemoData(): Promise<PlatformAdmin> {
  await ensurePlatformPlansAndSettings();
  const plans = await getAll<SubscriptionPlan>('subscription_plans');
  const planMap = new Map(plans.map((p) => [p.id, p]));
  const now = new Date().toISOString();

  const ownerHash = await hashPassword('admin1234');
  const billingHash = await hashPassword('admin1234');
  const supportHash = await hashPassword('admin1234');

  const admins: PlatformAdmin[] = [
    {
      id: 'padmin_owner',
      fullName: 'Oluwaseun Adesanya',
      username: 'superadmin',
      email: 'superadmin@nairatill.ng',
      phone: '+234 803 100 0001',
      role: 'platform_owner',
      passwordHash: ownerHash.hash,
      passwordSalt: ownerHash.salt,
      twoFactorEnabled: false,
      active: true,
      failedAttempts: 0,
      lastLoginAt: now,
      createdAt: daysOffsetISO(-180),
      updatedAt: now,
    },
    {
      id: 'padmin_billing',
      fullName: 'Kemi Afolabi',
      username: 'billingadmin',
      email: 'billing@nairatill.ng',
      phone: '+234 809 200 0002',
      role: 'billing_admin',
      passwordHash: billingHash.hash,
      passwordSalt: billingHash.salt,
      twoFactorEnabled: false,
      active: true,
      failedAttempts: 0,
      lastLoginAt: daysOffsetISO(-1),
      createdAt: daysOffsetISO(-120),
      updatedAt: now,
    },
    {
      id: 'padmin_support',
      fullName: 'Musa Garba',
      username: 'supportadmin',
      email: 'support@nairatill.ng',
      phone: '+234 812 300 0003',
      role: 'support_admin',
      passwordHash: supportHash.hash,
      passwordSalt: supportHash.salt,
      twoFactorEnabled: false,
      active: true,
      failedAttempts: 0,
      lastLoginAt: daysOffsetISO(-2),
      createdAt: daysOffsetISO(-90),
      updatedAt: now,
    },
  ];

  // Sample additional businesses so the SaaS dashboard immediately reflects multi-tenant analytics
  const sampleTenants: Array<{
    meta: BusinessTenantMeta;
    planId: string;
    status: BusinessSubscription['status'];
    interval: BusinessSubscription['billingInterval'];
    startOffset: number;
    endOffset: number;
    provider: SubscriptionPayment['provider'];
    payStatus: SubscriptionPayment['status'];
    payMethod: string;
  }> = [
    {
      meta: {
        id: 'tenant_victoria',
        businessName: 'Victoria Island Fresh Mart',
        ownerName: 'Damilola Fashola',
        ownerEmail: 'damilola@vifresh.ng',
        ownerPhone: '+234 803 884 1102',
        address: '22 Adeola Odeku St, Victoria Island, Lagos',
        businessType: 'Supermarket',
        accountStatus: 'active',
        employeeCount: 14,
        productCount: 420,
        customerCount: 380,
        transactionCount: 1940,
        totalSalesVolume: 18450000,
        lastLoginAt: daysOffsetISO(0),
        lastActivityAt: daysOffsetISO(0),
        isDemoData: true,
        registeredAt: daysOffsetISO(-140),
        updatedAt: now,
      },
      planId: 'plan_enterprise',
      status: 'active',
      interval: 'annual',
      startOffset: -140,
      endOffset: 225,
      provider: 'paystack',
      payStatus: 'successful',
      payMethod: 'card',
    },
    {
      meta: {
        id: 'tenant_abuja_med',
        businessName: 'Zuma Care Pharmacy & Mart',
        ownerName: 'Hauwa Sani',
        ownerEmail: 'hauwa@zumacare.ng',
        ownerPhone: '+234 806 219 4480',
        address: '15 Adetokunbo Ademola Cres, Wuse II, Abuja',
        businessType: 'Pharmacy & Retail',
        accountStatus: 'active',
        employeeCount: 8,
        productCount: 680,
        customerCount: 215,
        transactionCount: 870,
        totalSalesVolume: 7620000,
        lastLoginAt: daysOffsetISO(-1),
        lastActivityAt: daysOffsetISO(-1),
        isDemoData: true,
        registeredAt: daysOffsetISO(-72),
        updatedAt: now,
      },
      planId: 'plan_pro',
      status: 'active',
      interval: 'monthly',
      startOffset: -12,
      endOffset: 18,
      provider: 'flutterwave',
      payStatus: 'successful',
      payMethod: 'bank_transfer',
    },
    {
      meta: {
        id: 'tenant_ph_electro',
        businessName: 'Garden City Home Essentials',
        ownerName: 'Chukwuemeka Obi',
        ownerEmail: 'emeka@gardencityhome.ng',
        ownerPhone: '+234 814 552 9031',
        address: '89 Aba Road, Port Harcourt, Rivers',
        businessType: 'Household Goods',
        accountStatus: 'active',
        employeeCount: 3,
        productCount: 112,
        customerCount: 64,
        transactionCount: 240,
        totalSalesVolume: 2190000,
        lastLoginAt: daysOffsetISO(-1),
        lastActivityAt: daysOffsetISO(-1),
        isDemoData: true,
        registeredAt: daysOffsetISO(-9),
        updatedAt: now,
      },
      planId: 'plan_pro',
      status: 'trial',
      interval: 'monthly',
      startOffset: -9,
      endOffset: 5,
      provider: 'complimentary',
      payStatus: 'successful',
      payMethod: 'manual',
    },
    {
      meta: {
        id: 'tenant_kano_bulk',
        businessName: 'Sabon Gari Provisions Hub',
        ownerName: 'Yusuf Abdullahi',
        ownerEmail: 'yusuf@sgprovisions.ng',
        ownerPhone: '+234 802 901 3345',
        address: '44 Bello Road, Kano',
        businessType: 'Wholesale & Retail',
        accountStatus: 'active',
        employeeCount: 6,
        productCount: 230,
        customerCount: 95,
        transactionCount: 412,
        totalSalesVolume: 4850000,
        lastLoginAt: daysOffsetISO(-5),
        lastActivityAt: daysOffsetISO(-5),
        isDemoData: true,
        registeredAt: daysOffsetISO(-65),
        updatedAt: now,
      },
      planId: 'plan_starter',
      status: 'past_due',
      interval: 'monthly',
      startOffset: -35,
      endOffset: -5,
      provider: 'paystack',
      payStatus: 'failed',
      payMethod: 'card',
    },
    {
      meta: {
        id: 'tenant_ibadan_mini',
        businessName: 'Bodija Express Minimart',
        ownerName: 'Toluwalope Akintola',
        ownerEmail: 'tolu@bodijaexpress.ng',
        ownerPhone: '+234 818 667 0144',
        address: '9 Awolowo Ave, Bodija, Ibadan',
        businessType: 'Minimart',
        accountStatus: 'suspended',
        suspensionReason: 'Unresolved billing chargeback under review',
        employeeCount: 2,
        productCount: 48,
        customerCount: 31,
        transactionCount: 96,
        totalSalesVolume: 620000,
        lastLoginAt: daysOffsetISO(-18),
        lastActivityAt: daysOffsetISO(-18),
        isDemoData: true,
        registeredAt: daysOffsetISO(-95),
        updatedAt: now,
      },
      planId: 'plan_starter',
      status: 'suspended',
      interval: 'monthly',
      startOffset: -65,
      endOffset: -35,
      provider: 'flutterwave',
      payStatus: 'failed',
      payMethod: 'bank_transfer',
    },
  ];

  const db = await openPosDb();
  const tx = db.transaction(
    [
      'platform_admins',
      'business_tenants',
      'business_subscriptions',
      'subscription_history',
      'subscription_payments',
      'subscription_invoices',
      'platform_announcements',
      'support_tickets',
      'platform_audit_logs',
      'platform_login_events',
    ],
    'readwrite',
  );

  for (const a of admins) tx.objectStore('platform_admins').put(a);

  let invSeq = 2001;
  for (const t of sampleTenants) {
    const plan = planMap.get(t.planId)!;
    const price =
      t.interval === 'annual'
        ? plan.annualPrice
        : t.interval === 'quarterly'
          ? plan.quarterlyPrice
          : plan.monthlyPrice;
    const subId = `sub_${t.meta.id}`;
    const sub: BusinessSubscription = {
      id: subId,
      shopId: t.meta.id,
      businessName: t.meta.businessName,
      planId: plan.id,
      planVersionId: `planver_${plan.id}_v1`,
      planName: plan.name,
      billingInterval: t.interval,
      status: t.status,
      amount: t.status === 'trial' ? 0 : price,
      currencyCode: 'NGN',
      isTrial: t.status === 'trial',
      isComplimentary: false,
      trialStartsAt: t.status === 'trial' ? daysOffsetISO(t.startOffset) : undefined,
      trialEndsAt: t.status === 'trial' ? daysOffsetISO(t.endOffset) : undefined,
      startsAt: daysOffsetISO(t.startOffset),
      expiresAt: daysOffsetISO(t.endOffset),
      renewsAt: t.status === 'active' ? daysOffsetISO(t.endOffset) : undefined,
      graceEndsAt: t.status === 'past_due' ? daysOffsetISO(2) : undefined,
      autoRenew: t.status === 'active',
      termsSnapshot: {
        maxEmployees: plan.maxEmployees,
        maxBranches: plan.maxBranches,
        maxProducts: plan.maxProducts,
        maxMonthlyTransactions: plan.maxMonthlyTransactions,
        features: { ...plan.features },
      },
      createdAt: t.meta.registeredAt,
      updatedAt: now,
    };

    tx.objectStore('business_tenants').put(t.meta);
    tx.objectStore('business_subscriptions').put(sub);

    tx.objectStore('subscription_history').put({
      id: generateId('subh'),
      subscriptionId: subId,
      shopId: t.meta.id,
      businessName: t.meta.businessName,
      action: t.status === 'trial' ? 'trial_started' : 'activated',
      newPlanName: plan.name,
      newStatus: t.status,
      amount: t.status === 'trial' ? 0 : price,
      reason: t.status === 'trial' ? '14-day onboarding trial started' : 'Initial subscription activation',
      performedById: 'padmin_owner',
      performedByName: 'System',
      createdAt: daysOffsetISO(t.startOffset),
    } satisfies SubscriptionHistoryEntry);

    if (t.status !== 'trial') {
      const tax = Math.round(price - price / 1.075);
      const invId = `inv_${invSeq}`;
      const ref = `${t.provider === 'paystack' ? 'PSK' : 'FLW'}-${100000 + invSeq}`;

      tx.objectStore('subscription_invoices').put({
        id: invId,
        invoiceNumber: `NT-INV-${invSeq++}`,
        shopId: t.meta.id,
        businessName: t.meta.businessName,
        ownerName: t.meta.ownerName,
        billingAddress: t.meta.address,
        subscriptionId: subId,
        planName: plan.name,
        billingInterval: t.interval,
        periodStart: daysOffsetISO(t.startOffset),
        periodEnd: daysOffsetISO(t.endOffset),
        amount: price - tax,
        discountAmount: 0,
        taxAmount: tax,
        totalAmount: price,
        currencyCode: 'NGN',
        status: t.payStatus === 'successful' ? 'paid' : 'failed',
        paymentReference: ref,
        issueDate: daysOffsetISO(t.startOffset),
        dueDate: daysOffsetISO(t.startOffset + 7),
        createdAt: daysOffsetISO(t.startOffset),
      } satisfies SubscriptionInvoice);

      tx.objectStore('subscription_payments').put({
        id: generateId('subpay'),
        reference: ref,
        idempotencyKey: `idem-${ref}`,
        shopId: t.meta.id,
        businessName: t.meta.businessName,
        customerName: t.meta.ownerName,
        subscriptionId: subId,
        planId: plan.id,
        planName: plan.name,
        billingInterval: t.interval,
        amount: price - tax,
        discountAmount: 0,
        taxAmount: tax,
        totalPaid: price,
        currencyCode: 'NGN',
        provider: t.provider,
        paymentMethod: t.payMethod,
        status: t.payStatus,
        verifiedOnServer: t.payStatus === 'successful',
        invoiceId: invId,
        failureReason: t.payStatus === 'failed' ? 'Insufficient funds / issuer declined' : undefined,
        refundedAmount: 0,
        paidAt: t.payStatus === 'successful' ? daysOffsetISO(t.startOffset) : undefined,
        createdAt: daysOffsetISO(t.startOffset),
      } satisfies SubscriptionPayment);
    }
  }

  // Announcements
  const announcements: PlatformAnnouncement[] = [
    {
      id: 'ann_1',
      title: 'Thermal Receipt Printing Upgrade Live',
      message: 'All stores can now toggle seamlessly between 58mm, 80mm, and standard A4 printable receipts directly from POS checkout and Sales History.',
      type: 'new_feature',
      targetScope: 'all',
      status: 'published',
      publishedAt: daysOffsetISO(-3),
      createdBy: admins[0].fullName,
      createdAt: daysOffsetISO(-3),
      updatedAt: daysOffsetISO(-3),
    },
    {
      id: 'ann_2',
      title: 'Scheduled Billing Maintenance Window',
      message: 'Card payment webhooks may experience a 5-minute delay this Sunday between 02:00 and 02:30 WAT. POS checkout remains completely unaffected offline.',
      type: 'maintenance',
      targetScope: 'all',
      status: 'scheduled',
      scheduledFor: daysOffsetISO(4),
      createdBy: admins[0].fullName,
      createdAt: daysOffsetISO(-1),
      updatedAt: daysOffsetISO(-1),
    },
  ];
  for (const a of announcements) tx.objectStore('platform_announcements').put(a);

  // Support Tickets
  const tickets: SupportTicket[] = [
    {
      id: 'tkt_1',
      ticketNumber: 'SUP-401',
      shopId: 'tenant_kano_bulk',
      businessName: 'Sabon Gari Provisions Hub',
      requesterName: 'Yusuf Abdullahi',
      requesterEmail: 'yusuf@sgprovisions.ng',
      subject: 'Need help updating debit card for monthly renewal',
      category: 'billing',
      priority: 'high',
      status: 'open',
      replies: [
        {
          id: 'rep_1',
          authorName: 'Yusuf Abdullahi',
          authorType: 'business',
          message: 'Our corporate card expired yesterday. Can we get 3 extra grace days while switching to bank transfer?',
          createdAt: daysOffsetISO(-1),
        },
      ],
      assignedAdminId: 'padmin_billing',
      assignedAdminName: 'Kemi Afolabi',
      createdAt: daysOffsetISO(-1),
      updatedAt: daysOffsetISO(-1),
    },
    {
      id: 'tkt_2',
      ticketNumber: 'SUP-402',
      shopId: 'tenant_ph_electro',
      businessName: 'Garden City Home Essentials',
      requesterName: 'Chukwuemeka Obi',
      requesterEmail: 'emeka@gardencityhome.ng',
      subject: 'Question about importing 120 products via CSV',
      category: 'technical',
      priority: 'medium',
      status: 'in_progress',
      replies: [
        {
          id: 'rep_2',
          authorName: 'Chukwuemeka Obi',
          authorType: 'business',
          message: 'Which column header should I use for carton barcodes?',
          createdAt: daysOffsetISO(-2),
        },
        {
          id: 'rep_3',
          authorName: 'Musa Garba',
          authorType: 'admin',
          message: 'Use the base Barcode column for single items, then add carton conversions inside the product edit view.',
          createdAt: daysOffsetISO(-1),
        },
      ],
      assignedAdminId: 'padmin_support',
      assignedAdminName: 'Musa Garba',
      createdAt: daysOffsetISO(-2),
      updatedAt: daysOffsetISO(-1),
    },
  ];
  for (const t of tickets) tx.objectStore('support_tickets').put(t);

  // Initial audit & login logs
  tx.objectStore('platform_audit_logs').put({
    id: generateId('paud'),
    correlationId: generateId('cor'),
    adminId: admins[0].id,
    adminName: admins[0].fullName,
    adminRole: admins[0].role,
    action: 'platform.initialized',
    targetEntity: 'platform',
    targetId: 'platform_main',
    reason: 'Loaded sample multi-tenant SaaS records for administrative preview',
    ipLabel: 'local-device',
    createdAt: now,
  } satisfies PlatformAuditLog);

  tx.objectStore('platform_login_events').put({
    id: generateId('plog'),
    identifier: 'superadmin@nairatill.ng',
    adminId: admins[0].id,
    adminName: admins[0].fullName,
    success: true,
    reason: 'Verified credentials',
    deviceLabel: 'Admin Console Browser',
    ipLabel: 'local-device',
    createdAt: now,
  } satisfies PlatformLoginEvent);

  await txComplete(tx);
  return admins[0];
}
