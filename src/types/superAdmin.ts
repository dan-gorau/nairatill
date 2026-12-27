export type PlatformAdminRole =
  | 'platform_owner'
  | 'platform_admin'
  | 'billing_admin'
  | 'support_admin'
  | 'read_only_admin';

export type AdminPermission =
  | 'admin.overview.view'
  | 'admin.businesses.view'
  | 'admin.businesses.manage'
  | 'admin.businesses.suspend'
  | 'admin.users.view'
  | 'admin.users.manage'
  | 'admin.plans.view'
  | 'admin.plans.manage'
  | 'admin.subscriptions.view'
  | 'admin.subscriptions.manage'
  | 'admin.subscriptions.grant_free'
  | 'admin.payments.view'
  | 'admin.payments.verify'
  | 'admin.payments.refund'
  | 'admin.invoices.view'
  | 'admin.trials.view'
  | 'admin.trials.manage'
  | 'admin.revenue.view'
  | 'admin.announcements.view'
  | 'admin.announcements.manage'
  | 'admin.support.view'
  | 'admin.support.manage'
  | 'admin.audit.view'
  | 'admin.admins.view'
  | 'admin.admins.manage'
  | 'admin.settings.view'
  | 'admin.settings.manage';

export type SubscriptionStatus =
  | 'free'
  | 'trial'
  | 'active'
  | 'pending_payment'
  | 'past_due'
  | 'expired'
  | 'cancelled'
  | 'suspended';

export type BillingInterval = 'monthly' | 'quarterly' | 'annual';

export type PaymentProvider = 'paystack' | 'flutterwave' | 'manual_bank' | 'complimentary';

export type SubscriptionPaymentStatus = 'successful' | 'pending' | 'failed' | 'refunded';

export type ExpiredPolicy = 'grace_period' | 'read_only' | 'restricted' | 'suspended';

export type AdminPageId =
  | 'overview'
  | 'businesses'
  | 'business_detail'
  | 'users'
  | 'plans'
  | 'subscriptions'
  | 'payments'
  | 'invoices'
  | 'trials'
  | 'revenue'
  | 'announcements'
  | 'support'
  | 'audit_logs'
  | 'admins'
  | 'settings';

export interface PlatformAdmin {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: PlatformAdminRole;
  passwordHash: string;
  passwordSalt: string;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  active: boolean;
  failedAttempts: number;
  lockedUntil?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicPlatformAdmin = Omit<
  PlatformAdmin,
  'passwordHash' | 'passwordSalt' | 'twoFactorSecret'
>;

export interface PlatformAdminSession {
  id: string;
  adminId: string;
  adminName: string;
  adminRole: PlatformAdminRole;
  deviceLabel: string;
  ipLabel: string;
  startedAt: string;
  expiresAt: string;
  active: boolean;
  endedAt?: string;
}

export interface PlatformLoginEvent {
  id: string;
  identifier: string;
  adminId?: string;
  adminName?: string;
  success: boolean;
  reason: string;
  deviceLabel: string;
  ipLabel: string;
  createdAt: string;
}

export interface PlanFeatures {
  pos: boolean;
  inventory: boolean;
  basicReports: boolean;
  expenses: boolean;
  purchases: boolean;
  customers: boolean;
  suppliers: boolean;
  advancedReports: boolean;
  financialReports: boolean;
  multiPayment: boolean;
  multiBranch: boolean;
  advancedPermissions: boolean;
  prioritySupport: boolean;
  offlineSync: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  code: string;
  description: string;
  monthlyPrice: number;
  quarterlyPrice: number;
  annualPrice: number;
  trialDurationDays: number;
  maxEmployees: number; // -1 for unlimited
  maxBranches: number;
  maxProducts: number; // -1 for unlimited
  maxMonthlyTransactions: number; // -1 for unlimited
  storageAllowanceMb: number;
  features: PlanFeatures;
  active: boolean;
  displayOrder: number;
  featured: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlanVersion {
  id: string;
  planId: string;
  version: number;
  planName: string;
  monthlyPrice: number;
  quarterlyPrice: number;
  annualPrice: number;
  maxEmployees: number;
  maxBranches: number;
  maxProducts: number;
  maxMonthlyTransactions: number;
  storageAllowanceMb: number;
  features: PlanFeatures;
  createdBy: string;
  createdAt: string;
}

export interface BusinessTenantMeta {
  id: string; // matches shop.id
  businessName: string;
  logoUrl?: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  address: string;
  businessType: string;
  accountStatus: 'active' | 'suspended';
  suspensionReason?: string;
  employeeCount: number;
  productCount: number;
  customerCount: number;
  transactionCount: number;
  totalSalesVolume: number;
  lastLoginAt?: string;
  lastActivityAt?: string;
  isDemoData: boolean;
  registeredAt: string;
  updatedAt: string;
}

export interface BusinessSubscription {
  id: string;
  shopId: string;
  businessName: string;
  planId: string;
  planVersionId: string;
  planName: string;
  billingInterval: BillingInterval;
  status: SubscriptionStatus;
  amount: number; // locked-in billing amount from plan version
  currencyCode: string;
  isTrial: boolean;
  isComplimentary: boolean;
  complimentaryReason?: string;
  trialStartsAt?: string;
  trialEndsAt?: string;
  startsAt: string;
  expiresAt: string;
  renewsAt?: string;
  graceEndsAt?: string;
  autoRenew: boolean;
  cancelledAt?: string;
  cancelReason?: string;
  termsSnapshot: {
    maxEmployees: number;
    maxBranches: number;
    maxProducts: number;
    maxMonthlyTransactions: number;
    features: PlanFeatures;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionHistoryEntry {
  id: string;
  subscriptionId: string;
  shopId: string;
  businessName: string;
  action:
    | 'created'
    | 'trial_started'
    | 'trial_extended'
    | 'upgraded'
    | 'downgraded'
    | 'renewed'
    | 'extended'
    | 'free_grant'
    | 'activated'
    | 'cancelled'
    | 'suspended'
    | 'expired'
    | 'plan_changed';
  previousPlanName?: string;
  newPlanName: string;
  previousStatus?: SubscriptionStatus;
  newStatus: SubscriptionStatus;
  amount: number;
  reason: string;
  performedById: string;
  performedByName: string;
  createdAt: string;
}

export interface SubscriptionPayment {
  id: string;
  reference: string;
  idempotencyKey: string; // prevents duplicate webhook processing
  shopId: string;
  businessName: string;
  customerName: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  billingInterval: BillingInterval;
  amount: number;
  discountAmount: number;
  taxAmount: number;
  totalPaid: number;
  currencyCode: string;
  provider: PaymentProvider;
  paymentMethod: string; // card, bank_transfer, ussd, manual
  status: SubscriptionPaymentStatus;
  verifiedOnServer: boolean;
  invoiceId?: string;
  failureReason?: string;
  refundedAmount: number;
  paidAt?: string;
  createdAt: string;
}

export interface SubscriptionInvoice {
  id: string;
  invoiceNumber: string;
  shopId: string;
  businessName: string;
  ownerName: string;
  billingAddress: string;
  subscriptionId: string;
  planName: string;
  billingInterval: BillingInterval;
  periodStart: string;
  periodEnd: string;
  amount: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  currencyCode: string;
  status: 'paid' | 'pending' | 'failed' | 'refunded' | 'void';
  paymentReference?: string;
  issueDate: string;
  dueDate: string;
  createdAt: string;
}

export interface SubscriptionRefund {
  id: string;
  paymentId: string;
  paymentReference: string;
  shopId: string;
  businessName: string;
  amount: number;
  currencyCode: string;
  provider: PaymentProvider;
  reason: string;
  processedById: string;
  processedByName: string;
  createdAt: string;
}

export interface PlatformSettings {
  id: string; // 'platform_main'
  platformName: string;
  platformDescription: string;
  contactEmail: string;
  supportPhone: string;
  websiteUrl: string;
  defaultCurrencySymbol: string;
  defaultCurrencyCode: string;
  timeZone: string;
  // Registration
  registrationEnabled: boolean;
  requireEmailVerification: boolean;
  requireBusinessVerification: boolean;
  defaultBusinessStatus: 'active' | 'suspended';
  defaultPlanId: string;
  defaultTrialDays: number;
  // Subscriptions
  subscriptionsEnabled: boolean;
  freeTrialsEnabled: boolean;
  defaultGracePeriodDays: number;
  autoRenewEnabled: boolean;
  allowCancellation: boolean;
  expiredPolicy: ExpiredPolicy;
  // Billing
  activeProvider: PaymentProvider;
  paystackPublicConfigured: boolean;
  flutterwavePublicConfigured: boolean;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  platformTaxRatePercent: number;
  requireBackendWebhookVerification: boolean;
  // Notifications
  emailNotificationsEnabled: boolean;
  trialReminderDaysBefore: number;
  renewalReminderDaysBefore: number;
  failedPaymentAlerts: boolean;
  suspensionAlerts: boolean;
  updatedAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  message: string;
  type:
    | 'general'
    | 'maintenance'
    | 'new_feature'
    | 'subscription'
    | 'security'
    | 'payment';
  targetScope: 'all' | 'selected' | 'plan';
  targetShopIds?: string[];
  targetPlanId?: string;
  status: 'draft' | 'scheduled' | 'published';
  scheduledFor?: string;
  publishedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  shopId: string;
  businessName: string;
  requesterName: string;
  requesterEmail: string;
  subject: string;
  category: 'billing' | 'technical' | 'account' | 'feature_request';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  replies: Array<{
    id: string;
    authorName: string;
    authorType: 'admin' | 'business';
    message: string;
    createdAt: string;
  }>;
  assignedAdminId?: string;
  assignedAdminName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAuditLog {
  id: string;
  correlationId: string;
  adminId: string;
  adminName: string;
  adminRole: PlatformAdminRole;
  action: string;
  targetEntity: string;
  targetId: string;
  previousState?: string;
  newState?: string;
  reason: string;
  ipLabel: string;
  createdAt: string;
}
