import { generateId, hashPassword, verifyPassword } from '../lib/crypto.ts';
import { addMoney, calculateCartTotals, mulMoney, round2, subMoney, toISODateLocal } from '../lib/money.ts';
import { hasPermission, requirePermission } from '../lib/permissions.ts';
import { checkLimitEntitlement } from '../lib/adminPermissions.ts';
import type { BusinessSubscription } from '../types/superAdmin.ts';
import type {
  AppNotification,
  AuditLog,
  Brand,
  CashMovement,
  CashRegisterShift,
  Category,
  Customer,
  CustomerPayment,
  Expense,
  ExpenseCategory,
  InventoryMovement,
  OfflineSyncItem,
  PaymentMethod,
  Product,
  ProductUnitConversion,
  PublicUser,
  Purchase,
  PurchaseItem,
  PurchasePayment,
  ReturnDisposition,
  ReturnReason,
  Sale,
  SaleItem,
  SalePayment,
  SalesReturn,
  SalesReturnItem,
  Shop,
  ShopSettings,
  StockAdjustment,
  Supplier,
  SupplierPayment,
  UserProfile,
  UserRole,
} from '../types/pos.ts';
import { clearAllStores, getAll, getById, getByIndex, openPosDb, putRecord, reqToPromise, STORES, txComplete } from './indexedDb.ts';
import { createDefaultShopRecords, seedDemoStore } from './seed.ts';

export function toPublicUser(u: UserProfile): PublicUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...rest } = u;
  return rest;
}

export async function getBootstrapState(): Promise<{
  initialized: boolean;
  shop: Shop | null;
  settings: ShopSettings | null;
  userCount: number;
}> {
  const shops = await getAll<Shop>('shops');
  const settingsArr = await getAll<ShopSettings>('shop_settings');
  const users = await getAll<UserProfile>('profiles');
  return {
    initialized: shops.length > 0 && users.length > 0,
    shop: shops[0] ?? null,
    settings: settingsArr[0] ?? null,
    userCount: users.length,
  };
}

export async function initializeNewShop(params: {
  shopName: string;
  ownerName: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerPassword: string;
}): Promise<PublicUser> {
  const existing = await getAll<UserProfile>('profiles');
  if (existing.length > 0) {
    throw new Error('Shop is already initialized. Please sign in.');
  }
  const { owner } = await createDefaultShopRecords({ ...params, isDemoData: false });
  await appendAuditLog(toPublicUser(owner), 'shop.initialized', 'shop', owner.shopId, `Created shop "${params.shopName}"`);
  return toPublicUser(owner);
}

export async function loadDemoShop(): Promise<PublicUser> {
  await seedDemoStore();
  const owner = await getById<UserProfile>('profiles', 'user_owner');
  if (!owner) throw new Error('Failed to load sample store.');
  return toPublicUser(owner);
}

export async function authenticateUser(identifier: string, password: string): Promise<PublicUser> {
  const idLower = identifier.trim().toLowerCase();
  const users = await getAll<UserProfile>('profiles');
  const found = users.find((u) => u.email.toLowerCase() === idLower || u.username.toLowerCase() === idLower);
  if (!found) throw new Error('Invalid email/username or password.');
  if (!found.active) throw new Error('This account has been deactivated. Contact the shop owner.');
  const valid = await verifyPassword(password, found.passwordHash, found.passwordSalt);
  if (!valid) throw new Error('Invalid email/username or password.');
  found.lastLoginAt = new Date().toISOString();
  found.updatedAt = found.lastLoginAt;
  await putRecord('profiles', found);
  const pub = toPublicUser(found);
  await appendAuditLog(pub, 'auth.login', 'user', pub.id, `${pub.fullName} signed in`);
  return pub;
}

export async function demoSwitchRole(role: UserRole): Promise<PublicUser> {
  const shops = await getAll<Shop>('shops');
  if (!shops[0]?.isDemoData) {
    throw new Error('Quick role switching is only available in Sample Demo Mode.');
  }
  const users = await getAll<UserProfile>('profiles');
  const target = users.find((u) => u.role === role && u.active);
  if (!target) throw new Error('Demo user not found.');
  return toPublicUser(target);
}

export async function appendAuditLog(
  user: PublicUser,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  details?: string,
): Promise<void> {
  const log: AuditLog = {
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action,
    entityType,
    entityId,
    summary,
    details,
    createdAt: new Date().toISOString(),
  };
  await putRecord('audit_logs', log);
}

export async function pushNotification(
  shopId: string,
  type: AppNotification['type'],
  severity: AppNotification['severity'],
  title: string,
  message: string,
  entityType?: string,
  entityId?: string,
): Promise<void> {
  const existing = await getAll<AppNotification>('notifications');
  // Avoid duplicating unread identical notifications for same entity/type
  if (entityId && existing.some((n) => !n.isRead && n.type === type && n.entityId === entityId)) {
    return;
  }
  await putRecord<AppNotification>('notifications', {
    id: generateId('notif'),
    shopId,
    type,
    severity,
    title,
    message,
    entityType,
    entityId,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

// =====================================
// Complete Snapshot Loader for UI State
// =====================================
export interface StoreSnapshot {
  shop: Shop;
  settings: ShopSettings;
  users: PublicUser[];
  categories: Category[];
  brands: Brand[];
  products: Product[];
  unitConversions: ProductUnitConversion[];
  suppliers: Supplier[];
  customers: Customer[];
  sales: Sale[];
  saleItems: SaleItem[];
  salePayments: SalePayment[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  purchasePayments: PurchasePayment[];
  expenses: Expense[];
  expenseCategories: ExpenseCategory[];
  inventoryMovements: InventoryMovement[];
  stockAdjustments: StockAdjustment[];
  salesReturns: SalesReturn[];
  salesReturnItems: SalesReturnItem[];
  customerPayments: CustomerPayment[];
  supplierPayments: SupplierPayment[];
  shifts: CashRegisterShift[];
  cashMovements: CashMovement[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  offlineQueue: OfflineSyncItem[];
}

export async function loadStoreSnapshot(currentUser: PublicUser | null): Promise<StoreSnapshot | null> {
  const shops = await getAll<Shop>('shops');
  const settingsArr = await getAll<ShopSettings>('shop_settings');
  if (!shops[0] || !settingsArr[0]) return null;

  const canSeeCost = hasPermission(currentUser, 'products.view_cost');
  const canSeeAllSales = hasPermission(currentUser, 'sales.view_all');

  const [
    rawUsers,
    categories,
    brands,
    rawProducts,
    unitConversions,
    suppliers,
    customers,
    rawSales,
    rawSaleItems,
    salePayments,
    purchases,
    purchaseItems,
    purchasePayments,
    expenses,
    expenseCategories,
    inventoryMovements,
    stockAdjustments,
    salesReturns,
    salesReturnItems,
    customerPayments,
    supplierPayments,
    shifts,
    cashMovements,
    notifications,
    auditLogs,
    offlineQueue,
  ] = await Promise.all([
    getAll<UserProfile>('profiles'),
    getAll<Category>('categories'),
    getAll<Brand>('brands'),
    getAll<Product>('products'),
    getAll<ProductUnitConversion>('unit_conversions'),
    getAll<Supplier>('suppliers'),
    getAll<Customer>('customers'),
    getAll<Sale>('sales'),
    getAll<SaleItem>('sale_items'),
    getAll<SalePayment>('sale_payments'),
    getAll<Purchase>('purchases'),
    getAll<PurchaseItem>('purchase_items'),
    getAll<PurchasePayment>('purchase_payments'),
    getAll<Expense>('expenses'),
    getAll<ExpenseCategory>('expense_categories'),
    getAll<InventoryMovement>('inventory_movements'),
    getAll<StockAdjustment>('stock_adjustments'),
    getAll<SalesReturn>('sales_returns'),
    getAll<SalesReturnItem>('sales_return_items'),
    getAll<CustomerPayment>('customer_payments'),
    getAll<SupplierPayment>('supplier_payments'),
    getAll<CashRegisterShift>('cash_register_shifts'),
    getAll<CashMovement>('cash_movements'),
    getAll<AppNotification>('notifications'),
    getAll<AuditLog>('audit_logs'),
    getAll<OfflineSyncItem>('offline_sync_queue'),
  ]);

  // Enforce backend-equivalent redaction for Cashiers: no purchase costs or profit fields exposed
  const products = canSeeCost
    ? rawProducts
    : rawProducts.map((p) => ({ ...p, purchaseCost: 0 }));

  const sales = currentUser && !canSeeAllSales
    ? rawSales.filter((s) => s.cashierId === currentUser.id).map((s) => ({ ...s, cogsTotal: 0 }))
    : rawSales;

  const allowedSaleIds = new Set(sales.map((s) => s.id));
  const saleItems = rawSaleItems
    .filter((si) => !currentUser || canSeeAllSales || allowedSaleIds.has(si.saleId))
    .map((si) => (canSeeCost ? si : { ...si, unitCost: 0 }));

  return {
    shop: shops[0],
    settings: settingsArr[0],
    users: rawUsers.map(toPublicUser),
    categories: categories.sort((a, b) => a.name.localeCompare(b.name)),
    brands: brands.sort((a, b) => a.name.localeCompare(b.name)),
    products: products.sort((a, b) => a.name.localeCompare(b.name)),
    unitConversions,
    suppliers: suppliers.sort((a, b) => a.name.localeCompare(b.name)),
    customers: customers.sort((a, b) => a.fullName.localeCompare(b.fullName)),
    sales: sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    saleItems,
    salePayments,
    purchases: purchases.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    purchaseItems,
    purchasePayments,
    expenses: expenses.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    expenseCategories: expenseCategories.sort((a, b) => a.name.localeCompare(b.name)),
    inventoryMovements: inventoryMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    stockAdjustments: stockAdjustments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    salesReturns: salesReturns.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    salesReturnItems,
    customerPayments: customerPayments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    supplierPayments: supplierPayments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    shifts: shifts.sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
    cashMovements: cashMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    notifications: notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    auditLogs: auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    offlineQueue: offlineQueue.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

// =====================================
// ATOMIC POS CHECKOUT (WITH OFFLINE QUEUE)
// =====================================
export interface CheckoutItemInput {
  productId: string;
  unitName: string;
  conversionFactor: number;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export interface CheckoutPaymentInput {
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export async function completeSaleTransaction(
  user: PublicUser,
  input: {
    clientTxId: string;
    items: CheckoutItemInput[];
    orderDiscount: number;
    payments: CheckoutPaymentInput[];
    customerId?: string;
    notes?: string;
    isOffline: boolean;
  },
): Promise<Sale> {
  requirePermission(user, 'pos.sell');
  if (input.items.length === 0) {
    throw new Error('Cart is empty. Add at least one product.');
  }

  const db = await openPosDb();
  const tx = db.transaction(
    [
      'products',
      'sales',
      'sale_items',
      'sale_payments',
      'inventory_movements',
      'customers',
      'shop_settings',
      'cash_register_shifts',
      'cash_movements',
      'notifications',
      'audit_logs',
      'offline_sync_queue',
    ],
    'readwrite',
  );

  // Idempotency guard: prevent duplicate checkout submissions (crucial for offline sync)
  const existingTx = await reqToPromise(tx.objectStore('sales').index('clientTxId').get(input.clientTxId));
  if (existingTx) {
    throw new Error('This transaction has already been recorded.');
  }

  const settings = (await reqToPromise(tx.objectStore('shop_settings').get('settings_main'))) as ShopSettings;
  if (!settings) throw new Error('Shop settings not found.');

  // Load products & verify stock availability atomically inside the transaction
  const resolvedLines: Array<{
    product: Product;
    item: CheckoutItemInput;
    baseQty: number;
    unitCost: number;
  }> = [];

  for (const item of input.items) {
    if (item.quantity <= 0) throw new Error('Item quantity must be greater than zero.');
    const product = (await reqToPromise(tx.objectStore('products').get(item.productId))) as Product | undefined;
    if (!product || product.status === 'archived') {
      throw new Error('One of the products in your cart is no longer available.');
    }
    const baseQty = round2(item.quantity * item.conversionFactor);
    if (!settings.allowNegativeStock && product.stockQuantity < baseQty) {
      throw new Error(
        `Insufficient stock for "${product.name}". Available: ${product.stockQuantity} ${product.baseUnit}(s), requested: ${baseQty}.`,
      );
    }
    resolvedLines.push({
      product,
      item,
      baseQty,
      unitCost: mulMoney(product.purchaseCost, item.conversionFactor),
    });
  }

  // Totals computed cleanly with Decimal.js on authoritative server/repo side
  const totals = calculateCartTotals(
    resolvedLines.map((l) => ({
      quantity: l.item.quantity,
      unitPrice: l.item.unitPrice,
      unitCost: l.unitCost,
      discount: l.item.discount,
    })),
    input.orderDiscount,
    settings.defaultTaxRate,
    settings.taxInclusive,
  );

  // Enforce discount permission limits
  const discountPercent = totals.subtotal > 0 ? (totals.discountTotal / totals.subtotal) * 100 : 0;
  if (discountPercent > 0) {
    requirePermission(user, 'pos.discount');
    if (user.role === 'cashier' && discountPercent > settings.maxCashierDiscountPercent) {
      throw new Error(
        `Discount of ${discountPercent.toFixed(1)}% exceeds cashier limit (${settings.maxCashierDiscountPercent}%). Ask a Manager or Owner.`,
      );
    }
  }

  // Validate payments (cash/transfer/pos/other vs credit balance)
  const nonCreditPayments = input.payments.filter((p) => p.method !== 'credit' && p.amount > 0);
  const amountTendered = addMoney(...nonCreditPayments.map((p) => p.amount));
  const amountApplied = Math.min(amountTendered, totals.totalAmount);
  const changeGiven = amountTendered > totals.totalAmount ? subMoney(amountTendered, totals.totalAmount) : 0;
  const balanceDue = subMoney(totals.totalAmount, amountApplied);

  let customer: Customer | undefined;
  if (input.customerId) {
    customer = (await reqToPromise(tx.objectStore('customers').get(input.customerId))) as Customer | undefined;
  }

  if (balanceDue > 0.009) {
    if (!settings.allowCreditSales) {
      throw new Error('Credit or partial payments are disabled in shop settings.');
    }
    requirePermission(user, 'pos.credit_sale');
    if (!customer) {
      throw new Error('Select or register a customer to record a partial or credit sale.');
    }
    const newDebt = addMoney(customer.outstandingBalance, balanceDue);
    if (customer.creditLimit > 0 && newDebt > customer.creditLimit) {
      throw new Error(
        `Credit limit exceeded for ${customer.fullName}. Limit: ${settings.currencySymbol}${customer.creditLimit.toLocaleString()}, projected debt: ${settings.currencySymbol}${newDebt.toLocaleString()}.`,
      );
    }
  }

  const now = new Date().toISOString();
  const receiptSeq = settings.nextReceiptNumber;
  const receiptNumber = `${settings.receiptPrefix}-${input.isOffline ? 'OFF-' : ''}${receiptSeq}`;
  settings.nextReceiptNumber = receiptSeq + 1;
  settings.updatedAt = now;
  tx.objectStore('shop_settings').put(settings);

  // Locate currently open shift (if any)
  const allShifts = (await reqToPromise(tx.objectStore('cash_register_shifts').getAll())) as CashRegisterShift[];
  const openShift = allShifts.find((s) => s.status === 'open');

  const saleId = generateId('sale');
  const uniqueMethods = new Set(nonCreditPayments.map((p) => p.method));
  const primaryPaymentMethod: Sale['primaryPaymentMethod'] =
    nonCreditPayments.length === 0
      ? 'credit'
      : uniqueMethods.size > 1
        ? 'split'
        : Array.from(uniqueMethods)[0];

  const paymentStatus: Sale['paymentStatus'] =
    balanceDue <= 0.009 ? 'paid' : amountApplied > 0 ? 'partial' : 'unpaid';

  const sale: Sale = {
    id: saleId,
    shopId: user.shopId,
    branchId: user.branchId,
    receiptNumber,
    clientTxId: input.clientTxId,
    cashierId: user.id,
    cashierName: user.fullName,
    customerId: customer?.id,
    customerName: customer?.fullName,
    shiftId: openShift?.id,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    taxInclusive: settings.taxInclusive,
    totalAmount: totals.totalAmount,
    cogsTotal: totals.cogsTotal,
    amountPaid: amountApplied,
    changeGiven,
    balanceDue: Math.max(0, balanceDue),
    paymentStatus,
    primaryPaymentMethod,
    refundedTotal: 0,
    notes: input.notes,
    syncStatus: input.isOffline ? 'pending_sync' : 'synced',
    createdOffline: input.isOffline,
    syncedAt: input.isOffline ? undefined : now,
    createdAt: now,
  };
  tx.objectStore('sales').put(sale);

  // Sale items, stock deduction, and immutable inventory movements
  for (const line of resolvedLines) {
    const lineGross = mulMoney(line.item.unitPrice, line.item.quantity);
    const saleItem: SaleItem = {
      id: generateId('sitem'),
      saleId,
      productId: line.product.id,
      productName: line.product.name,
      sku: line.product.sku,
      unitName: line.item.unitName,
      conversionFactor: line.item.conversionFactor,
      quantity: line.item.quantity,
      baseQuantity: line.baseQty,
      unitPrice: line.item.unitPrice,
      unitCost: line.unitCost,
      discount: line.item.discount,
      lineTotal: subMoney(lineGross, line.item.discount),
      returnedQuantity: 0,
    };
    tx.objectStore('sale_items').put(saleItem);

    const prevStock = line.product.stockQuantity;
    const newStock = round2(prevStock - line.baseQty);
    line.product.stockQuantity = newStock;
    line.product.updatedAt = now;
    tx.objectStore('products').put(line.product);

    const mov: InventoryMovement = {
      id: generateId('mov'),
      shopId: user.shopId,
      branchId: user.branchId,
      productId: line.product.id,
      productName: line.product.name,
      sku: line.product.sku,
      movementType: 'sale',
      quantityChange: -line.baseQty,
      previousStock: prevStock,
      newStock,
      referenceType: 'sale',
      referenceId: saleId,
      referenceLabel: receiptNumber,
      userId: user.id,
      userName: user.fullName,
      reason: input.isOffline ? 'Offline retail sale (pending sync)' : 'Retail POS sale',
      createdAt: now,
    };
    tx.objectStore('inventory_movements').put(mov);

    if (newStock <= 0) {
      tx.objectStore('notifications').put({
        id: generateId('notif'),
        shopId: user.shopId,
        type: 'out_of_stock',
        severity: 'critical',
        title: `Out of Stock: ${line.product.name}`,
        message: `Sold down to ${newStock} ${line.product.baseUnit}(s) on receipt ${receiptNumber}.`,
        entityType: 'product',
        entityId: line.product.id,
        isRead: false,
        createdAt: now,
      });
    } else if (newStock <= line.product.minStockLevel) {
      tx.objectStore('notifications').put({
        id: generateId('notif'),
        shopId: user.shopId,
        type: 'low_stock',
        severity: 'warning',
        title: `Low Stock: ${line.product.name}`,
        message: `Remaining stock (${newStock}) is at or below minimum threshold (${line.product.minStockLevel}).`,
        entityType: 'product',
        entityId: line.product.id,
        isRead: false,
        createdAt: now,
      });
    }
  }

  // Record payments (subtract change from cash tender so cash drawer matches net cash kept!)
  let remainingChange = changeGiven;
  let netCashIn = 0;
  for (const p of nonCreditPayments) {
    let netAmount = round2(p.amount);
    if (p.method === 'cash' && remainingChange > 0) {
      const deduct = Math.min(netAmount, remainingChange);
      netAmount = subMoney(netAmount, deduct);
      remainingChange = subMoney(remainingChange, deduct);
    }
    if (netAmount > 0) {
      tx.objectStore('sale_payments').put({
        id: generateId('spay'),
        saleId,
        method: p.method,
        amount: netAmount,
        reference: p.reference,
        createdAt: now,
      });
      if (p.method === 'cash') netCashIn = addMoney(netCashIn, netAmount);
    }
  }

  // Update open shift cash totals & movement
  if (openShift && netCashIn > 0) {
    openShift.cashSales = addMoney(openShift.cashSales, netCashIn);
    openShift.expectedCash = round2(
      openShift.openingCash +
        openShift.cashSales +
        openShift.customerCashPayments +
        openShift.cashDeposits -
        openShift.cashExpenses -
        openShift.cashRefunds -
        openShift.cashWithdrawals,
    );
    tx.objectStore('cash_register_shifts').put(openShift);
    tx.objectStore('cash_movements').put({
      id: generateId('cm'),
      shopId: user.shopId,
      shiftId: openShift.id,
      type: 'sale',
      amount: netCashIn,
      referenceLabel: receiptNumber,
      description: `Cash received from sale ${receiptNumber}`,
      recordedById: user.id,
      recordedByName: user.fullName,
      createdAt: now,
    });
  }

  // Update customer purchases & debt
  if (customer) {
    customer.totalPurchases = addMoney(customer.totalPurchases, totals.totalAmount);
    if (balanceDue > 0) {
      customer.outstandingBalance = addMoney(customer.outstandingBalance, balanceDue);
    }
    customer.updatedAt = now;
    tx.objectStore('customers').put(customer);
  }

  // Large discount alert
  if (discountPercent >= settings.largeDiscountAlertPercent) {
    tx.objectStore('notifications').put({
      id: generateId('notif'),
      shopId: user.shopId,
      type: 'large_discount',
      severity: 'warning',
      title: `Large Discount on ${receiptNumber}`,
      message: `${user.fullName} applied a ${discountPercent.toFixed(1)}% discount (${settings.currencySymbol}${totals.discountTotal.toLocaleString()}).`,
      entityType: 'sale',
      entityId: saleId,
      isRead: false,
      createdAt: now,
    });
  }

  // Queue for safe reconciliation if completed offline
  if (input.isOffline) {
    tx.objectStore('offline_sync_queue').put({
      id: generateId('sync'),
      clientTxId: input.clientTxId,
      entityType: 'sale',
      saleId,
      receiptNumber,
      totalAmount: totals.totalAmount,
      status: 'pending',
      attempts: 0,
      createdAt: now,
    } satisfies OfflineSyncItem);
  }

  // Audit log
  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: input.isOffline ? 'sale.completed_offline' : 'sale.completed',
    entityType: 'sale',
    entityId: saleId,
    summary: `Completed sale ${receiptNumber} (${settings.currencySymbol}${totals.totalAmount.toLocaleString()}) via ${primaryPaymentMethod}`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
  return sale;
}

export async function syncPendingOfflineSales(user: PublicUser): Promise<{ synced: number; conflicts: number }> {
  const queue = await getAll<OfflineSyncItem>('offline_sync_queue');
  const pending = queue.filter((q) => q.status === 'pending');
  if (pending.length === 0) return { synced: 0, conflicts: 0 };

  let synced = 0;
  let conflicts = 0;
  const now = new Date().toISOString();

  for (const item of pending) {
    const sale = await getById<Sale>('sales', item.saleId);
    if (!sale) {
      item.status = 'conflict';
      item.conflictReason = 'Sale record missing from local ledger.';
      await putRecord('offline_sync_queue', item);
      conflicts++;
      continue;
    }
    const db = await openPosDb();
    const tx = db.transaction(['sales', 'offline_sync_queue', 'audit_logs'], 'readwrite');
    sale.syncStatus = 'synced';
    sale.syncedAt = now;
    tx.objectStore('sales').put(sale);

    item.status = 'synced';
    item.attempts += 1;
    item.syncedAt = now;
    tx.objectStore('offline_sync_queue').put(item);

    tx.objectStore('audit_logs').put({
      id: generateId('aud'),
      shopId: user.shopId,
      branchId: user.branchId,
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      action: 'sync.offline_sale',
      entityType: 'sale',
      entityId: sale.id,
      summary: `Reconciled offline transaction ${sale.receiptNumber} (key: ${item.clientTxId.slice(0, 8)})`,
      createdAt: now,
    } satisfies AuditLog);

    await txComplete(tx);
    synced++;
  }

  return { synced, conflicts };
}

// =====================================
// PRODUCTS, CATEGORIES & UNIT CONVERSIONS
// =====================================
export async function saveProduct(
  user: PublicUser,
  data: Omit<Product, 'id' | 'shopId' | 'branchId' | 'createdAt' | 'updatedAt' | 'status'> & { id?: string },
  unitConversions: Array<Omit<ProductUnitConversion, 'id' | 'productId'> & { id?: string }>,
): Promise<Product> {
  requirePermission(user, 'products.manage');
  const existingProducts = await getAll<Product>('products');
  const now = new Date().toISOString();

  const dupSku = existingProducts.find((p) => p.sku.toLowerCase() === data.sku.toLowerCase() && p.id !== data.id);
  if (dupSku) throw new Error(`SKU "${data.sku}" is already used by "${dupSku.name}".`);

  const dupBarcode = existingProducts.find(
    (p) => p.barcode.toLowerCase() === data.barcode.toLowerCase() && p.id !== data.id,
  );
  if (dupBarcode) throw new Error(`Barcode "${data.barcode}" is already assigned to "${dupBarcode.name}".`);

  const isNew = !data.id;
  if (isNew) {
    const subs = await getAll<BusinessSubscription>('business_subscriptions');
    const sub = subs.find((s) => s.shopId === user.shopId);
    const activeCount = existingProducts.filter((p) => p.status === 'active').length;
    const check = checkLimitEntitlement(sub, 'maxProducts', activeCount);
    if (!check.allowed) throw new Error(check.reason ?? 'Product limit reached for your plan.');
  }
  const oldProduct = data.id ? await getById<Product>('products', data.id) : undefined;
  const productId = data.id ?? generateId('prod');

  const product: Product = {
    id: productId,
    shopId: user.shopId,
    branchId: user.branchId,
    ...data,
    purchaseCost: round2(data.purchaseCost),
    sellingPrice: round2(data.sellingPrice),
    wholesalePrice: data.wholesalePrice ? round2(data.wholesalePrice) : undefined,
    stockQuantity: isNew ? round2(data.stockQuantity) : oldProduct?.stockQuantity ?? round2(data.stockQuantity),
    status: oldProduct?.status ?? 'active',
    createdAt: oldProduct?.createdAt ?? now,
    updatedAt: now,
  };

  const db = await openPosDb();
  const tx = db.transaction(['products', 'unit_conversions', 'inventory_movements', 'audit_logs'], 'readwrite');
  tx.objectStore('products').put(product);

  // Replace unit conversions for this product
  const existingConvs = (await reqToPromise(
    tx.objectStore('unit_conversions').index('productId').getAll(productId),
  )) as ProductUnitConversion[];
  for (const ec of existingConvs) {
    tx.objectStore('unit_conversions').delete(ec.id);
  }
  for (const uc of unitConversions) {
    if (uc.unitName.trim() && uc.conversionFactor > 0 && uc.sellingPrice > 0) {
      tx.objectStore('unit_conversions').put({
        id: uc.id || generateId('uc'),
        productId,
        unitName: uc.unitName.trim(),
        conversionFactor: uc.conversionFactor,
        sellingPrice: round2(uc.sellingPrice),
        wholesalePrice: uc.wholesalePrice ? round2(uc.wholesalePrice) : undefined,
        barcode: uc.barcode?.trim() || undefined,
      });
    }
  }

  if (isNew && product.stockQuantity > 0) {
    tx.objectStore('inventory_movements').put({
      id: generateId('mov'),
      shopId: user.shopId,
      branchId: user.branchId,
      productId,
      productName: product.name,
      sku: product.sku,
      movementType: 'opening_stock',
      quantityChange: product.stockQuantity,
      previousStock: 0,
      newStock: product.stockQuantity,
      referenceType: 'product',
      referenceId: productId,
      referenceLabel: 'OPENING',
      userId: user.id,
      userName: user.fullName,
      reason: 'Initial opening stock balance',
      createdAt: now,
    } satisfies InventoryMovement);
  }

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: isNew ? 'product.created' : 'product.updated',
    entityType: 'product',
    entityId: productId,
    summary: isNew ? `Added product "${product.name}" (SKU: ${product.sku})` : `Updated product "${product.name}"`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
  return product;
}

export async function toggleArchiveProduct(user: PublicUser, productId: string): Promise<void> {
  requirePermission(user, 'products.archive');
  const product = await getById<Product>('products', productId);
  if (!product) throw new Error('Product not found.');
  product.status = product.status === 'active' ? 'archived' : 'active';
  product.updatedAt = new Date().toISOString();
  await putRecord('products', product);
  await appendAuditLog(
    user,
    product.status === 'archived' ? 'product.archived' : 'product.restored',
    'product',
    productId,
    `${product.status === 'archived' ? 'Archived' : 'Restored'} product "${product.name}"`,
  );
}

export async function saveCategory(user: PublicUser, name: string, description: string, id?: string): Promise<Category> {
  requirePermission(user, 'products.manage');
  const now = new Date().toISOString();
  const cat: Category = {
    id: id ?? generateId('cat'),
    shopId: user.shopId,
    name: name.trim(),
    description: description.trim(),
    createdAt: now,
  };
  await putRecord('categories', cat);
  await appendAuditLog(user, id ? 'category.updated' : 'category.created', 'category', cat.id, `Saved category "${cat.name}"`);
  return cat;
}

export async function saveBrand(user: PublicUser, name: string): Promise<Brand> {
  requirePermission(user, 'products.manage');
  const brand: Brand = {
    id: generateId('brd'),
    shopId: user.shopId,
    name: name.trim(),
    createdAt: new Date().toISOString(),
  };
  await putRecord('brands', brand);
  return brand;
}

export async function bulkImportProducts(
  user: PublicUser,
  rows: Array<{
    name: string;
    sku: string;
    barcode: string;
    categoryName: string;
    baseUnit: string;
    purchaseCost: number;
    sellingPrice: number;
    stockQuantity: number;
    minStockLevel: number;
  }>,
): Promise<{ imported: number; skipped: number }> {
  requirePermission(user, 'products.manage');
  const existingCats = await getAll<Category>('categories');
  const existingProducts = await getAll<Product>('products');
  const catMap = new Map(existingCats.map((c) => [c.name.toLowerCase(), c.id]));
  const skuSet = new Set(existingProducts.map((p) => p.sku.toLowerCase()));

  let imported = 0;
  let skipped = 0;

  for (const r of rows) {
    if (!r.name || !r.sku || r.sellingPrice <= 0 || skuSet.has(r.sku.toLowerCase())) {
      skipped++;
      continue;
    }
    let catId = catMap.get((r.categoryName || 'General').toLowerCase());
    if (!catId) {
      const created = await saveCategory(user, r.categoryName || 'General', 'Created during CSV import');
      catId = created.id;
      catMap.set(created.name.toLowerCase(), catId);
    }
    await saveProduct(
      user,
      {
        name: r.name,
        sku: r.sku,
        barcode: r.barcode || r.sku,
        categoryId: catId,
        description: '',
        baseUnit: r.baseUnit || 'Piece',
        purchaseCost: Math.max(0, r.purchaseCost || 0),
        sellingPrice: r.sellingPrice,
        stockQuantity: Math.max(0, r.stockQuantity || 0),
        minStockLevel: Math.max(0, r.minStockLevel || 5),
      },
      [],
    );
    skuSet.add(r.sku.toLowerCase());
    imported++;
  }

  return { imported, skipped };
}

// =====================================
// STOCK ADJUSTMENTS (IMMUTABLE LEDGER)
// =====================================
export async function recordStockAdjustment(
  user: PublicUser,
  input: {
    productId: string;
    type: StockAdjustment['type'];
    quantity: number;
    reason: string;
  },
): Promise<StockAdjustment> {
  requirePermission(user, 'inventory.adjust');
  if (input.quantity <= 0) throw new Error('Adjustment quantity must be greater than zero.');
  if (input.reason.trim().length < 4) throw new Error('A clear reason is required for stock adjustments.');

  const db = await openPosDb();
  const tx = db.transaction(['products', 'stock_adjustments', 'inventory_movements', 'audit_logs', 'notifications'], 'readwrite');
  const product = (await reqToPromise(tx.objectStore('products').get(input.productId))) as Product | undefined;
  if (!product) throw new Error('Product not found.');

  const isAdd = input.type === 'add';
  const delta = isAdd ? round2(input.quantity) : -round2(input.quantity);
  const prevStock = product.stockQuantity;
  const newStock = round2(prevStock + delta);
  if (newStock < 0) {
    throw new Error(`Cannot reduce stock below 0. Current stock: ${prevStock} ${product.baseUnit}(s).`);
  }

  const now = new Date().toISOString();
  product.stockQuantity = newStock;
  product.updatedAt = now;
  tx.objectStore('products').put(product);

  const adjId = generateId('adj');
  const adjustment: StockAdjustment = {
    id: adjId,
    shopId: user.shopId,
    branchId: user.branchId,
    productId: product.id,
    productName: product.name,
    type: input.type,
    quantity: input.quantity,
    previousStock: prevStock,
    newStock,
    reason: input.reason.trim(),
    userId: user.id,
    userName: user.fullName,
    createdAt: now,
  };
  tx.objectStore('stock_adjustments').put(adjustment);

  const movType: InventoryMovement['movementType'] =
    input.type === 'add'
      ? 'adjustment_add'
      : input.type === 'remove'
        ? 'adjustment_remove'
        : input.type;

  tx.objectStore('inventory_movements').put({
    id: generateId('mov'),
    shopId: user.shopId,
    branchId: user.branchId,
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    movementType: movType,
    quantityChange: delta,
    previousStock: prevStock,
    newStock,
    referenceType: 'adjustment',
    referenceId: adjId,
    referenceLabel: `ADJ-${input.type.toUpperCase()}`,
    userId: user.id,
    userName: user.fullName,
    reason: input.reason.trim(),
    createdAt: now,
  } satisfies InventoryMovement);

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: `inventory.${input.type}`,
    entityType: 'product',
    entityId: product.id,
    summary: `Adjusted ${product.name}: ${prevStock} → ${newStock} (${input.type}) — ${input.reason.trim()}`,
    createdAt: now,
  } satisfies AuditLog);

  if (newStock <= 0) {
    tx.objectStore('notifications').put({
      id: generateId('notif'),
      shopId: user.shopId,
      type: 'out_of_stock',
      severity: 'critical',
      title: `Out of Stock: ${product.name}`,
      message: `Stock adjusted down to 0 by ${user.fullName}.`,
      entityType: 'product',
      entityId: product.id,
      isRead: false,
      createdAt: now,
    });
  }

  await txComplete(tx);
  return adjustment;
}

// =====================================
// SUPPLIERS & PURCHASES
// =====================================
export async function saveSupplier(
  user: PublicUser,
  data: Omit<Supplier, 'id' | 'shopId' | 'outstandingBalance' | 'totalPurchased' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<Supplier> {
  requirePermission(user, 'suppliers.manage');
  const existing = data.id ? await getById<Supplier>('suppliers', data.id) : undefined;
  const now = new Date().toISOString();
  const sup: Supplier = {
    id: data.id ?? generateId('sup'),
    shopId: user.shopId,
    ...data,
    outstandingBalance: existing?.outstandingBalance ?? 0,
    totalPurchased: existing?.totalPurchased ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await putRecord('suppliers', sup);
  await appendAuditLog(user, existing ? 'supplier.updated' : 'supplier.created', 'supplier', sup.id, `Saved supplier "${sup.name}"`);
  return sup;
}

export async function createPurchaseOrder(
  user: PublicUser,
  input: {
    supplierId: string;
    status: 'draft' | 'ordered' | 'received';
    discountAmount: number;
    additionalCosts: number;
    amountPaid: number;
    paymentMethod: PaymentMethod;
    expectedDate?: string;
    notes: string;
    items: Array<{
      productId: string;
      unitName: string;
      conversionFactor: number;
      orderedQty: number;
      unitCost: number;
    }>;
  },
): Promise<Purchase> {
  requirePermission(user, 'purchases.manage');
  if (input.items.length === 0) throw new Error('Add at least one product to the purchase order.');

  const db = await openPosDb();
  const tx = db.transaction(
    ['shop_settings', 'suppliers', 'products', 'purchases', 'purchase_items', 'purchase_payments', 'supplier_payments', 'inventory_movements', 'audit_logs'],
    'readwrite',
  );

  const settings = (await reqToPromise(tx.objectStore('shop_settings').get('settings_main'))) as ShopSettings;
  const supplier = (await reqToPromise(tx.objectStore('suppliers').get(input.supplierId))) as Supplier | undefined;
  if (!supplier) throw new Error('Supplier not found.');

  const now = new Date().toISOString();
  const poNumber = `PO-${settings.nextPurchaseNumber}`;
  settings.nextPurchaseNumber += 1;
  settings.updatedAt = now;
  tx.objectStore('shop_settings').put(settings);

  const purchaseId = generateId('po');
  let subtotal = 0;
  for (const item of input.items) {
    subtotal = addMoney(subtotal, mulMoney(item.orderedQty, item.unitCost));
  }
  const totalAmount = Math.max(0, round2(subtotal - input.discountAmount + input.additionalCosts));
  const amountPaid = Math.min(totalAmount, Math.max(0, round2(input.amountPaid)));
  const balanceDue = subMoney(totalAmount, amountPaid);

  const purchase: Purchase = {
    id: purchaseId,
    shopId: user.shopId,
    branchId: user.branchId,
    purchaseNumber: poNumber,
    supplierId: supplier.id,
    supplierName: supplier.name,
    status: input.status,
    subtotal,
    discountAmount: round2(input.discountAmount),
    additionalCosts: round2(input.additionalCosts),
    totalAmount,
    amountPaid,
    balanceDue,
    expectedDate: input.expectedDate,
    notes: input.notes.trim(),
    createdBy: user.fullName,
    createdAt: now,
    updatedAt: now,
  };
  tx.objectStore('purchases').put(purchase);

  for (const it of input.items) {
    const product = (await reqToPromise(tx.objectStore('products').get(it.productId))) as Product | undefined;
    if (!product) throw new Error('Product in purchase order not found.');

    const receivedQty = input.status === 'received' ? it.orderedQty : 0;
    tx.objectStore('purchase_items').put({
      id: generateId('poi'),
      purchaseId,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      unitName: it.unitName,
      conversionFactor: it.conversionFactor,
      orderedQty: it.orderedQty,
      receivedQty,
      unitCost: round2(it.unitCost),
      lineTotal: mulMoney(it.orderedQty, it.unitCost),
    } satisfies PurchaseItem);

    if (input.status === 'received') {
      const baseAdd = round2(it.orderedQty * it.conversionFactor);
      const prevStock = product.stockQuantity;
      const newStock = round2(prevStock + baseAdd);
      product.stockQuantity = newStock;
      // Update latest base unit purchase cost accurately
      product.purchaseCost = round2(it.unitCost / it.conversionFactor);
      product.updatedAt = now;
      tx.objectStore('products').put(product);

      tx.objectStore('inventory_movements').put({
        id: generateId('mov'),
        shopId: user.shopId,
        branchId: user.branchId,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        movementType: 'purchase_receive',
        quantityChange: baseAdd,
        previousStock: prevStock,
        newStock,
        referenceType: 'purchase',
        referenceId: purchaseId,
        referenceLabel: poNumber,
        userId: user.id,
        userName: user.fullName,
        reason: `Stock received from ${supplier.name}`,
        createdAt: now,
      } satisfies InventoryMovement);
    }
  }

  if (input.status !== 'draft') {
    supplier.totalPurchased = addMoney(supplier.totalPurchased, totalAmount);
    supplier.outstandingBalance = addMoney(supplier.outstandingBalance, balanceDue);
    supplier.updatedAt = now;
    tx.objectStore('suppliers').put(supplier);
  }

  if (amountPaid > 0) {
    tx.objectStore('purchase_payments').put({
      id: generateId('ppay'),
      purchaseId,
      supplierId: supplier.id,
      amount: amountPaid,
      method: input.paymentMethod,
      recordedBy: user.fullName,
      createdAt: now,
    } satisfies PurchasePayment);

    tx.objectStore('supplier_payments').put({
      id: generateId('suppay'),
      shopId: user.shopId,
      supplierId: supplier.id,
      supplierName: supplier.name,
      purchaseId,
      purchaseNumber: poNumber,
      amount: amountPaid,
      method: input.paymentMethod,
      recordedById: user.id,
      recordedByName: user.fullName,
      createdAt: now,
    } satisfies SupplierPayment);
  }

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'purchase.created',
    entityType: 'purchase',
    entityId: purchaseId,
    summary: `Created ${poNumber} (${input.status}) for ${supplier.name} — ${settings.currencySymbol}${totalAmount.toLocaleString()}`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
  return purchase;
}

export async function receivePurchaseGoods(
  user: PublicUser,
  purchaseId: string,
  deliveries: Array<{ purchaseItemId: string; qtyToReceive: number }>,
): Promise<void> {
  requirePermission(user, 'purchases.manage');
  const db = await openPosDb();
  const tx = db.transaction(['purchases', 'purchase_items', 'products', 'suppliers', 'inventory_movements', 'audit_logs'], 'readwrite');
  const purchase = (await reqToPromise(tx.objectStore('purchases').get(purchaseId))) as Purchase | undefined;
  if (!purchase) throw new Error('Purchase order not found.');
  if (purchase.status === 'cancelled' || purchase.status === 'received') {
    throw new Error('This purchase order cannot receive more goods.');
  }

  const poItems = (await reqToPromise(tx.objectStore('purchase_items').index('purchaseId').getAll(purchaseId))) as PurchaseItem[];
  const now = new Date().toISOString();
  let totalAdded = 0;

  for (const d of deliveries) {
    if (d.qtyToReceive <= 0) continue;
    const item = poItems.find((i) => i.id === d.purchaseItemId);
    if (!item) continue;
    const remaining = round2(item.orderedQty - item.receivedQty);
    const actual = Math.min(remaining, round2(d.qtyToReceive));
    if (actual <= 0) continue;

    item.receivedQty = round2(item.receivedQty + actual);
    tx.objectStore('purchase_items').put(item);

    const product = (await reqToPromise(tx.objectStore('products').get(item.productId))) as Product | undefined;
    if (product) {
      const baseAdd = round2(actual * item.conversionFactor);
      const prevStock = product.stockQuantity;
      const newStock = round2(prevStock + baseAdd);
      product.stockQuantity = newStock;
      product.purchaseCost = round2(item.unitCost / item.conversionFactor);
      product.updatedAt = now;
      tx.objectStore('products').put(product);

      tx.objectStore('inventory_movements').put({
        id: generateId('mov'),
        shopId: user.shopId,
        branchId: user.branchId,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        movementType: 'purchase_receive',
        quantityChange: baseAdd,
        previousStock: prevStock,
        newStock,
        referenceType: 'purchase',
        referenceId: purchaseId,
        referenceLabel: purchase.purchaseNumber,
        userId: user.id,
        userName: user.fullName,
        reason: `Goods received against ${purchase.purchaseNumber}`,
        createdAt: now,
      } satisfies InventoryMovement);
    }
    totalAdded += actual;
  }

  if (totalAdded <= 0) throw new Error('Enter a quantity greater than zero to receive.');

  const allReceived = poItems.every((i) => i.receivedQty >= i.orderedQty);
  const wasDraft = purchase.status === 'draft';
  purchase.status = allReceived ? 'received' : 'partially_received';
  purchase.updatedAt = now;
  tx.objectStore('purchases').put(purchase);

  if (wasDraft) {
    const supplier = (await reqToPromise(tx.objectStore('suppliers').get(purchase.supplierId))) as Supplier | undefined;
    if (supplier) {
      supplier.totalPurchased = addMoney(supplier.totalPurchased, purchase.totalAmount);
      supplier.outstandingBalance = addMoney(supplier.outstandingBalance, purchase.balanceDue);
      supplier.updatedAt = now;
      tx.objectStore('suppliers').put(supplier);
    }
  }

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'purchase.received',
    entityType: 'purchase',
    entityId: purchaseId,
    summary: `Received ${totalAdded} unit(s) on ${purchase.purchaseNumber} (${purchase.status})`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
}

export async function cancelPurchaseOrder(user: PublicUser, purchaseId: string, reason: string): Promise<void> {
  requirePermission(user, 'purchases.manage');
  const db = await openPosDb();
  const tx = db.transaction(['purchases', 'purchase_items', 'products', 'suppliers', 'inventory_movements', 'audit_logs'], 'readwrite');
  const purchase = (await reqToPromise(tx.objectStore('purchases').get(purchaseId))) as Purchase | undefined;
  if (!purchase || purchase.status === 'cancelled') throw new Error('Purchase order already cancelled or missing.');

  const poItems = (await reqToPromise(tx.objectStore('purchase_items').index('purchaseId').getAll(purchaseId))) as PurchaseItem[];
  const now = new Date().toISOString();

  // Reverse any received stock atomically
  for (const item of poItems) {
    if (item.receivedQty > 0) {
      const product = (await reqToPromise(tx.objectStore('products').get(item.productId))) as Product | undefined;
      if (product) {
        const baseRev = round2(item.receivedQty * item.conversionFactor);
        const prev = product.stockQuantity;
        const next = Math.max(0, round2(prev - baseRev));
        product.stockQuantity = next;
        product.updatedAt = now;
        tx.objectStore('products').put(product);

        tx.objectStore('inventory_movements').put({
          id: generateId('mov'),
          shopId: user.shopId,
          branchId: user.branchId,
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          movementType: 'purchase_cancel',
          quantityChange: -baseRev,
          previousStock: prev,
          newStock: next,
          referenceType: 'purchase',
          referenceId: purchaseId,
          referenceLabel: purchase.purchaseNumber,
          userId: user.id,
          userName: user.fullName,
          reason: `Purchase cancelled: ${reason}`,
          createdAt: now,
        } satisfies InventoryMovement);
      }
    }
  }

  // Reverse supplier balance if it was not draft
  if (purchase.status !== 'draft') {
    const supplier = (await reqToPromise(tx.objectStore('suppliers').get(purchase.supplierId))) as Supplier | undefined;
    if (supplier) {
      supplier.totalPurchased = Math.max(0, subMoney(supplier.totalPurchased, purchase.totalAmount));
      supplier.outstandingBalance = Math.max(0, subMoney(supplier.outstandingBalance, purchase.balanceDue));
      supplier.updatedAt = now;
      tx.objectStore('suppliers').put(supplier);
    }
  }

  purchase.status = 'cancelled';
  purchase.balanceDue = 0;
  purchase.updatedAt = now;
  tx.objectStore('purchases').put(purchase);

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'purchase.cancelled',
    entityType: 'purchase',
    entityId: purchaseId,
    summary: `Cancelled ${purchase.purchaseNumber} — ${reason}`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
}

export async function recordSupplierPayment(
  user: PublicUser,
  input: { supplierId: string; purchaseId?: string; amount: number; method: PaymentMethod; reference?: string },
): Promise<void> {
  requirePermission(user, 'suppliers.manage');
  if (input.amount <= 0) throw new Error('Payment amount must be greater than zero.');

  const db = await openPosDb();
  const tx = db.transaction(['suppliers', 'purchases', 'purchase_payments', 'supplier_payments', 'audit_logs'], 'readwrite');
  const supplier = (await reqToPromise(tx.objectStore('suppliers').get(input.supplierId))) as Supplier | undefined;
  if (!supplier) throw new Error('Supplier not found.');

  const payAmount = Math.min(round2(input.amount), supplier.outstandingBalance || round2(input.amount));
  const now = new Date().toISOString();
  let purchaseNumber: string | undefined;

  if (input.purchaseId) {
    const po = (await reqToPromise(tx.objectStore('purchases').get(input.purchaseId))) as Purchase | undefined;
    if (po) {
      purchaseNumber = po.purchaseNumber;
      const apply = Math.min(payAmount, po.balanceDue);
      po.amountPaid = addMoney(po.amountPaid, apply);
      po.balanceDue = Math.max(0, subMoney(po.totalAmount, po.amountPaid));
      po.updatedAt = now;
      tx.objectStore('purchases').put(po);
      tx.objectStore('purchase_payments').put({
        id: generateId('ppay'),
        purchaseId: po.id,
        supplierId: supplier.id,
        amount: apply,
        method: input.method,
        reference: input.reference,
        recordedBy: user.fullName,
        createdAt: now,
      } satisfies PurchasePayment);
    }
  }

  supplier.outstandingBalance = Math.max(0, subMoney(supplier.outstandingBalance, payAmount));
  supplier.updatedAt = now;
  tx.objectStore('suppliers').put(supplier);

  tx.objectStore('supplier_payments').put({
    id: generateId('suppay'),
    shopId: user.shopId,
    supplierId: supplier.id,
    supplierName: supplier.name,
    purchaseId: input.purchaseId,
    purchaseNumber,
    amount: payAmount,
    method: input.method,
    reference: input.reference,
    recordedById: user.id,
    recordedByName: user.fullName,
    createdAt: now,
  } satisfies SupplierPayment);

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'supplier.payment',
    entityType: 'supplier',
    entityId: supplier.id,
    summary: `Recorded supplier payment of ${payAmount.toLocaleString()} to ${supplier.name}`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
}

// =====================================
// CUSTOMERS & CREDIT REPAYMENTS
// =====================================
export async function saveCustomer(
  user: PublicUser,
  data: Omit<Customer, 'id' | 'shopId' | 'totalPurchases' | 'outstandingBalance' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<Customer> {
  requirePermission(user, 'customers.manage');
  const existing = data.id ? await getById<Customer>('customers', data.id) : undefined;
  const now = new Date().toISOString();
  const cust: Customer = {
    id: data.id ?? generateId('cust'),
    shopId: user.shopId,
    ...data,
    creditLimit: round2(data.creditLimit),
    totalPurchases: existing?.totalPurchases ?? 0,
    outstandingBalance: existing?.outstandingBalance ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await putRecord('customers', cust);
  await appendAuditLog(user, existing ? 'customer.updated' : 'customer.created', 'customer', cust.id, `Saved customer "${cust.fullName}"`);
  return cust;
}

export async function recordCustomerPayment(
  user: PublicUser,
  input: { customerId: string; saleId?: string; amount: number; method: PaymentMethod; reference?: string },
): Promise<void> {
  requirePermission(user, 'customers.payment');
  if (input.amount <= 0) throw new Error('Payment amount must be greater than zero.');

  const db = await openPosDb();
  const tx = db.transaction(['customers', 'sales', 'customer_payments', 'cash_register_shifts', 'cash_movements', 'audit_logs'], 'readwrite');
  const customer = (await reqToPromise(tx.objectStore('customers').get(input.customerId))) as Customer | undefined;
  if (!customer) throw new Error('Customer not found.');
  if (customer.outstandingBalance <= 0) throw new Error('This customer has no outstanding balance.');

  const amount = Math.min(round2(input.amount), customer.outstandingBalance);
  const now = new Date().toISOString();
  let receiptNumber: string | undefined;

  if (input.saleId) {
    const sale = (await reqToPromise(tx.objectStore('sales').get(input.saleId))) as Sale | undefined;
    if (sale) {
      receiptNumber = sale.receiptNumber;
      const apply = Math.min(amount, sale.balanceDue);
      sale.amountPaid = addMoney(sale.amountPaid, apply);
      sale.balanceDue = Math.max(0, subMoney(sale.totalAmount - sale.refundedTotal, sale.amountPaid));
      sale.paymentStatus = sale.balanceDue <= 0.009 ? 'paid' : 'partial';
      tx.objectStore('sales').put(sale);
    }
  }

  customer.outstandingBalance = Math.max(0, subMoney(customer.outstandingBalance, amount));
  customer.updatedAt = now;
  tx.objectStore('customers').put(customer);

  const shifts = (await reqToPromise(tx.objectStore('cash_register_shifts').getAll())) as CashRegisterShift[];
  const openShift = shifts.find((s) => s.status === 'open');

  tx.objectStore('customer_payments').put({
    id: generateId('cpay'),
    shopId: user.shopId,
    customerId: customer.id,
    customerName: customer.fullName,
    saleId: input.saleId,
    receiptNumber,
    amount,
    method: input.method,
    reference: input.reference,
    recordedById: user.id,
    recordedByName: user.fullName,
    shiftId: openShift?.id,
    createdAt: now,
  } satisfies CustomerPayment);

  if (openShift && input.method === 'cash') {
    openShift.customerCashPayments = addMoney(openShift.customerCashPayments, amount);
    openShift.expectedCash = round2(
      openShift.openingCash +
        openShift.cashSales +
        openShift.customerCashPayments +
        openShift.cashDeposits -
        openShift.cashExpenses -
        openShift.cashRefunds -
        openShift.cashWithdrawals,
    );
    tx.objectStore('cash_register_shifts').put(openShift);
    tx.objectStore('cash_movements').put({
      id: generateId('cm'),
      shopId: user.shopId,
      shiftId: openShift.id,
      type: 'customer_payment',
      amount,
      referenceLabel: receiptNumber ?? 'DEBT-PAY',
      description: `Cash debt repayment from ${customer.fullName}`,
      recordedById: user.id,
      recordedByName: user.fullName,
      createdAt: now,
    } satisfies CashMovement);
  }

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'customer.payment',
    entityType: 'customer',
    entityId: customer.id,
    summary: `Recorded customer payment of ${amount.toLocaleString()} from ${customer.fullName}`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
}

// =====================================
// EXPENSES
// =====================================
export async function saveExpense(
  user: PublicUser,
  data: {
    id?: string;
    title: string;
    categoryId: string;
    amount: number;
    expenseDate: string;
    paymentMethod: PaymentMethod;
    description: string;
    receiptImageUrl?: string;
    isRecurring: boolean;
    recurringInterval?: Expense['recurringInterval'];
  },
): Promise<Expense> {
  if (data.id) {
    requirePermission(user, 'expenses.edit');
  } else {
    requirePermission(user, 'expenses.create');
  }

  const db = await openPosDb();
  const tx = db.transaction(
    ['expenses', 'expense_categories', 'shop_settings', 'cash_register_shifts', 'cash_movements', 'notifications', 'audit_logs'],
    'readwrite',
  );
  const cat = (await reqToPromise(tx.objectStore('expense_categories').get(data.categoryId))) as ExpenseCategory | undefined;
  const settings = (await reqToPromise(tx.objectStore('shop_settings').get('settings_main'))) as ShopSettings;
  const now = new Date().toISOString();

  let exp: Expense;
  if (data.id) {
    const prev = (await reqToPromise(tx.objectStore('expenses').get(data.id))) as Expense | undefined;
    if (!prev) throw new Error('Expense record not found.');
    exp = {
      ...prev,
      title: data.title.trim(),
      categoryId: data.categoryId,
      categoryName: cat?.name ?? prev.categoryName,
      amount: round2(data.amount),
      expenseDate: data.expenseDate,
      paymentMethod: data.paymentMethod,
      description: data.description.trim(),
      receiptImageUrl: data.receiptImageUrl ?? prev.receiptImageUrl,
      isRecurring: data.isRecurring,
      recurringInterval: data.isRecurring ? data.recurringInterval : undefined,
      editHistory: [
        ...prev.editHistory,
        {
          at: now,
          by: user.fullName,
          note: 'Updated expense details',
          previousAmount: prev.amount,
          newAmount: round2(data.amount),
        },
      ],
      updatedAt: now,
    };
  } else {
    const shifts = (await reqToPromise(tx.objectStore('cash_register_shifts').getAll())) as CashRegisterShift[];
    const openShift = shifts.find((s) => s.status === 'open');
    exp = {
      id: generateId('exp'),
      shopId: user.shopId,
      branchId: user.branchId,
      title: data.title.trim(),
      categoryId: data.categoryId,
      categoryName: cat?.name ?? 'Other Expenses',
      amount: round2(data.amount),
      expenseDate: data.expenseDate,
      paymentMethod: data.paymentMethod,
      description: data.description.trim(),
      receiptImageUrl: data.receiptImageUrl,
      isRecurring: data.isRecurring,
      recurringInterval: data.isRecurring ? data.recurringInterval : undefined,
      approvalStatus: 'approved',
      recordedById: user.id,
      recordedByName: user.fullName,
      shiftId: openShift?.id,
      editHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    if (openShift && data.paymentMethod === 'cash') {
      openShift.cashExpenses = addMoney(openShift.cashExpenses, exp.amount);
      openShift.expectedCash = round2(
        openShift.openingCash +
          openShift.cashSales +
          openShift.customerCashPayments +
          openShift.cashDeposits -
          openShift.cashExpenses -
          openShift.cashRefunds -
          openShift.cashWithdrawals,
      );
      tx.objectStore('cash_register_shifts').put(openShift);
      tx.objectStore('cash_movements').put({
        id: generateId('cm'),
        shopId: user.shopId,
        shiftId: openShift.id,
        type: 'expense',
        amount: -exp.amount,
        referenceLabel: exp.categoryName.toUpperCase().slice(0, 12),
        description: exp.title,
        recordedById: user.id,
        recordedByName: user.fullName,
        createdAt: now,
      } satisfies CashMovement);
    }

    if (exp.amount >= settings.highExpenseAlertAmount) {
      tx.objectStore('notifications').put({
        id: generateId('notif'),
        shopId: user.shopId,
        type: 'high_expense',
        severity: 'warning',
        title: `High-Value Expense: ${exp.title}`,
        message: `${user.fullName} recorded ${settings.currencySymbol}${exp.amount.toLocaleString()} under ${exp.categoryName}.`,
        entityType: 'expense',
        entityId: exp.id,
        isRead: false,
        createdAt: now,
      });
    }
  }

  tx.objectStore('expenses').put(exp);
  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: data.id ? 'expense.updated' : 'expense.created',
    entityType: 'expense',
    entityId: exp.id,
    summary: `${data.id ? 'Updated' : 'Recorded'} expense "${exp.title}" (${settings.currencySymbol}${exp.amount.toLocaleString()})`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
  return exp;
}

export async function voidExpense(user: PublicUser, expenseId: string, reason: string): Promise<void> {
  requirePermission(user, 'expenses.void');
  if (reason.trim().length < 4) throw new Error('Provide a clear reason to void this expense.');
  const exp = await getById<Expense>('expenses', expenseId);
  if (!exp) throw new Error('Expense not found.');
  exp.approvalStatus = 'voided';
  exp.voidReason = reason.trim();
  exp.updatedAt = new Date().toISOString();
  await putRecord('expenses', exp);
  await appendAuditLog(user, 'expense.voided', 'expense', exp.id, `Voided expense "${exp.title}" — ${reason.trim()}`);
}

// =====================================
// RETURNS AND REFUNDS (ATOMIC REVERSAL)
// =====================================
export async function processSalesReturn(
  user: PublicUser,
  input: {
    saleId: string;
    reason: ReturnReason;
    reasonNotes: string;
    refundMethod: PaymentMethod;
    items: Array<{
      saleItemId: string;
      qtyToReturn: number;
      disposition: ReturnDisposition;
    }>;
  },
): Promise<SalesReturn> {
  requirePermission(user, 'returns.process');
  const selected = input.items.filter((i) => i.qtyToReturn > 0);
  if (selected.length === 0) throw new Error('Select at least one product quantity to return.');

  const db = await openPosDb();
  const tx = db.transaction(
    [
      'shop_settings',
      'sales',
      'sale_items',
      'products',
      'customers',
      'sales_returns',
      'sales_return_items',
      'inventory_movements',
      'cash_register_shifts',
      'cash_movements',
      'audit_logs',
    ],
    'readwrite',
  );

  const settings = (await reqToPromise(tx.objectStore('shop_settings').get('settings_main'))) as ShopSettings;
  const sale = (await reqToPromise(tx.objectStore('sales').get(input.saleId))) as Sale | undefined;
  if (!sale) throw new Error('Original sale receipt not found.');

  const sItems = (await reqToPromise(tx.objectStore('sale_items').index('saleId').getAll(sale.id))) as SaleItem[];
  const now = new Date().toISOString();
  const returnId = generateId('ret');
  const returnNumber = `RET-${settings.nextReturnNumber}`;
  settings.nextReturnNumber += 1;
  settings.updatedAt = now;
  tx.objectStore('shop_settings').put(settings);

  let totalRefund = 0;

  for (const req of selected) {
    const line = sItems.find((si) => si.id === req.saleItemId);
    if (!line) throw new Error('Original sale line not found.');
    const remainingQty = round2(line.quantity - line.returnedQuantity);
    if (req.qtyToReturn > remainingQty) {
      throw new Error(`Cannot return more than ${remainingQty} ${line.unitName}(s) of "${line.productName}".`);
    }

    const perUnitNet = line.quantity > 0 ? line.lineTotal / line.quantity : 0;
    const refundAmt = mulMoney(perUnitNet, req.qtyToReturn);
    const costAmt = mulMoney(line.unitCost, req.qtyToReturn);
    totalRefund = addMoney(totalRefund, refundAmt);

    line.returnedQuantity = round2(line.returnedQuantity + req.qtyToReturn);
    tx.objectStore('sale_items').put(line);

    tx.objectStore('sales_return_items').put({
      id: generateId('reti'),
      returnId,
      saleItemId: line.id,
      productId: line.productId,
      productName: line.productName,
      unitName: line.unitName,
      conversionFactor: line.conversionFactor,
      quantity: req.qtyToReturn,
      refundAmount: refundAmt,
      costAmount: costAmt,
      disposition: req.disposition,
    } satisfies SalesReturnItem);

    // Stock disposition: only restock adds back to sellable inventory; damaged/expired logged in ledger
    const product = (await reqToPromise(tx.objectStore('products').get(line.productId))) as Product | undefined;
    if (product) {
      const baseQty = round2(req.qtyToReturn * line.conversionFactor);
      const prevStock = product.stockQuantity;
      const newStock = req.disposition === 'restock' ? round2(prevStock + baseQty) : prevStock;
      if (req.disposition === 'restock') {
        product.stockQuantity = newStock;
        product.updatedAt = now;
        tx.objectStore('products').put(product);
      }
      tx.objectStore('inventory_movements').put({
        id: generateId('mov'),
        shopId: user.shopId,
        branchId: user.branchId,
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        movementType:
          req.disposition === 'restock'
            ? 'return_restock'
            : req.disposition === 'damaged'
              ? 'return_damaged'
              : 'return_expired',
        quantityChange: req.disposition === 'restock' ? baseQty : 0,
        previousStock: prevStock,
        newStock,
        referenceType: 'return',
        referenceId: returnId,
        referenceLabel: returnNumber,
        userId: user.id,
        userName: user.fullName,
        reason: `Return (${req.disposition}) from ${sale.receiptNumber}: ${input.reason}`,
        createdAt: now,
      } satisfies InventoryMovement);
    }
  }

  // Strictly enforce refundable cap against original sale
  const maxRefundable = Math.max(0, subMoney(sale.totalAmount, sale.refundedTotal));
  if (totalRefund > maxRefundable + 0.05) {
    throw new Error('Refund exceeds refundable amount on the original sale.');
  }
  totalRefund = Math.min(totalRefund, maxRefundable);

  sale.refundedTotal = addMoney(sale.refundedTotal, totalRefund);
  sale.paymentStatus = sale.refundedTotal >= sale.totalAmount - 0.05 ? 'refunded' : 'partially_refunded';
  // If sale had an unpaid customer balance, offset balance first before cash refund
  let customerDebtOffset = 0;
  if (sale.balanceDue > 0) {
    customerDebtOffset = Math.min(sale.balanceDue, totalRefund);
    sale.balanceDue = Math.max(0, subMoney(sale.balanceDue, customerDebtOffset));
    if (sale.customerId) {
      const cust = (await reqToPromise(tx.objectStore('customers').get(sale.customerId))) as Customer | undefined;
      if (cust) {
        cust.outstandingBalance = Math.max(0, subMoney(cust.outstandingBalance, customerDebtOffset));
        cust.updatedAt = now;
        tx.objectStore('customers').put(cust);
      }
    }
  }
  tx.objectStore('sales').put(sale);

  const shifts = (await reqToPromise(tx.objectStore('cash_register_shifts').getAll())) as CashRegisterShift[];
  const openShift = shifts.find((s) => s.status === 'open');
  const netCashRefund = Math.max(0, subMoney(totalRefund, customerDebtOffset));

  const salesReturn: SalesReturn = {
    id: returnId,
    shopId: user.shopId,
    branchId: user.branchId,
    returnNumber,
    saleId: sale.id,
    receiptNumber: sale.receiptNumber,
    customerId: sale.customerId,
    customerName: sale.customerName,
    reason: input.reason,
    reasonNotes: input.reasonNotes.trim(),
    totalRefund,
    refundMethod: input.refundMethod,
    approvedById: user.id,
    approvedByName: user.fullName,
    shiftId: openShift?.id,
    createdAt: now,
  };
  tx.objectStore('sales_returns').put(salesReturn);

  if (openShift && input.refundMethod === 'cash' && netCashRefund > 0) {
    openShift.cashRefunds = addMoney(openShift.cashRefunds, netCashRefund);
    openShift.expectedCash = round2(
      openShift.openingCash +
        openShift.cashSales +
        openShift.customerCashPayments +
        openShift.cashDeposits -
        openShift.cashExpenses -
        openShift.cashRefunds -
        openShift.cashWithdrawals,
    );
    tx.objectStore('cash_register_shifts').put(openShift);
    tx.objectStore('cash_movements').put({
      id: generateId('cm'),
      shopId: user.shopId,
      shiftId: openShift.id,
      type: 'refund',
      amount: -netCashRefund,
      referenceLabel: returnNumber,
      description: `Cash refund for ${sale.receiptNumber}`,
      recordedById: user.id,
      recordedByName: user.fullName,
      createdAt: now,
    } satisfies CashMovement);
  }

  tx.objectStore('audit_logs').put({
    id: generateId('aud'),
    shopId: user.shopId,
    branchId: user.branchId,
    userId: user.id,
    userName: user.fullName,
    userRole: user.role,
    action: 'return.processed',
    entityType: 'return',
    entityId: returnId,
    summary: `Processed return ${returnNumber} against ${sale.receiptNumber} (${settings.currencySymbol}${totalRefund.toLocaleString()})`,
    createdAt: now,
  } satisfies AuditLog);

  await txComplete(tx);
  return salesReturn;
}

// =====================================
// CASH REGISTER SHIFTS
// =====================================
export async function openCashShift(user: PublicUser, openingCash: number, notes?: string): Promise<CashRegisterShift> {
  requirePermission(user, 'shifts.manage');
  const existing = await getAll<CashRegisterShift>('cash_register_shifts');
  if (existing.some((s) => s.status === 'open')) {
    throw new Error('A register shift is already open. Close it before opening a new one.');
  }
  const now = new Date().toISOString();
  const openAmt = Math.max(0, round2(openingCash));
  const shift: CashRegisterShift = {
    id: generateId('shift'),
    shopId: user.shopId,
    branchId: user.branchId,
    registerId: 'reg_1',
    registerName: 'Front Counter Register 1',
    openedById: user.id,
    openedByName: user.fullName,
    status: 'open',
    openingCash: openAmt,
    cashSales: 0,
    customerCashPayments: 0,
    cashDeposits: 0,
    cashExpenses: 0,
    cashRefunds: 0,
    cashWithdrawals: 0,
    expectedCash: openAmt,
    notes: notes?.trim(),
    openedAt: now,
  };
  await putRecord('cash_register_shifts', shift);
  await putRecord<CashMovement>('cash_movements', {
    id: generateId('cm'),
    shopId: user.shopId,
    shiftId: shift.id,
    type: 'opening',
    amount: openAmt,
    referenceLabel: 'SHIFT-OPEN',
    description: 'Opening float cash',
    recordedById: user.id,
    recordedByName: user.fullName,
    createdAt: now,
  });
  await appendAuditLog(user, 'shift.opened', 'shift', shift.id, `Opened cash register shift with ₦${openAmt.toLocaleString()}`);
  return shift;
}

export async function recordShiftCashMovement(
  user: PublicUser,
  shiftId: string,
  type: 'deposit' | 'withdrawal',
  amount: number,
  description: string,
): Promise<void> {
  requirePermission(user, 'shifts.manage');
  if (amount <= 0) throw new Error('Amount must be greater than zero.');
  const shift = await getById<CashRegisterShift>('cash_register_shifts', shiftId);
  if (!shift || shift.status !== 'open') throw new Error('No active open shift found.');

  const amt = round2(amount);
  const now = new Date().toISOString();
  if (type === 'deposit') shift.cashDeposits = addMoney(shift.cashDeposits, amt);
  else shift.cashWithdrawals = addMoney(shift.cashWithdrawals, amt);

  shift.expectedCash = round2(
    shift.openingCash +
      shift.cashSales +
      shift.customerCashPayments +
      shift.cashDeposits -
      shift.cashExpenses -
      shift.cashRefunds -
      shift.cashWithdrawals,
  );
  await putRecord('cash_register_shifts', shift);
  await putRecord<CashMovement>('cash_movements', {
    id: generateId('cm'),
    shopId: user.shopId,
    shiftId: shift.id,
    type,
    amount: type === 'deposit' ? amt : -amt,
    referenceLabel: type === 'deposit' ? 'CASH-IN' : 'CASH-OUT',
    description: description.trim() || `Cash ${type}`,
    recordedById: user.id,
    recordedByName: user.fullName,
    createdAt: now,
  });
  await appendAuditLog(user, `shift.${type}`, 'shift', shift.id, `Cash ${type}: ${amt.toLocaleString()} — ${description}`);
}

export async function closeCashShift(
  user: PublicUser,
  shiftId: string,
  actualClosingCash: number,
  notes?: string,
): Promise<CashRegisterShift> {
  requirePermission(user, 'shifts.manage');
  const shift = await getById<CashRegisterShift>('cash_register_shifts', shiftId);
  if (!shift || shift.status !== 'open') throw new Error('Shift is already closed or missing.');

  const actual = Math.max(0, round2(actualClosingCash));
  const discrepancy = subMoney(actual, shift.expectedCash);
  const now = new Date().toISOString();
  shift.actualClosingCash = actual;
  shift.discrepancy = discrepancy;
  shift.status = 'closed';
  shift.closedById = user.id;
  shift.closedByName = user.fullName;
  shift.closedAt = now;
  shift.notes = notes?.trim() || shift.notes;

  await putRecord('cash_register_shifts', shift);
  if (discrepancy < -0.01) {
    await pushNotification(
      user.shopId,
      'cash_shortage',
      'critical',
      'Cash Register Shortage Detected',
      `Shift closed by ${user.fullName} with shortage of ${Math.abs(discrepancy).toLocaleString()}.`,
      'shift',
      shift.id,
    );
  }
  await appendAuditLog(
    user,
    'shift.closed',
    'shift',
    shift.id,
    `Closed shift. Expected: ${shift.expectedCash.toLocaleString()}, Actual: ${actual.toLocaleString()}, Diff: ${discrepancy.toLocaleString()}`,
  );
  return shift;
}

// =====================================
// USERS, PROFILE & SETTINGS
// =====================================
export async function createOrUpdateEmployee(
  actor: PublicUser,
  data: {
    id?: string;
    fullName: string;
    username: string;
    email: string;
    phone: string;
    role: UserRole;
    password?: string;
    active: boolean;
    canAuthorizeReturns: boolean;
  },
): Promise<PublicUser> {
  requirePermission(actor, 'users.manage');
  const users = await getAll<UserProfile>('profiles');
  const now = new Date().toISOString();

  if (data.id) {
    const existing = users.find((u) => u.id === data.id);
    if (!existing) throw new Error('Employee not found.');
    if (existing.role === 'owner' && actor.id !== existing.id) {
      throw new Error('Cannot modify another Shop Owner account.');
    }
    let passwordHash = existing.passwordHash;
    let passwordSalt = existing.passwordSalt;
    if (data.password && data.password.length >= 6) {
      const hashed = await hashPassword(data.password);
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
    }
    const updated: UserProfile = {
      ...existing,
      fullName: data.fullName.trim(),
      phone: data.phone.trim(),
      role: existing.role === 'owner' ? 'owner' : data.role,
      active: existing.role === 'owner' ? true : data.active,
      canAuthorizeReturns: data.canAuthorizeReturns,
      passwordHash,
      passwordSalt,
      updatedAt: now,
    };
    await putRecord('profiles', updated);
    await appendAuditLog(actor, 'user.updated', 'user', updated.id, `Updated staff account "${updated.fullName}" (${updated.role})`);
    return toPublicUser(updated);
  }

  if (!data.password || data.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (users.some((u) => u.username.toLowerCase() === data.username.toLowerCase())) {
    throw new Error('Username already exists.');
  }
  if (users.some((u) => u.email.toLowerCase() === data.email.toLowerCase())) {
    throw new Error('Email address already exists.');
  }
  const subs = await getAll<BusinessSubscription>('business_subscriptions');
  const sub = subs.find((s) => s.shopId === actor.shopId);
  const check = checkLimitEntitlement(sub, 'maxEmployees', users.length);
  if (!check.allowed) throw new Error(check.reason ?? 'Employee limit reached for your plan.');

  const { hash, salt } = await hashPassword(data.password);
  const newUser: UserProfile = {
    id: generateId('user'),
    shopId: actor.shopId,
    branchId: actor.branchId,
    fullName: data.fullName.trim(),
    username: data.username.trim().toLowerCase(),
    email: data.email.trim().toLowerCase(),
    phone: data.phone.trim(),
    role: data.role,
    passwordHash: hash,
    passwordSalt: salt,
    active: data.active,
    canAuthorizeReturns: data.canAuthorizeReturns,
    createdAt: now,
    updatedAt: now,
  };
  await putRecord('profiles', newUser);
  await appendAuditLog(actor, 'user.created', 'user', newUser.id, `Added staff account "${newUser.fullName}" (${newUser.role})`);
  return toPublicUser(newUser);
}

export async function updateOwnProfile(
  user: PublicUser,
  patch: { fullName: string; phone: string; avatarUrl?: string; currentPassword?: string; newPassword?: string },
): Promise<PublicUser> {
  const existing = await getById<UserProfile>('profiles', user.id);
  if (!existing) throw new Error('Profile not found.');
  existing.fullName = patch.fullName.trim() || existing.fullName;
  existing.phone = patch.phone.trim();
  if (patch.avatarUrl !== undefined) existing.avatarUrl = patch.avatarUrl;

  if (patch.newPassword) {
    if (!patch.currentPassword) throw new Error('Enter your current password to change it.');
    const ok = await verifyPassword(patch.currentPassword, existing.passwordHash, existing.passwordSalt);
    if (!ok) throw new Error('Current password is incorrect.');
    if (patch.newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
    const hashed = await hashPassword(patch.newPassword);
    existing.passwordHash = hashed.hash;
    existing.passwordSalt = hashed.salt;
  }

  existing.updatedAt = new Date().toISOString();
  await putRecord('profiles', existing);
  await appendAuditLog(toPublicUser(existing), 'profile.updated', 'user', existing.id, `Updated own profile${patch.newPassword ? ' and password' : ''}`);
  return toPublicUser(existing);
}

export async function resetUserPasswordWithRecovery(identifier: string, newPassword: string): Promise<void> {
  const users = await getAll<UserProfile>('profiles');
  const idLower = identifier.trim().toLowerCase();
  const target = users.find((u) => u.email.toLowerCase() === idLower || u.username.toLowerCase() === idLower);
  if (!target) throw new Error('No local account matches that email or username.');
  if (newPassword.length < 6) throw new Error('Password must be at least 6 characters.');
  const { hash, salt } = await hashPassword(newPassword);
  target.passwordHash = hash;
  target.passwordSalt = salt;
  target.updatedAt = new Date().toISOString();
  await putRecord('profiles', target);
  await appendAuditLog(toPublicUser(target), 'auth.password_reset', 'user', target.id, `Reset password for ${target.username}`);
}

export async function saveShopSettings(user: PublicUser, patch: Partial<ShopSettings>): Promise<ShopSettings> {
  requirePermission(user, 'settings.manage');
  const existing = await getById<ShopSettings>('shop_settings', 'settings_main');
  if (!existing) throw new Error('Shop settings not found.');
  const updated: ShopSettings = {
    ...existing,
    ...patch,
    id: 'settings_main',
    shopId: existing.shopId,
    updatedAt: new Date().toISOString(),
  };
  await putRecord('shop_settings', updated);
  const shop = await getById<Shop>('shops', existing.shopId);
  if (shop && patch.shopName) {
    shop.name = patch.shopName;
    shop.updatedAt = updated.updatedAt;
    await putRecord('shops', shop);
  }
  await appendAuditLog(user, 'settings.updated', 'settings', updated.id, 'Updated shop settings');
  return updated;
}

export async function markNotificationRead(id: string): Promise<void> {
  const n = await getById<AppNotification>('notifications', id);
  if (!n) return;
  n.isRead = true;
  await putRecord('notifications', n);
}

export async function markAllNotificationsRead(): Promise<void> {
  const list = await getAll<AppNotification>('notifications');
  const db = await openPosDb();
  const tx = db.transaction(['notifications'], 'readwrite');
  for (const n of list) {
    if (!n.isRead) {
      n.isRead = true;
      tx.objectStore('notifications').put(n);
    }
  }
  await txComplete(tx);
}

// =====================================
// BACKUP, RESTORE & FRESH START
// =====================================
export async function exportFullBackup(user: PublicUser): Promise<Record<string, unknown>> {
  requirePermission(user, 'data.manage');
  const payload: Record<string, unknown> = {
    format: 'nairatill_backup_v1',
    exportedAt: new Date().toISOString(),
    exportedBy: user.fullName,
    stores: {},
  };
  const storesMap: Record<string, unknown[]> = {};
  for (const s of STORES) {
    const records = await getAll<unknown>(s);
    // Exclude password hashes from casual exports only? Keep intact for controlled full restore
    storesMap[s] = records;
  }
  payload.stores = storesMap;
  await appendAuditLog(user, 'data.backup_exported', 'system', 'backup', 'Exported full JSON database backup');
  return payload;
}

export async function restoreFullBackup(user: PublicUser, backup: unknown): Promise<void> {
  requirePermission(user, 'data.manage');
  if (!backup || typeof backup !== 'object') throw new Error('Invalid backup file format.');
  const b = backup as { format?: string; stores?: Record<string, unknown[]> };
  if (b.format !== 'nairatill_backup_v1' || !b.stores || typeof b.stores !== 'object') {
    throw new Error('Unrecognized backup format. Expected NairaTill v1 backup JSON.');
  }
  const db = await openPosDb();
  const tx = db.transaction([...STORES], 'readwrite');
  for (const storeName of STORES) {
    const incoming = b.stores[storeName];
    if (!Array.isArray(incoming)) continue;
    tx.objectStore(storeName).clear();
    for (const rec of incoming) {
      if (rec && typeof rec === 'object' && 'id' in rec) {
        tx.objectStore(storeName).put(rec);
      }
    }
  }
  await txComplete(tx);
}

export async function wipeDatabaseForFreshStart(): Promise<void> {
  await clearAllStores();
}

// =====================================
// EXACT FINANCIAL CALCULATIONS HELPER
// =====================================
export function computeFinancialSummary(
  snapshot: StoreSnapshot,
  startDate?: string, // YYYY-MM-DD
  endDate?: string,   // YYYY-MM-DD
) {
  const inRange = (isoOrDate: string) => {
    const d = isoOrDate.slice(0, 10);
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const filteredSales = snapshot.sales.filter((s) => inRange(s.createdAt));
  const filteredReturns = snapshot.salesReturns.filter((r) => inRange(r.createdAt));
  const filteredExpenses = snapshot.expenses.filter((e) => e.approvalStatus !== 'voided' && inRange(e.expenseDate));

  const grossSales = addMoney(...filteredSales.map((s) => s.subtotal));
  const discounts = addMoney(...filteredSales.map((s) => s.discountTotal));
  const salesReturnsTotal = addMoney(...filteredReturns.map((r) => r.totalRefund));
  const salesTotal = addMoney(...filteredSales.map((s) => s.totalAmount));
  const taxCollected = addMoney(...filteredSales.map((s) => s.taxTotal));

  // Net Sales Revenue = Sales - Discounts - Sales Returns
  const netSalesRevenue = subMoney(subMoney(grossSales, discounts), salesReturnsTotal);

  // COGS adjusted for returned items that go back to sellable stock
  const saleIds = new Set(filteredSales.map((s) => s.id));
  const grossCogs = addMoney(...snapshot.sales.filter((s) => saleIds.has(s.id)).map((s) => s.cogsTotal));
  const returnIds = new Set(filteredReturns.map((r) => r.id));
  const returnedCost = addMoney(
    ...snapshot.salesReturnItems
      .filter((ri) => returnIds.has(ri.returnId) && ri.disposition === 'restock')
      .map((ri) => ri.costAmount),
  );
  const cogs = Math.max(0, subMoney(grossCogs, returnedCost));

  // Gross Profit = Net Sales Revenue - COGS
  const grossProfit = subMoney(netSalesRevenue, cogs);
  // Operating Expenses
  const operatingExpenses = addMoney(...filteredExpenses.map((e) => e.amount));
  // Net Profit = Gross Profit - Operating Expenses
  const netProfit = subMoney(grossProfit, operatingExpenses);

  // Payment breakdown from actual payments inside date range
  const payByMethod: Record<PaymentMethod, number> = {
    cash: 0,
    bank_transfer: 0,
    pos_terminal: 0,
    credit: 0,
    other: 0,
  };
  for (const sp of snapshot.salePayments) {
    if (saleIds.has(sp.saleId)) {
      payByMethod[sp.method] = addMoney(payByMethod[sp.method], sp.amount);
    }
  }
  const customerPaymentsInRange = snapshot.customerPayments.filter((cp) => inRange(cp.createdAt));
  const cashFromDebts = addMoney(...customerPaymentsInRange.filter((cp) => cp.method === 'cash').map((cp) => cp.amount));
  const cashExpenses = addMoney(...filteredExpenses.filter((e) => e.paymentMethod === 'cash').map((e) => e.amount));
  const cashRefunds = addMoney(...filteredReturns.filter((r) => r.refundMethod === 'cash').map((r) => r.totalRefund));

  const cashBalance = subMoney(addMoney(payByMethod.cash, cashFromDebts), addMoney(cashExpenses, cashRefunds));

  const activeProducts = snapshot.products.filter((p) => p.status === 'active');
  const inventoryValueCost = addMoney(...activeProducts.map((p) => mulMoney(p.purchaseCost, p.stockQuantity)));
  const inventoryValueRetail = addMoney(...activeProducts.map((p) => mulMoney(p.sellingPrice, p.stockQuantity)));
  const lowStockCount = activeProducts.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= p.minStockLevel).length;
  const outOfStockCount = activeProducts.filter((p) => p.stockQuantity <= 0).length;
  const customerDebts = addMoney(...snapshot.customers.map((c) => c.outstandingBalance));
  const supplierBalances = addMoney(...snapshot.suppliers.map((s) => s.outstandingBalance));

  return {
    grossSales,
    salesTotal,
    discounts,
    taxCollected,
    salesReturnsTotal,
    netSalesRevenue,
    cogs,
    grossProfit,
    operatingExpenses,
    netProfit,
    transactionCount: filteredSales.length,
    payByMethod,
    cashBalance,
    inventoryValueCost,
    inventoryValueRetail,
    productCount: activeProducts.length,
    lowStockCount,
    outOfStockCount,
    customerDebts,
    supplierBalances,
    todayStr: toISODateLocal(),
  };
}
