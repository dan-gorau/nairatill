import { hashPassword } from '../lib/crypto.ts';
import { addMoney, mulMoney, round2, toISODateLocal } from '../lib/money.ts';
import type {
  AppNotification,
  AuditLog,
  Branch,
  Brand,
  CashMovement,
  CashRegister,
  CashRegisterShift,
  Category,
  Customer,
  Expense,
  ExpenseCategory,
  InventoryMovement,
  Product,
  ProductUnitConversion,
  Purchase,
  PurchaseItem,
  PurchasePayment,
  Sale,
  SaleItem,
  SalePayment,
  Shop,
  ShopSettings,
  Supplier,
  UserProfile,
} from '../types/pos.ts';
import { clearAllStores, openPosDb, txComplete } from './indexedDb.ts';

const IMG_RICE = '/src/assets/images/prod_rice_bag_1798391810846.jpg';
const IMG_OIL = '/src/assets/images/prod_vegetable_oil_1798391811394.jpg';
const IMG_MILK = '/src/assets/images/prod_milk_tin_1798391812213.jpg';
const IMG_DETERGENT = '/src/assets/images/prod_detergent_box_1798391812840.jpg';
const IMG_WATER = '/src/assets/images/prod_bottled_water_1798391811469.jpg';

export const DEFAULT_EXPENSE_CATEGORY_NAMES = [
  'Shop Rent',
  'Electricity',
  'Transportation',
  'Staff Salaries',
  'Internet',
  'Packaging',
  'Repairs',
  'Fuel',
  'Security',
  'Marketing',
  'Bank Charges',
  'Other Expenses',
];

export async function createDefaultShopRecords(params: {
  shopName: string;
  ownerName: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerPassword: string;
  isDemoData: boolean;
}): Promise<{ shop: Shop; owner: UserProfile; settings: ShopSettings }> {
  const now = new Date().toISOString();
  const shopId = 'shop_main';
  const branchId = 'branch_main';
  const { hash, salt } = await hashPassword(params.ownerPassword);

  const shop: Shop = {
    id: shopId,
    name: params.shopName,
    branchId,
    isDemoData: params.isDemoData,
    createdAt: now,
    updatedAt: now,
  };

  const branch: Branch = {
    id: branchId,
    shopId,
    name: 'Main Store — Ikeja',
    code: 'IKJ-01',
    address: '42 Allen Avenue, Ikeja, Lagos',
    phone: params.ownerPhone,
    isMain: true,
    active: true,
    createdAt: now,
  };

  const owner: UserProfile = {
    id: 'user_owner',
    shopId,
    branchId,
    fullName: params.ownerName,
    username: params.ownerUsername.toLowerCase(),
    email: params.ownerEmail.toLowerCase(),
    phone: params.ownerPhone,
    role: 'owner',
    passwordHash: hash,
    passwordSalt: salt,
    active: true,
    canAuthorizeReturns: true,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const settings: ShopSettings = {
    id: 'settings_main',
    shopId,
    shopName: params.shopName,
    tagline: 'Quality Provisions & Everyday Essentials',
    address: '42 Allen Avenue, Ikeja, Lagos',
    phone: params.ownerPhone,
    email: params.ownerEmail,
    currencySymbol: '₦',
    currencyCode: 'NGN',
    timeZone: 'Africa/Lagos',
    dateFormat: 'DD/MM/YYYY',
    receiptPrefix: 'NT',
    nextReceiptNumber: 1001,
    nextPurchaseNumber: 501,
    nextReturnNumber: 201,
    receiptFooter: 'Thank you for shopping with us! Goods sold in good condition are returnable within 7 days with receipt.',
    thermalPaperWidth: '80',
    defaultTaxRate: 7.5,
    taxInclusive: true,
    defaultUnit: 'Piece',
    defaultLowStockThreshold: 10,
    allowNegativeStock: false,
    allowCreditSales: true,
    maxCashierDiscountPercent: 5,
    largeDiscountAlertPercent: 10,
    highExpenseAlertAmount: 100000,
    expiryWarningDays: 30,
    enabledPaymentMethods: ['cash', 'bank_transfer', 'pos_terminal', 'credit'],
    operatingHours: 'Mon–Sat: 8:00 AM – 8:00 PM · Sun: 1:00 PM – 6:00 PM',
    updatedAt: now,
  };

  const expenseCategories: ExpenseCategory[] = DEFAULT_EXPENSE_CATEGORY_NAMES.map((name, i) => ({
    id: `expcat_${i + 1}`,
    shopId,
    name,
    isDefault: true,
  }));

  const register: CashRegister = {
    id: 'reg_1',
    shopId,
    branchId,
    name: 'Front Counter Register 1',
    active: true,
  };

  const db = await openPosDb();
  const tx = db.transaction(
    ['shops', 'branches', 'profiles', 'shop_settings', 'expense_categories', 'cash_registers'],
    'readwrite',
  );
  tx.objectStore('shops').put(shop);
  tx.objectStore('branches').put(branch);
  tx.objectStore('profiles').put(owner);
  tx.objectStore('shop_settings').put(settings);
  for (const c of expenseCategories) tx.objectStore('expense_categories').put(c);
  tx.objectStore('cash_registers').put(register);
  await txComplete(tx);

  return { shop, owner, settings };
}

function daysAgoISO(daysAgo: number, hour = 11, minute = 20): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function futureDateStr(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return toISODateLocal(d);
}

export async function seedDemoStore(): Promise<void> {
  await clearAllStores();

  const { shop, owner, settings } = await createDefaultShopRecords({
    shopName: 'Harmony Retail Mart',
    ownerName: 'Adebayo Ogunleye',
    ownerUsername: 'owner',
    ownerEmail: 'owner@harmonymart.ng',
    ownerPhone: '+234 803 451 9820',
    ownerPassword: 'password123',
    isDemoData: true,
  });

  const shopId = shop.id;
  const branchId = shop.branchId;
  const now = new Date().toISOString();

  const mgrHash = await hashPassword('password123');
  const cashHash = await hashPassword('password123');

  const users: UserProfile[] = [
    owner,
    {
      id: 'user_manager',
      shopId,
      branchId,
      fullName: 'Chidinma Nwosu',
      username: 'manager',
      email: 'manager@harmonymart.ng',
      phone: '+234 809 211 4401',
      role: 'manager',
      passwordHash: mgrHash.hash,
      passwordSalt: mgrHash.salt,
      active: true,
      canAuthorizeReturns: true,
      lastLoginAt: daysAgoISO(0, 8, 5),
      createdAt: daysAgoISO(90),
      updatedAt: now,
    },
    {
      id: 'user_cashier',
      shopId,
      branchId,
      fullName: 'Ibrahim Musa',
      username: 'cashier',
      email: 'cashier@harmonymart.ng',
      phone: '+234 812 778 3319',
      role: 'cashier',
      passwordHash: cashHash.hash,
      passwordSalt: cashHash.salt,
      active: true,
      canAuthorizeReturns: false,
      lastLoginAt: daysAgoISO(0, 8, 12),
      createdAt: daysAgoISO(60),
      updatedAt: now,
    },
  ];

  const categories: Category[] = [
    { id: 'cat_grains', shopId, name: 'Grains & Staples', description: 'Rice, beans, flour, semolina, and pasta', createdAt: daysAgoISO(120) },
    { id: 'cat_oils', shopId, name: 'Cooking Oils & Condiments', description: 'Vegetable oil, palm oil, seasoning, tomato paste', createdAt: daysAgoISO(120) },
    { id: 'cat_dairy', shopId, name: 'Dairy & Breakfast', description: 'Milk, cereal, beverages, sugar, and spreads', createdAt: daysAgoISO(120) },
    { id: 'cat_beverages', shopId, name: 'Beverages & Water', description: 'Bottled water, soft drinks, juice, and malt', createdAt: daysAgoISO(120) },
    { id: 'cat_household', shopId, name: 'Household & Cleaning', description: 'Detergent, dishwashing liquid, tissue, and soap', createdAt: daysAgoISO(120) },
  ];

  const brands: Brand[] = [
    { id: 'brd_royal', shopId, name: 'Royal Stallion' },
    { id: 'brd_mama', shopId, name: 'Mama Gold' },
    { id: 'brd_peak', shopId, name: 'Peak' },
    { id: 'brd_eva', shopId, name: 'Eva Water' },
    { id: 'brd_aerial', shopId, name: 'Aerial Care' },
    { id: 'brd_golden', shopId, name: 'Golden Penny' },
  ].map((b) => ({ ...b, createdAt: daysAgoISO(120) }));

  const suppliers: Supplier[] = [
    {
      id: 'sup_1',
      shopId,
      name: 'Bola & Sons Wholesale Ltd',
      contactPerson: 'Sadiq Balogun',
      phone: '+234 802 331 9910',
      email: 'orders@bolawholesale.ng',
      address: '14 Daleko Market Road, Mushin, Lagos',
      businessInfo: 'Bulk rice, flour, cooking oil, and provisions distributor',
      outstandingBalance: 420000,
      totalPurchased: 2450000,
      createdAt: daysAgoISO(120),
      updatedAt: daysAgoISO(2),
    },
    {
      id: 'sup_2',
      shopId,
      name: 'Crestline Beverage Depot',
      contactPerson: 'Ngozi Eze',
      phone: '+234 805 612 7782',
      email: 'supply@crestlinedepot.ng',
      address: '8 Oba Akran Industrial Estate, Ikeja',
      businessInfo: 'Water, malt, milk tins, and soft drink cartons',
      outstandingBalance: 0,
      totalPurchased: 1180000,
      createdAt: daysAgoISO(110),
      updatedAt: daysAgoISO(4),
    },
    {
      id: 'sup_3',
      shopId,
      name: 'Apex Household Distributors',
      contactPerson: 'Tunde Ajayi',
      phone: '+234 818 440 2011',
      email: 'sales@apexhousehold.ng',
      address: '27 Agege Motor Road, Lagos',
      businessInfo: 'Detergents, soaps, tissue packs, and home care',
      outstandingBalance: 145000,
      totalPurchased: 790000,
      createdAt: daysAgoISO(95),
      updatedAt: daysAgoISO(5),
    },
  ];

  const customers: Customer[] = [
    {
      id: 'cust_1',
      shopId,
      fullName: 'Funke Adeyemi',
      phone: '+234 803 712 4409',
      email: 'funke.adeyemi@gmail.com',
      address: '18 Opebi Road, Ikeja',
      customerType: 'vip',
      creditLimit: 250000,
      totalPurchases: 486500,
      outstandingBalance: 45000,
      createdAt: daysAgoISO(80),
      updatedAt: daysAgoISO(1),
    },
    {
      id: 'cust_2',
      shopId,
      fullName: 'Emeka Okonkwo',
      phone: '+234 806 908 1123',
      email: 'emeka.o@yahoo.com',
      address: '5 Toyin Street, Ikeja',
      customerType: 'wholesale',
      creditLimit: 500000,
      totalPurchases: 892000,
      outstandingBalance: 82500,
      createdAt: daysAgoISO(75),
      updatedAt: daysAgoISO(2),
    },
    {
      id: 'cust_3',
      shopId,
      fullName: 'Aisha Bello',
      phone: '+234 814 221 9087',
      email: 'aisha.bello@mail.com',
      address: '33 Maryland Estate, Lagos',
      customerType: 'retail',
      creditLimit: 50000,
      totalPurchases: 124800,
      outstandingBalance: 0,
      createdAt: daysAgoISO(45),
      updatedAt: daysAgoISO(3),
    },
    {
      id: 'cust_4',
      shopId,
      fullName: 'Grace Catering Services',
      phone: '+234 809 551 7760',
      email: 'kitchen@gracecatering.ng',
      address: '11 Isaac John Street, GRA Ikeja',
      customerType: 'wholesale',
      creditLimit: 400000,
      totalPurchases: 645000,
      outstandingBalance: 0,
      createdAt: daysAgoISO(60),
      updatedAt: daysAgoISO(1),
    },
  ];

  const products: Product[] = [
    {
      id: 'prod_rice50',
      shopId,
      branchId,
      name: 'Parboiled Long Grain Rice 50kg',
      sku: 'GRN-RIC-50K',
      barcode: '6151000010014',
      categoryId: 'cat_grains',
      brandId: 'brd_royal',
      supplierId: 'sup_1',
      description: 'Premium stone-free long grain parboiled white rice, 50kg woven bag.',
      imageUrl: IMG_RICE,
      baseUnit: 'Bag',
      purchaseCost: 68000,
      sellingPrice: 78500,
      wholesalePrice: 75500,
      stockQuantity: 18,
      minStockLevel: 8,
      expiryDate: futureDateStr(240),
      status: 'active',
      createdAt: daysAgoISO(100),
      updatedAt: now,
    },
    {
      id: 'prod_oil1l',
      shopId,
      branchId,
      name: 'Pure Vegetable Cooking Oil 1L',
      sku: 'OIL-VEG-01L',
      barcode: '6151000010021',
      categoryId: 'cat_oils',
      brandId: 'brd_mama',
      supplierId: 'sup_1',
      description: 'Refined cholesterol-free vegetable oil suitable for frying and stews.',
      imageUrl: IMG_OIL,
      baseUnit: 'Bottle',
      purchaseCost: 2600,
      sellingPrice: 3400,
      wholesalePrice: 3150,
      stockQuantity: 64,
      minStockLevel: 18,
      expiryDate: futureDateStr(180),
      status: 'active',
      createdAt: daysAgoISO(100),
      updatedAt: now,
    },
    {
      id: 'prod_milk_tin',
      shopId,
      branchId,
      name: 'Full Cream Evaporated Milk 160g',
      sku: 'DRY-MLK-160',
      barcode: '6151000010038',
      categoryId: 'cat_dairy',
      brandId: 'brd_peak',
      supplierId: 'sup_2',
      description: 'Rich full cream evaporated milk tin. Sold individually or by carton (24 tins).',
      imageUrl: IMG_MILK,
      baseUnit: 'Piece',
      purchaseCost: 850,
      sellingPrice: 1200,
      wholesalePrice: 1100,
      stockQuantity: 112,
      minStockLevel: 30,
      expiryDate: futureDateStr(16),
      status: 'active',
      createdAt: daysAgoISO(100),
      updatedAt: now,
    },
    {
      id: 'prod_detergent',
      shopId,
      branchId,
      name: 'Active Wash Detergent 900g',
      sku: 'HSH-DET-900',
      barcode: '6151000010045',
      categoryId: 'cat_household',
      brandId: 'brd_aerial',
      supplierId: 'sup_3',
      description: 'High-efficiency stain removal washing powder pack.',
      imageUrl: IMG_DETERGENT,
      baseUnit: 'Pack',
      purchaseCost: 2150,
      sellingPrice: 2950,
      wholesalePrice: 2700,
      stockQuantity: 7,
      minStockLevel: 12,
      status: 'active',
      createdAt: daysAgoISO(90),
      updatedAt: now,
    },
    {
      id: 'prod_water',
      shopId,
      branchId,
      name: 'Premium Mineral Water 75cl',
      sku: 'BEV-WTR-75C',
      barcode: '6151000010052',
      categoryId: 'cat_beverages',
      brandId: 'brd_eva',
      supplierId: 'sup_2',
      description: 'Purified still mineral water bottle. Available per bottle or pack of 12.',
      imageUrl: IMG_WATER,
      baseUnit: 'Piece',
      purchaseCost: 220,
      sellingPrice: 350,
      wholesalePrice: 300,
      stockQuantity: 186,
      minStockLevel: 48,
      expiryDate: futureDateStr(200),
      status: 'active',
      createdAt: daysAgoISO(95),
      updatedAt: now,
    },
    {
      id: 'prod_pasta',
      shopId,
      branchId,
      name: 'Golden Spaghetti Pasta 500g',
      sku: 'GRN-PST-500',
      barcode: '6151000010069',
      categoryId: 'cat_grains',
      brandId: 'brd_golden',
      supplierId: 'sup_1',
      description: 'Durum wheat spaghetti pasta pack. Sell by piece or carton of 20.',
      baseUnit: 'Piece',
      purchaseCost: 780,
      sellingPrice: 1050,
      wholesalePrice: 950,
      stockQuantity: 94,
      minStockLevel: 25,
      expiryDate: futureDateStr(320),
      status: 'active',
      createdAt: daysAgoISO(85),
      updatedAt: now,
    },
    {
      id: 'prod_sugar',
      shopId,
      branchId,
      name: 'Refined Granulated Sugar 1kg',
      sku: 'DRY-SUG-01K',
      barcode: '6151000010076',
      categoryId: 'cat_dairy',
      brandId: 'brd_golden',
      supplierId: 'sup_1',
      description: 'Fine white baking and beverage sugar.',
      baseUnit: 'Pack',
      purchaseCost: 1350,
      sellingPrice: 1800,
      stockQuantity: 0,
      minStockLevel: 15,
      expiryDate: futureDateStr(190),
      status: 'active',
      createdAt: daysAgoISO(80),
      updatedAt: now,
    },
    {
      id: 'prod_rice5',
      shopId,
      branchId,
      name: 'Parboiled Rice 5kg Family Pack',
      sku: 'GRN-RIC-05K',
      barcode: '6151000010083',
      categoryId: 'cat_grains',
      brandId: 'brd_royal',
      supplierId: 'sup_1',
      description: 'Convenient 5kg family bag of stone-free parboiled rice.',
      imageUrl: IMG_RICE,
      baseUnit: 'Bag',
      purchaseCost: 7200,
      sellingPrice: 8900,
      stockQuantity: 29,
      minStockLevel: 10,
      expiryDate: futureDateStr(240),
      status: 'active',
      createdAt: daysAgoISO(80),
      updatedAt: now,
    },
    {
      id: 'prod_soap',
      shopId,
      branchId,
      name: 'Antibacterial Bar Soap 120g',
      sku: 'HSH-SOP-120',
      barcode: '6151000010090',
      categoryId: 'cat_household',
      brandId: 'brd_aerial',
      supplierId: 'sup_3',
      description: 'Refreshing herbal antibacterial bathing soap bar.',
      baseUnit: 'Piece',
      purchaseCost: 420,
      sellingPrice: 650,
      stockQuantity: 5,
      minStockLevel: 20,
      status: 'active',
      createdAt: daysAgoISO(70),
      updatedAt: now,
    },
    {
      id: 'prod_tomato',
      shopId,
      branchId,
      name: 'Double Concentrate Tomato Paste 400g',
      sku: 'OIL-TOM-400',
      barcode: '6151000010106',
      categoryId: 'cat_oils',
      brandId: 'brd_mama',
      supplierId: 'sup_1',
      description: 'Rich red cooking tomato paste tin.',
      baseUnit: 'Piece',
      purchaseCost: 1150,
      sellingPrice: 1550,
      stockQuantity: 42,
      minStockLevel: 15,
      expiryDate: futureDateStr(-4),
      status: 'active',
      createdAt: daysAgoISO(70),
      updatedAt: now,
    },
    {
      id: 'prod_juice',
      shopId,
      branchId,
      name: 'Orange Fruit Juice 1L Tetra',
      sku: 'BEV-JUC-01L',
      barcode: '6151000010113',
      categoryId: 'cat_beverages',
      brandId: 'brd_eva',
      supplierId: 'sup_2',
      description: 'Chilled 100% orange fruit juice carton.',
      baseUnit: 'Pack',
      purchaseCost: 1600,
      sellingPrice: 2250,
      stockQuantity: 34,
      minStockLevel: 12,
      expiryDate: futureDateStr(95),
      status: 'active',
      createdAt: daysAgoISO(60),
      updatedAt: now,
    },
    {
      id: 'prod_cocoa',
      shopId,
      branchId,
      name: 'Malt Cocoa Beverage Tin 400g',
      sku: 'DRY-COC-400',
      barcode: '6151000010120',
      categoryId: 'cat_dairy',
      brandId: 'brd_peak',
      supplierId: 'sup_2',
      description: 'Fortified chocolate malt breakfast drink tin.',
      baseUnit: 'Piece',
      purchaseCost: 3400,
      sellingPrice: 4300,
      stockQuantity: 22,
      minStockLevel: 8,
      expiryDate: futureDateStr(210),
      status: 'active',
      createdAt: daysAgoISO(60),
      updatedAt: now,
    },
  ];

  // Unit conversions: Carton -> Piece examples
  const unitConversions: ProductUnitConversion[] = [
    {
      id: 'uc_milk_ctn',
      productId: 'prod_milk_tin',
      unitName: 'Carton (24 Tins)',
      conversionFactor: 24,
      sellingPrice: 27600,
      wholesalePrice: 25800,
      barcode: '6151000090030',
    },
    {
      id: 'uc_water_pack',
      productId: 'prod_water',
      unitName: 'Pack (12 Bottles)',
      conversionFactor: 12,
      sellingPrice: 3900,
      wholesalePrice: 3500,
      barcode: '6151000090054',
    },
    {
      id: 'uc_pasta_ctn',
      productId: 'prod_pasta',
      unitName: 'Carton (20 Packs)',
      conversionFactor: 20,
      sellingPrice: 19800,
      wholesalePrice: 18600,
      barcode: '6151000090061',
    },
    {
      id: 'uc_oil_ctn',
      productId: 'prod_oil1l',
      unitName: 'Carton (12 Bottles)',
      conversionFactor: 12,
      sellingPrice: 38400,
      wholesalePrice: 36500,
      barcode: '6151000090023',
    },
  ];

  // Generate 14 days of realistic sales
  const sales: Sale[] = [];
  const saleItems: SaleItem[] = [];
  const salePayments: SalePayment[] = [];
  const inventoryMovements: InventoryMovement[] = [];

  const saleTemplates: Array<{
    daysAgo: number;
    hour: number;
    method: SalePayment['method'] | 'split';
    cashierIdx: number;
    customerId?: string;
    items: Array<{ productId: string; qty: number; unit?: string; factor?: number; price?: number; disc?: number }>;
    partialPaid?: number;
  }> = [
    { daysAgo: 13, hour: 10, method: 'cash', cashierIdx: 2, items: [{ productId: 'prod_rice5', qty: 2 }, { productId: 'prod_oil1l', qty: 3 }] },
    { daysAgo: 12, hour: 14, method: 'pos_terminal', cashierIdx: 2, customerId: 'cust_3', items: [{ productId: 'prod_milk_tin', qty: 1, unit: 'Carton (24 Tins)', factor: 24, price: 27600 }, { productId: 'prod_cocoa', qty: 2 }] },
    { daysAgo: 11, hour: 11, method: 'bank_transfer', cashierIdx: 1, customerId: 'cust_4', items: [{ productId: 'prod_rice50', qty: 1 }, { productId: 'prod_oil1l', qty: 1, unit: 'Carton (12 Bottles)', factor: 12, price: 38400 }] },
    { daysAgo: 10, hour: 16, method: 'cash', cashierIdx: 2, items: [{ productId: 'prod_water', qty: 4, unit: 'Pack (12 Bottles)', factor: 12, price: 3900 }, { productId: 'prod_juice', qty: 3 }] },
    { daysAgo: 9, hour: 12, method: 'pos_terminal', cashierIdx: 2, items: [{ productId: 'prod_detergent', qty: 4 }, { productId: 'prod_soap', qty: 6 }, { productId: 'prod_pasta', qty: 5 }] },
    { daysAgo: 8, hour: 15, method: 'bank_transfer', cashierIdx: 1, customerId: 'cust_2', items: [{ productId: 'prod_rice50', qty: 2 }, { productId: 'prod_pasta', qty: 2, unit: 'Carton (20 Packs)', factor: 20, price: 19800 }] },
    { daysAgo: 7, hour: 13, method: 'cash', cashierIdx: 2, items: [{ productId: 'prod_rice5', qty: 3 }, { productId: 'prod_tomato', qty: 6 }, { productId: 'prod_milk_tin', qty: 6 }] },
    { daysAgo: 6, hour: 10, method: 'split', cashierIdx: 1, customerId: 'cust_1', items: [{ productId: 'prod_rice50', qty: 1 }, { productId: 'prod_detergent', qty: 2 }, { productId: 'prod_cocoa', qty: 3 }], discTotal: 0 } as any,
    { daysAgo: 5, hour: 17, method: 'pos_terminal', cashierIdx: 2, items: [{ productId: 'prod_oil1l', qty: 5 }, { productId: 'prod_juice', qty: 6 }, { productId: 'prod_water', qty: 2, unit: 'Pack (12 Bottles)', factor: 12, price: 3900 }] },
    { daysAgo: 4, hour: 11, method: 'cash', cashierIdx: 2, customerId: 'cust_3', items: [{ productId: 'prod_rice5', qty: 4 }, { productId: 'prod_milk_tin', qty: 10 }] },
    { daysAgo: 3, hour: 14, method: 'bank_transfer', cashierIdx: 1, customerId: 'cust_4', items: [{ productId: 'prod_rice50', qty: 1 }, { productId: 'prod_tomato', qty: 10 }, { productId: 'prod_oil1l', qty: 6 }] },
    { daysAgo: 2, hour: 12, method: 'credit', cashierIdx: 1, customerId: 'cust_2', items: [{ productId: 'prod_rice50', qty: 1 }, { productId: 'prod_water', qty: 1, unit: 'Pack (12 Bottles)', factor: 12, price: 3900 }], partialPaid: 0 },
    { daysAgo: 1, hour: 16, method: 'pos_terminal', cashierIdx: 2, customerId: 'cust_1', items: [{ productId: 'prod_oil1l', qty: 4 }, { productId: 'prod_detergent', qty: 3 }, { productId: 'prod_cocoa', qty: 4 }, { productId: 'prod_pasta', qty: 8 }] },
    { daysAgo: 1, hour: 18, method: 'cash', cashierIdx: 2, items: [{ productId: 'prod_rice5', qty: 2 }, { productId: 'prod_juice', qty: 4 }, { productId: 'prod_milk_tin', qty: 8 }] },
    // Today's sales
    { daysAgo: 0, hour: 9, method: 'cash', cashierIdx: 2, items: [{ productId: 'prod_rice5', qty: 2 }, { productId: 'prod_oil1l', qty: 2 }, { productId: 'prod_milk_tin', qty: 6 }] },
    { daysAgo: 0, hour: 10, method: 'pos_terminal', cashierIdx: 2, customerId: 'cust_3', items: [{ productId: 'prod_detergent', qty: 2 }, { productId: 'prod_water', qty: 3, unit: 'Pack (12 Bottles)', factor: 12, price: 3900 }, { productId: 'prod_juice', qty: 3 }] },
    { daysAgo: 0, hour: 11, method: 'bank_transfer', cashierIdx: 1, customerId: 'cust_4', items: [{ productId: 'prod_rice50', qty: 1 }, { productId: 'prod_pasta', qty: 1, unit: 'Carton (20 Packs)', factor: 20, price: 19800 }, { productId: 'prod_tomato', qty: 4 }] },
  ];

  let receiptCounter = 984;
  let todayCashSales = 0;

  saleTemplates.forEach((tpl, idx) => {
    const saleId = `sale_demo_${idx + 1}`;
    const receiptNumber = `NT-${receiptCounter++}`;
    const cashier = users[tpl.cashierIdx];
    const cust = tpl.customerId ? customers.find((c) => c.id === tpl.customerId) : undefined;
    const createdAt = daysAgoISO(tpl.daysAgo, tpl.hour, 10 + (idx % 35));

    let subtotal = 0;
    let cogs = 0;
    let discTotal = 0;

    tpl.items.forEach((it, j) => {
      const prod = products.find((p) => p.id === it.productId)!;
      const factor = it.factor ?? 1;
      const unitName = it.unit ?? prod.baseUnit;
      const unitPrice = it.price ?? prod.sellingPrice;
      const unitCost = mulMoney(prod.purchaseCost, factor);
      const lineGross = mulMoney(unitPrice, it.qty);
      const lineDisc = it.disc ?? 0;
      const lineTotal = round2(lineGross - lineDisc);
      subtotal = addMoney(subtotal, lineGross);
      discTotal = addMoney(discTotal, lineDisc);
      cogs = addMoney(cogs, mulMoney(unitCost, it.qty));

      saleItems.push({
        id: `sitem_demo_${idx + 1}_${j + 1}`,
        saleId,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        unitName,
        conversionFactor: factor,
        quantity: it.qty,
        baseQuantity: it.qty * factor,
        unitPrice,
        unitCost,
        discount: lineDisc,
        lineTotal,
        returnedQuantity: 0,
      });

      inventoryMovements.push({
        id: `mov_demo_sale_${idx + 1}_${j + 1}`,
        shopId,
        branchId,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        movementType: 'sale',
        quantityChange: -(it.qty * factor),
        previousStock: prod.stockQuantity + it.qty * factor,
        newStock: prod.stockQuantity,
        referenceType: 'sale',
        referenceId: saleId,
        referenceLabel: receiptNumber,
        userId: cashier.id,
        userName: cashier.fullName,
        reason: 'Completed retail sale',
        createdAt,
      });
    });

    const totalAmount = round2(subtotal - discTotal);
    const taxTotal = round2(totalAmount - totalAmount / 1.075);
    let amountPaid = totalAmount;
    let balanceDue = 0;
    let paymentStatus: Sale['paymentStatus'] = 'paid';

    if (tpl.method === 'credit') {
      amountPaid = tpl.partialPaid ?? 0;
      balanceDue = round2(totalAmount - amountPaid);
      paymentStatus = amountPaid > 0 ? 'partial' : 'unpaid';
    } else if (tpl.method === 'split') {
      const cashPart = round2(totalAmount * 0.5);
      const transferPart = round2(totalAmount - cashPart);
      salePayments.push(
        { id: `spay_demo_${idx + 1}_a`, saleId, method: 'cash', amount: cashPart, createdAt },
        { id: `spay_demo_${idx + 1}_b`, saleId, method: 'bank_transfer', amount: transferPart, reference: `TRF-${202600 + idx}`, createdAt },
      );
    } else {
      salePayments.push({
        id: `spay_demo_${idx + 1}`,
        saleId,
        method: tpl.method,
        amount: amountPaid,
        reference: tpl.method === 'bank_transfer' ? `NIP-${88400 + idx}` : tpl.method === 'pos_terminal' ? `POS-${4420 + idx}` : undefined,
        createdAt,
      });
    }

    if (tpl.daysAgo === 0 && tpl.method === 'cash') {
      todayCashSales = addMoney(todayCashSales, amountPaid);
    }

    sales.push({
      id: saleId,
      shopId,
      branchId,
      receiptNumber,
      clientTxId: `demo-tx-${idx + 1}`,
      cashierId: cashier.id,
      cashierName: cashier.fullName,
      customerId: cust?.id,
      customerName: cust?.fullName,
      shiftId: tpl.daysAgo === 0 ? 'shift_open_1' : undefined,
      subtotal,
      discountTotal: discTotal,
      taxTotal,
      taxInclusive: true,
      totalAmount,
      cogsTotal: cogs,
      amountPaid,
      changeGiven: 0,
      balanceDue,
      paymentStatus,
      primaryPaymentMethod: tpl.method,
      refundedTotal: 0,
      syncStatus: 'synced',
      createdOffline: false,
      syncedAt: createdAt,
      createdAt,
    });
  });

  // Update settings nextReceiptNumber
  settings.nextReceiptNumber = receiptCounter;

  const expenses: Expense[] = [
    {
      id: 'exp_demo_1',
      shopId,
      branchId,
      title: 'Generator Diesel Fuel',
      categoryId: 'expcat_8',
      categoryName: 'Fuel',
      amount: 35000,
      expenseDate: toISODateLocal(new Date()),
      paymentMethod: 'cash',
      description: '25 litres diesel for store backup generator.',
      isRecurring: false,
      approvalStatus: 'approved',
      recordedById: owner.id,
      recordedByName: owner.fullName,
      shiftId: 'shift_open_1',
      editHistory: [],
      createdAt: daysAgoISO(0, 9, 45),
      updatedAt: daysAgoISO(0, 9, 45),
    },
    {
      id: 'exp_demo_2',
      shopId,
      branchId,
      title: 'Ikeja Electric Prepaid Token',
      categoryId: 'expcat_2',
      categoryName: 'Electricity',
      amount: 45000,
      expenseDate: toISODateLocal(new Date(Date.now() - 2 * 86400000)),
      paymentMethod: 'bank_transfer',
      description: 'Monthly store electricity unit recharge.',
      isRecurring: true,
      recurringInterval: 'monthly',
      approvalStatus: 'approved',
      recordedById: users[1].id,
      recordedByName: users[1].fullName,
      editHistory: [],
      createdAt: daysAgoISO(2, 10, 0),
      updatedAt: daysAgoISO(2, 10, 0),
    },
    {
      id: 'exp_demo_3',
      shopId,
      branchId,
      title: 'Nylon Carrier Bags Restock',
      categoryId: 'expcat_6',
      categoryName: 'Packaging',
      amount: 18500,
      expenseDate: toISODateLocal(new Date(Date.now() - 4 * 86400000)),
      paymentMethod: 'cash',
      description: 'Bulk checkout bags (medium & large bundles).',
      isRecurring: false,
      approvalStatus: 'approved',
      recordedById: users[1].id,
      recordedByName: users[1].fullName,
      editHistory: [],
      createdAt: daysAgoISO(4, 15, 20),
      updatedAt: daysAgoISO(4, 15, 20),
    },
    {
      id: 'exp_demo_4',
      shopId,
      branchId,
      title: 'Staff Monthly Salary Advance',
      categoryId: 'expcat_4',
      categoryName: 'Staff Salaries',
      amount: 120000,
      expenseDate: toISODateLocal(new Date(Date.now() - 6 * 86400000)),
      paymentMethod: 'bank_transfer',
      description: 'Mid-month payroll disbursement.',
      isRecurring: true,
      recurringInterval: 'monthly',
      approvalStatus: 'approved',
      recordedById: owner.id,
      recordedByName: owner.fullName,
      editHistory: [],
      createdAt: daysAgoISO(6, 11, 0),
      updatedAt: daysAgoISO(6, 11, 0),
    },
    {
      id: 'exp_demo_5',
      shopId,
      branchId,
      title: 'Fibre Internet Subscription',
      categoryId: 'expcat_5',
      categoryName: 'Internet',
      amount: 22000,
      expenseDate: toISODateLocal(new Date(Date.now() - 9 * 86400000)),
      paymentMethod: 'bank_transfer',
      description: 'Shop Wi-Fi & POS terminal data plan.',
      isRecurring: true,
      recurringInterval: 'monthly',
      approvalStatus: 'approved',
      recordedById: owner.id,
      recordedByName: owner.fullName,
      editHistory: [],
      createdAt: daysAgoISO(9, 10, 30),
      updatedAt: daysAgoISO(9, 10, 30),
    },
  ];

  const purchases: Purchase[] = [
    {
      id: 'po_demo_1',
      shopId,
      branchId,
      purchaseNumber: 'PO-499',
      supplierId: 'sup_1',
      supplierName: 'Bola & Sons Wholesale Ltd',
      status: 'received',
      subtotal: 1360000,
      discountAmount: 20000,
      additionalCosts: 15000,
      totalAmount: 1355000,
      amountPaid: 935000,
      balanceDue: 420000,
      expectedDate: toISODateLocal(new Date(Date.now() - 3 * 86400000)),
      notes: 'Rice 50kg & vegetable oil restock delivery.',
      createdBy: owner.fullName,
      createdAt: daysAgoISO(5, 9, 0),
      updatedAt: daysAgoISO(3, 14, 0),
    },
    {
      id: 'po_demo_2',
      shopId,
      branchId,
      purchaseNumber: 'PO-500',
      supplierId: 'sup_3',
      supplierName: 'Apex Household Distributors',
      status: 'ordered',
      subtotal: 145000,
      discountAmount: 0,
      additionalCosts: 0,
      totalAmount: 145000,
      amountPaid: 0,
      balanceDue: 145000,
      expectedDate: futureDateStr(2),
      notes: 'Urgent detergent & antibacterial soap restock.',
      createdBy: users[1].fullName,
      createdAt: daysAgoISO(1, 13, 0),
      updatedAt: daysAgoISO(1, 13, 0),
    },
  ];

  const purchaseItems: PurchaseItem[] = [
    {
      id: 'poi_1',
      purchaseId: 'po_demo_1',
      productId: 'prod_rice50',
      productName: 'Parboiled Long Grain Rice 50kg',
      sku: 'GRN-RIC-50K',
      unitName: 'Bag',
      conversionFactor: 1,
      orderedQty: 15,
      receivedQty: 15,
      unitCost: 68000,
      lineTotal: 1020000,
    },
    {
      id: 'poi_2',
      purchaseId: 'po_demo_1',
      productId: 'prod_oil1l',
      productName: 'Pure Vegetable Cooking Oil 1L',
      sku: 'OIL-VEG-01L',
      unitName: 'Bottle',
      conversionFactor: 1,
      orderedQty: 130,
      receivedQty: 130,
      unitCost: 2600,
      lineTotal: 338000,
    },
    {
      id: 'poi_3',
      purchaseId: 'po_demo_2',
      productId: 'prod_detergent',
      productName: 'Active Wash Detergent 900g',
      sku: 'HSH-DET-900',
      unitName: 'Pack',
      conversionFactor: 1,
      orderedQty: 40,
      receivedQty: 0,
      unitCost: 2150,
      lineTotal: 86000,
    },
    {
      id: 'poi_4',
      purchaseId: 'po_demo_2',
      productId: 'prod_soap',
      productName: 'Antibacterial Bar Soap 120g',
      sku: 'HSH-SOP-120',
      unitName: 'Piece',
      conversionFactor: 1,
      orderedQty: 140,
      receivedQty: 0,
      unitCost: 420,
      lineTotal: 58800,
    },
  ];

  const purchasePayments: PurchasePayment[] = [
    {
      id: 'ppay_1',
      purchaseId: 'po_demo_1',
      supplierId: 'sup_1',
      amount: 935000,
      method: 'bank_transfer',
      reference: 'NIP-SUP-49901',
      recordedBy: owner.fullName,
      createdAt: daysAgoISO(3, 14, 15),
    },
  ];

  const openShift: CashRegisterShift = {
    id: 'shift_open_1',
    shopId,
    branchId,
    registerId: 'reg_1',
    registerName: 'Front Counter Register 1',
    openedById: users[2].id,
    openedByName: users[2].fullName,
    status: 'open',
    openingCash: 50000,
    cashSales: todayCashSales,
    customerCashPayments: 0,
    cashDeposits: 0,
    cashExpenses: 35000,
    cashRefunds: 0,
    cashWithdrawals: 0,
    expectedCash: round2(50000 + todayCashSales - 35000),
    openedAt: daysAgoISO(0, 8, 10),
  };

  const cashMovements: CashMovement[] = [
    {
      id: 'cm_demo_1',
      shopId,
      shiftId: openShift.id,
      type: 'opening',
      amount: 50000,
      referenceLabel: 'SHIFT-OPEN',
      description: 'Opening float cash in drawer',
      recordedById: users[2].id,
      recordedByName: users[2].fullName,
      createdAt: daysAgoISO(0, 8, 10),
    },
    {
      id: 'cm_demo_2',
      shopId,
      shiftId: openShift.id,
      type: 'expense',
      amount: -35000,
      referenceLabel: 'EXP-FUEL',
      description: 'Generator Diesel Fuel',
      recordedById: owner.id,
      recordedByName: owner.fullName,
      createdAt: daysAgoISO(0, 9, 45),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif_1',
      shopId,
      type: 'out_of_stock',
      severity: 'critical',
      title: 'Out of Stock: Refined Granulated Sugar 1kg',
      message: 'Stock quantity has reached 0 packs. Create a purchase order to restock.',
      entityType: 'product',
      entityId: 'prod_sugar',
      isRead: false,
      createdAt: daysAgoISO(0, 8, 15),
    },
    {
      id: 'notif_2',
      shopId,
      type: 'low_stock',
      severity: 'warning',
      title: 'Low Stock: Active Wash Detergent 900g',
      message: 'Only 7 packs remaining (minimum level: 12). Purchase order PO-500 is on order.',
      entityType: 'product',
      entityId: 'prod_detergent',
      isRead: false,
      createdAt: daysAgoISO(0, 8, 30),
    },
    {
      id: 'notif_3',
      shopId,
      type: 'expired',
      severity: 'critical',
      title: 'Expired Product: Tomato Paste 400g',
      message: 'Batch expiry date passed 4 days ago. Inspect and remove expired units from shelf.',
      entityType: 'product',
      entityId: 'prod_tomato',
      isRead: false,
      createdAt: daysAgoISO(0, 8, 45),
    },
    {
      id: 'notif_4',
      shopId,
      type: 'expiring_soon',
      severity: 'warning',
      title: 'Expiring Soon: Evaporated Milk 160g',
      message: 'Current batch expires in 16 days. Prioritize FEFO shelf rotation.',
      entityType: 'product',
      entityId: 'prod_milk_tin',
      isRead: false,
      createdAt: daysAgoISO(1, 9, 0),
    },
    {
      id: 'notif_5',
      shopId,
      type: 'supplier_due',
      severity: 'info',
      title: 'Supplier Balance Due: Bola & Sons Wholesale Ltd',
      message: 'Outstanding balance of ₦420,000.00 against PO-499.',
      entityType: 'supplier',
      entityId: 'sup_1',
      isRead: false,
      createdAt: daysAgoISO(2, 11, 0),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'aud_1',
      shopId,
      branchId,
      userId: owner.id,
      userName: owner.fullName,
      userRole: owner.role,
      action: 'store.seeded',
      entityType: 'shop',
      entityId: shopId,
      summary: 'Initialized sample retail store dataset for Harmony Retail Mart',
      createdAt: now,
    },
    {
      id: 'aud_2',
      shopId,
      branchId,
      userId: users[1].id,
      userName: users[1].fullName,
      userRole: users[1].role,
      action: 'purchase.created',
      entityType: 'purchase',
      entityId: 'po_demo_2',
      summary: 'Created purchase order PO-500 for Apex Household Distributors (₦145,000.00)',
      createdAt: daysAgoISO(1, 13, 0),
    },
    {
      id: 'aud_3',
      shopId,
      branchId,
      userId: owner.id,
      userName: owner.fullName,
      userRole: owner.role,
      action: 'expense.recorded',
      entityType: 'expense',
      entityId: 'exp_demo_1',
      summary: 'Recorded cash expense: Generator Diesel Fuel (₦35,000.00)',
      createdAt: daysAgoISO(0, 9, 45),
    },
  ];

  const db = await openPosDb();
  const tx = db.transaction(
    [
      'profiles',
      'categories',
      'brands',
      'suppliers',
      'customers',
      'products',
      'unit_conversions',
      'sales',
      'sale_items',
      'sale_payments',
      'inventory_movements',
      'expenses',
      'purchases',
      'purchase_items',
      'purchase_payments',
      'cash_register_shifts',
      'cash_movements',
      'notifications',
      'audit_logs',
      'shop_settings',
    ],
    'readwrite',
  );

  for (const u of users) tx.objectStore('profiles').put(u);
  for (const c of categories) tx.objectStore('categories').put(c);
  for (const b of brands) tx.objectStore('brands').put(b);
  for (const s of suppliers) tx.objectStore('suppliers').put(s);
  for (const c of customers) tx.objectStore('customers').put(c);
  for (const p of products) tx.objectStore('products').put(p);
  for (const uc of unitConversions) tx.objectStore('unit_conversions').put(uc);
  for (const s of sales) tx.objectStore('sales').put(s);
  for (const si of saleItems) tx.objectStore('sale_items').put(si);
  for (const sp of salePayments) tx.objectStore('sale_payments').put(sp);
  for (const im of inventoryMovements) tx.objectStore('inventory_movements').put(im);
  for (const e of expenses) tx.objectStore('expenses').put(e);
  for (const po of purchases) tx.objectStore('purchases').put(po);
  for (const poi of purchaseItems) tx.objectStore('purchase_items').put(poi);
  for (const pop of purchasePayments) tx.objectStore('purchase_payments').put(pop);
  tx.objectStore('cash_register_shifts').put(openShift);
  for (const cm of cashMovements) tx.objectStore('cash_movements').put(cm);
  for (const n of notifications) tx.objectStore('notifications').put(n);
  for (const a of auditLogs) tx.objectStore('audit_logs').put(a);
  tx.objectStore('shop_settings').put(settings);

  await txComplete(tx);
}
