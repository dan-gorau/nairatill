export const DB_NAME = 'nairatill_pos_db';
export const DB_VERSION = 2;

export const STORES = [
  // Existing POS & Inventory stores (preserved intact from v1)
  'shops',
  'branches',
  'profiles',
  'categories',
  'brands',
  'products',
  'unit_conversions',
  'suppliers',
  'customers',
  'sales',
  'sale_items',
  'sale_payments',
  'purchases',
  'purchase_items',
  'purchase_payments',
  'expenses',
  'expense_categories',
  'inventory_movements',
  'stock_adjustments',
  'sales_returns',
  'sales_return_items',
  'customer_payments',
  'supplier_payments',
  'cash_registers',
  'cash_register_shifts',
  'cash_movements',
  'notifications',
  'audit_logs',
  'shop_settings',
  'offline_sync_queue',
  // New Super Admin & SaaS Platform stores (added non-destructively in v2)
  'platform_admins',
  'platform_admin_sessions',
  'platform_login_events',
  'subscription_plans',
  'subscription_plan_versions',
  'business_tenants',
  'business_subscriptions',
  'subscription_history',
  'subscription_payments',
  'subscription_invoices',
  'subscription_refunds',
  'platform_settings',
  'platform_announcements',
  'support_tickets',
  'platform_audit_logs',
] as const;

export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openPosDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      for (const storeName of STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: 'id' });
          if (storeName === 'profiles') {
            store.createIndex('email', 'email', { unique: false });
            store.createIndex('username', 'username', { unique: false });
          } else if (storeName === 'products') {
            store.createIndex('sku', 'sku', { unique: false });
            store.createIndex('barcode', 'barcode', { unique: false });
            store.createIndex('categoryId', 'categoryId', { unique: false });
          } else if (storeName === 'sales') {
            store.createIndex('receiptNumber', 'receiptNumber', { unique: false });
            store.createIndex('clientTxId', 'clientTxId', { unique: true });
            store.createIndex('createdAt', 'createdAt', { unique: false });
          } else if (storeName === 'sale_items' || storeName === 'sale_payments') {
            store.createIndex('saleId', 'saleId', { unique: false });
          } else if (storeName === 'purchase_items' || storeName === 'purchase_payments') {
            store.createIndex('purchaseId', 'purchaseId', { unique: false });
          } else if (storeName === 'unit_conversions') {
            store.createIndex('productId', 'productId', { unique: false });
          } else if (storeName === 'inventory_movements') {
            store.createIndex('productId', 'productId', { unique: false });
            store.createIndex('createdAt', 'createdAt', { unique: false });
          } else if (storeName === 'sales_return_items') {
            store.createIndex('returnId', 'returnId', { unique: false });
          } else if (storeName === 'cash_movements') {
            store.createIndex('shiftId', 'shiftId', { unique: false });
          } else if (storeName === 'offline_sync_queue') {
            store.createIndex('clientTxId', 'clientTxId', { unique: true });
            store.createIndex('status', 'status', { unique: false });
          } else if (storeName === 'platform_admins') {
            store.createIndex('email', 'email', { unique: true });
            store.createIndex('username', 'username', { unique: true });
          } else if (storeName === 'subscription_payments') {
            store.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
            store.createIndex('shopId', 'shopId', { unique: false });
          } else if (storeName === 'business_subscriptions' || storeName === 'subscription_invoices' || storeName === 'subscription_history') {
            store.createIndex('shopId', 'shopId', { unique: false });
          } else if (storeName === 'subscription_plan_versions') {
            store.createIndex('planId', 'planId', { unique: false });
          }
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open local database.'));
    };
  });
  return dbPromise;
}

export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

export function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted and rolled back.'));
    tx.onerror = () => reject(tx.error ?? new Error('Transaction failed and rolled back.'));
  });
}

export async function getAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openPosDb();
  const tx = db.transaction(storeName, 'readonly');
  const data = await reqToPromise(tx.objectStore(storeName).getAll());
  return data as T[];
}

export async function getById<T>(storeName: StoreName, id: string): Promise<T | undefined> {
  const db = await openPosDb();
  const tx = db.transaction(storeName, 'readonly');
  const data = await reqToPromise(tx.objectStore(storeName).get(id));
  return data as T | undefined;
}

export async function getByIndex<T>(
  storeName: StoreName,
  indexName: string,
  value: IDBValidKey,
): Promise<T[]> {
  const db = await openPosDb();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index(indexName);
  const data = await reqToPromise(index.getAll(value));
  return data as T[];
}

export async function putRecord<T extends { id: string }>(storeName: StoreName, record: T): Promise<T> {
  const db = await openPosDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(record);
  await txComplete(tx);
  return record;
}

export async function clearAllStores(): Promise<void> {
  const db = await openPosDb();
  const tx = db.transaction([...STORES], 'readwrite');
  for (const storeName of STORES) {
    tx.objectStore(storeName).clear();
  }
  await txComplete(tx);
}
