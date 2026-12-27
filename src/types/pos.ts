export type UserRole = 'owner' | 'manager' | 'cashier';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'pos_terminal' | 'credit' | 'other';

export type ProductStatus = 'active' | 'archived';

export type PurchaseStatus = 'draft' | 'ordered' | 'partially_received' | 'received' | 'cancelled';

export type InventoryMovementType =
  | 'sale'
  | 'purchase_receive'
  | 'purchase_cancel'
  | 'adjustment_add'
  | 'adjustment_remove'
  | 'damaged'
  | 'expired'
  | 'lost'
  | 'return_restock'
  | 'return_damaged'
  | 'return_expired'
  | 'opening_stock'
  | 'transfer_in'
  | 'transfer_out';

export type ReturnReason =
  | 'damaged'
  | 'wrong_product'
  | 'expired'
  | 'customer_changed_mind'
  | 'other';

export type ReturnDisposition = 'restock' | 'damaged' | 'expired';

export type SyncStatus = 'synced' | 'pending_sync' | 'sync_conflict';

export type NotificationType =
  | 'low_stock'
  | 'out_of_stock'
  | 'expiring_soon'
  | 'expired'
  | 'high_expense'
  | 'large_discount'
  | 'cash_shortage'
  | 'pending_purchase'
  | 'customer_debt'
  | 'supplier_due';

export type Permission =
  | 'dashboard.view'
  | 'dashboard.view_profits'
  | 'pos.sell'
  | 'pos.discount'
  | 'pos.large_discount'
  | 'pos.credit_sale'
  | 'sales.view'
  | 'sales.view_all'
  | 'sales.reprint'
  | 'products.view'
  | 'products.manage'
  | 'products.view_cost'
  | 'products.archive'
  | 'inventory.view'
  | 'inventory.adjust'
  | 'purchases.view'
  | 'purchases.manage'
  | 'suppliers.view'
  | 'suppliers.manage'
  | 'customers.view'
  | 'customers.manage'
  | 'customers.payment'
  | 'expenses.view'
  | 'expenses.create'
  | 'expenses.edit'
  | 'expenses.void'
  | 'returns.view'
  | 'returns.process'
  | 'finance.view'
  | 'reports.view'
  | 'reports.view_profits'
  | 'shifts.manage'
  | 'users.manage'
  | 'settings.manage'
  | 'audit.view'
  | 'data.manage';

export interface Shop {
  id: string;
  name: string;
  branchId: string;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  shopId: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  isMain: boolean;
  active: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  shopId: string;
  branchId: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: UserRole;
  passwordHash: string;
  passwordSalt: string;
  avatarUrl?: string;
  active: boolean;
  canAuthorizeReturns: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserProfile, 'passwordHash' | 'passwordSalt'>;

export interface Category {
  id: string;
  shopId: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface Brand {
  id: string;
  shopId: string;
  name: string;
  createdAt: string;
}

export interface ProductUnitConversion {
  id: string;
  productId: string;
  unitName: string; // e.g., "Carton", "Pack", "Bag"
  conversionFactor: number; // how many base units (e.g., 12 pieces per carton)
  sellingPrice: number;
  wholesalePrice?: number;
  barcode?: string;
}

export interface Product {
  id: string;
  shopId: string;
  branchId: string;
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  brandId?: string;
  supplierId?: string;
  description: string;
  imageUrl?: string;
  baseUnit: string; // Piece, Kilogram, Litre, Meter, Pack, Carton
  purchaseCost: number; // cost per base unit
  sellingPrice: number; // selling price per base unit
  wholesalePrice?: number;
  stockQuantity: number; // stored in base units (decimal safe)
  minStockLevel: number;
  expiryDate?: string; // YYYY-MM-DD
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  businessInfo: string;
  outstandingBalance: number;
  totalPurchased: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  shopId: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  customerType: 'retail' | 'wholesale' | 'vip';
  creditLimit: number;
  totalPurchases: number;
  outstandingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface SalePayment {
  id: string;
  saleId: string;
  method: PaymentMethod;
  amount: number;
  reference?: string;
  createdAt: string;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  sku: string;
  unitName: string;
  conversionFactor: number;
  quantity: number; // sold in selected unit
  baseQuantity: number; // quantity * conversionFactor
  unitPrice: number;
  unitCost: number; // cost per selected unit (baseCost * conversionFactor)
  discount: number;
  lineTotal: number; // before tax allocation
  returnedQuantity: number; // in selected unit
}

export interface Sale {
  id: string;
  shopId: string;
  branchId: string;
  receiptNumber: string;
  clientTxId: string; // Idempotency key for safe offline sync
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName?: string;
  shiftId?: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  taxInclusive: boolean;
  totalAmount: number;
  cogsTotal: number;
  amountPaid: number;
  changeGiven: number;
  balanceDue: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid' | 'refunded' | 'partially_refunded';
  primaryPaymentMethod: PaymentMethod | 'split';
  refundedTotal: number;
  notes?: string;
  syncStatus: SyncStatus;
  createdOffline: boolean;
  syncedAt?: string;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  sku: string;
  unitName: string;
  conversionFactor: number;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  supplierId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  recordedBy: string;
  createdAt: string;
}

export interface Purchase {
  id: string;
  shopId: string;
  branchId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseStatus;
  subtotal: number;
  discountAmount: number;
  additionalCosts: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  expectedDate?: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategory {
  id: string;
  shopId: string;
  name: string;
  isDefault: boolean;
}

export interface Expense {
  id: string;
  shopId: string;
  branchId: string;
  title: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  description: string;
  receiptImageUrl?: string;
  isRecurring: boolean;
  recurringInterval?: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  approvalStatus: 'approved' | 'pending' | 'voided';
  voidReason?: string;
  recordedById: string;
  recordedByName: string;
  shiftId?: string;
  editHistory: Array<{
    at: string;
    by: string;
    note: string;
    previousAmount: number;
    newAmount: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  shopId: string;
  branchId: string;
  productId: string;
  productName: string;
  sku: string;
  movementType: InventoryMovementType;
  quantityChange: number; // positive = in, negative = out (in base units)
  previousStock: number;
  newStock: number;
  referenceType: 'sale' | 'purchase' | 'adjustment' | 'return' | 'product';
  referenceId: string;
  referenceLabel: string;
  userId: string;
  userName: string;
  reason: string;
  createdAt: string;
}

export interface StockAdjustment {
  id: string;
  shopId: string;
  branchId: string;
  productId: string;
  productName: string;
  type: 'add' | 'remove' | 'damaged' | 'expired' | 'lost';
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface SalesReturnItem {
  id: string;
  returnId: string;
  saleItemId: string;
  productId: string;
  productName: string;
  unitName: string;
  conversionFactor: number;
  quantity: number;
  refundAmount: number;
  costAmount: number;
  disposition: ReturnDisposition;
}

export interface SalesReturn {
  id: string;
  shopId: string;
  branchId: string;
  returnNumber: string;
  saleId: string;
  receiptNumber: string;
  customerId?: string;
  customerName?: string;
  reason: ReturnReason;
  reasonNotes: string;
  totalRefund: number;
  refundMethod: PaymentMethod;
  approvedById: string;
  approvedByName: string;
  shiftId?: string;
  createdAt: string;
}

export interface CustomerPayment {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  saleId?: string;
  receiptNumber?: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  recordedById: string;
  recordedByName: string;
  shiftId?: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  shopId: string;
  supplierId: string;
  supplierName: string;
  purchaseId?: string;
  purchaseNumber?: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
}

export interface CashRegister {
  id: string;
  shopId: string;
  branchId: string;
  name: string;
  active: boolean;
}

export interface CashRegisterShift {
  id: string;
  shopId: string;
  branchId: string;
  registerId: string;
  registerName: string;
  openedById: string;
  openedByName: string;
  closedById?: string;
  closedByName?: string;
  status: 'open' | 'closed';
  openingCash: number;
  cashSales: number;
  customerCashPayments: number;
  cashDeposits: number;
  cashExpenses: number;
  cashRefunds: number;
  cashWithdrawals: number;
  expectedCash: number;
  actualClosingCash?: number;
  discrepancy?: number; // actual - expected
  notes?: string;
  openedAt: string;
  closedAt?: string;
}

export interface CashMovement {
  id: string;
  shopId: string;
  shiftId: string;
  type: 'opening' | 'sale' | 'customer_payment' | 'deposit' | 'expense' | 'refund' | 'withdrawal';
  amount: number; // positive = inflow, negative = outflow
  referenceLabel: string;
  description: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  shopId: string;
  type: NotificationType;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  shopId: string;
  branchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  details?: string;
  createdAt: string;
}

export interface ShopSettings {
  id: string;
  shopId: string;
  shopName: string;
  tagline: string;
  logoUrl?: string;
  address: string;
  phone: string;
  email: string;
  currencySymbol: string;
  currencyCode: string;
  timeZone: string;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  receiptPrefix: string;
  nextReceiptNumber: number;
  nextPurchaseNumber: number;
  nextReturnNumber: number;
  receiptFooter: string;
  thermalPaperWidth: '58' | '80';
  defaultTaxRate: number; // e.g., 7.5 for Nigeria VAT (configurable, default 0 or 7.5)
  taxInclusive: boolean;
  defaultUnit: string;
  defaultLowStockThreshold: number;
  allowNegativeStock: boolean;
  allowCreditSales: boolean;
  maxCashierDiscountPercent: number;
  largeDiscountAlertPercent: number;
  highExpenseAlertAmount: number;
  expiryWarningDays: number;
  enabledPaymentMethods: PaymentMethod[];
  operatingHours: string;
  updatedAt: string;
}

export interface OfflineSyncItem {
  id: string;
  clientTxId: string;
  entityType: 'sale';
  saleId: string;
  receiptNumber: string;
  totalAmount: number;
  status: 'pending' | 'synced' | 'conflict';
  conflictReason?: string;
  attempts: number;
  createdAt: string;
  syncedAt?: string;
}

export interface AppRouteState {
  page: PageId;
  entityId?: string;
}

export type PageId =
  | 'dashboard'
  | 'pos'
  | 'sales'
  | 'sale_detail'
  | 'products'
  | 'product_new'
  | 'product_edit'
  | 'categories'
  | 'inventory'
  | 'stock_adjustment'
  | 'stock_movements'
  | 'purchases'
  | 'purchase_new'
  | 'suppliers'
  | 'supplier_detail'
  | 'customers'
  | 'customer_detail'
  | 'expenses'
  | 'expense_new'
  | 'returns'
  | 'finance'
  | 'reports'
  | 'employees'
  | 'notifications'
  | 'shifts'
  | 'settings'
  | 'profile'
  | 'billing'
  | 'audit_logs';
