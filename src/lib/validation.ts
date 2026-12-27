import { z } from 'zod';

export const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  sku: z.string().trim().min(2, 'SKU is required').max(40),
  barcode: z.string().trim().min(3, 'Barcode must be at least 3 characters').max(40),
  categoryId: z.string().min(1, 'Select a category'),
  brandId: z.string().optional(),
  supplierId: z.string().optional(),
  description: z.string().max(500).default(''),
  baseUnit: z.string().trim().min(1, 'Select a unit'),
  purchaseCost: z.coerce.number().min(0, 'Purchase cost cannot be negative'),
  sellingPrice: z.coerce.number().positive('Selling price must be greater than zero'),
  wholesalePrice: z.coerce.number().min(0).optional(),
  stockQuantity: z.coerce.number().min(0, 'Stock quantity cannot be negative'),
  minStockLevel: z.coerce.number().min(0, 'Minimum stock level cannot be negative'),
  expiryDate: z.string().optional(),
  imageUrl: z.string().optional(),
});

export const customerSchema = z.object({
  fullName: z.string().trim().min(2, 'Customer name is required').max(120),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
  email: z.string().trim().email('Invalid email').or(z.literal('')).default(''),
  address: z.string().trim().max(250).default(''),
  customerType: z.enum(['retail', 'wholesale', 'vip']).default('retail'),
  creditLimit: z.coerce.number().min(0, 'Credit limit cannot be negative').default(0),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(120),
  contactPerson: z.string().trim().max(120).default(''),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
  email: z.string().trim().email('Invalid email').or(z.literal('')).default(''),
  address: z.string().trim().max(250).default(''),
  businessInfo: z.string().trim().max(300).default(''),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(2, 'Expense title is required').max(140),
  categoryId: z.string().min(1, 'Select a category'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  expenseDate: z.string().min(8, 'Date is required'),
  paymentMethod: z.enum(['cash', 'bank_transfer', 'pos_terminal', 'other']),
  description: z.string().trim().max(500).default(''),
  isRecurring: z.boolean().default(false),
  recurringInterval: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).optional(),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  type: z.enum(['add', 'remove', 'damaged', 'expired', 'lost']),
  quantity: z.coerce.number().positive('Quantity must be greater than zero'),
  reason: z.string().trim().min(4, 'Provide a clear reason (at least 4 characters)').max(300),
});

export const userCreateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, underscore, or dash only'),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().max(30).default(''),
  role: z.enum(['owner', 'manager', 'cashier']),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  canAuthorizeReturns: z.boolean().default(false),
});

export const setupOwnerSchema = z.object({
  shopName: z.string().trim().min(2, 'Shop name is required').max(100),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, underscore, or dash only'),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().min(6, 'Phone number is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});
