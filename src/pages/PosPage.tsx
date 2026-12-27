import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { ReceiptModal } from '../components/ReceiptModal.tsx';
import { Button, Field, inputCls, Modal, ProductThumb } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { completeSaleTransaction, saveCustomer } from '../db/repository.ts';
import { generateId } from '../lib/crypto.ts';
import {
  addMoney,
  calculateCartTotals,
  formatCurrency,
  formatQty,
  getPaymentMethodLabel,
  mulMoney,
  round2,
  subMoney,
} from '../lib/money.ts';
import { customerSchema } from '../lib/validation.ts';
import type { PaymentMethod, Product, Sale, SaleItem, SalePayment } from '../types/pos.ts';

interface CartLine {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  unitName: string;
  conversionFactor: number;
  unitPrice: number;
  unitCost: number;
  quantity: number;
  discount: number;
}

interface HeldCart {
  id: string;
  label: string;
  customerId: string;
  orderDiscount: number;
  items: CartLine[];
  savedAt: string;
}

const HELD_KEY = 'nairatill_held_carts';

export const PosPage: React.FC = () => {
  const { user, snapshot, refresh, notify, isOnline, can } = useStore();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [orderDiscount, setOrderDiscount] = useState<number>(0);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Split payment state
  const [splitPayments, setSplitPayments] = useState<Array<{ method: PaymentMethod; amount: string; reference: string }>>([
    { method: 'cash', amount: '', reference: '' },
  ]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  // Held carts
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HELD_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [heldOpen, setHeldOpen] = useState(false);

  // Quick add customer modal
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [custForm, setCustForm] = useState({ fullName: '', phone: '+234 ', email: '', address: '', creditLimit: '0' });

  // Receipt preview
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItems, setReceiptItems] = useState<SaleItem[]>([]);
  const [receiptPayments, setReceiptPayments] = useState<SalePayment[]>([]);

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  if (!snapshot || !user) return null;
  const { settings } = snapshot;
  const sym = settings.currencySymbol;

  const activeProducts = useMemo(
    () => snapshot.products.filter((p) => p.status === 'active'),
    [snapshot.products],
  );

  const unitConversionsByProduct = useMemo(() => {
    const map = new Map<string, typeof snapshot.unitConversions>();
    for (const uc of snapshot.unitConversions) {
      const list = map.get(uc.productId) ?? [];
      list.push(uc);
      map.set(uc.productId, list);
    }
    return map;
  }, [snapshot.unitConversions]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (!q) return true;
      const convs = unitConversionsByProduct.get(p.id) ?? [];
      const convMatch = convs.some((c) => c.barcode?.toLowerCase() === q);
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        convMatch
      );
    });
  }, [activeProducts, search, categoryFilter, unitConversionsByProduct]);

  const addProductToCart = (product: Product, unitName?: string, factor = 1, price?: number) => {
    const uName = unitName ?? product.baseUnit;
    const uPrice = price ?? product.sellingPrice;
    const key = `${product.id}__${uName}`;

    // Check stock availability
    const existingBaseInCart = cart
      .filter((c) => c.productId === product.id)
      .reduce((acc, c) => acc + c.quantity * c.conversionFactor, 0);
    if (!settings.allowNegativeStock && existingBaseInCart + factor > product.stockQuantity) {
      notify('warning', 'Stock Limit Reached', `Only ${product.stockQuantity} ${product.baseUnit}(s) of ${product.name} available.`);
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: round2(next[idx].quantity + 1) };
        return next;
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          unitName: uName,
          conversionFactor: factor,
          unitPrice: uPrice,
          unitCost: mulMoney(product.purchaseCost, factor),
          quantity: 1,
          discount: 0,
        },
      ];
    });
  };

  // Barcode scanner Enter shortcut
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;

    // Exact match on product barcode or SKU
    const exactProd = activeProducts.find(
      (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q,
    );
    if (exactProd) {
      addProductToCart(exactProd);
      setSearch('');
      return;
    }
    // Exact match on conversion unit barcode (e.g. carton barcode)
    for (const uc of snapshot.unitConversions) {
      if (uc.barcode?.toLowerCase() === q) {
        const prod = activeProducts.find((p) => p.id === uc.productId);
        if (prod) {
          addProductToCart(prod, uc.unitName, uc.conversionFactor, uc.sellingPrice);
          setSearch('');
          return;
        }
      }
    }
    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearch('');
    }
  };

  const updateCartQty = (key: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.key !== key));
      return;
    }
    const line = cart.find((c) => c.key === key);
    if (!line) return;
    const prod = activeProducts.find((p) => p.id === line.productId);
    if (prod && !settings.allowNegativeStock) {
      const otherBase = cart
        .filter((c) => c.productId === prod.id && c.key !== key)
        .reduce((acc, c) => acc + c.quantity * c.conversionFactor, 0);
      if (otherBase + nextQty * line.conversionFactor > prod.stockQuantity) {
        notify('warning', 'Insufficient Stock', `Available: ${prod.stockQuantity} ${prod.baseUnit}(s).`);
        return;
      }
    }
    setCart((prev) => prev.map((c) => (c.key === key ? { ...c, quantity: round2(nextQty) } : c)));
  };

  const updateCartDiscount = (key: string, disc: number) => {
    setCart((prev) =>
      prev.map((c) => {
        if (c.key !== key) return c;
        const maxDisc = mulMoney(c.unitPrice, c.quantity);
        return { ...c, discount: Math.max(0, Math.min(maxDisc, round2(disc))) };
      }),
    );
  };

  const totals = useMemo(
    () => calculateCartTotals(cart, orderDiscount, settings.defaultTaxRate, settings.taxInclusive),
    [cart, orderDiscount, settings.defaultTaxRate, settings.taxInclusive],
  );

  const openCheckout = () => {
    if (cart.length === 0) {
      notify('warning', 'Empty Cart', 'Add at least one product before checkout.');
      return;
    }
    setSplitPayments([{ method: 'cash', amount: String(totals.totalAmount), reference: '' }]);
    setCheckoutOpen(true);
  };

  const totalTendered = addMoney(
    ...splitPayments.filter((p) => p.method !== 'credit').map((p) => Number(p.amount) || 0),
  );
  const changePreview = totalTendered > totals.totalAmount ? subMoney(totalTendered, totals.totalAmount) : 0;
  const balancePreview = totalTendered < totals.totalAmount ? subMoney(totals.totalAmount, totalTendered) : 0;

  const handleCompleteSale = async () => {
    setSubmitting(true);
    try {
      const clientTxId = generateId('tx');
      const sale = await completeSaleTransaction(user, {
        clientTxId,
        items: cart.map((c) => ({
          productId: c.productId,
          unitName: c.unitName,
          conversionFactor: c.conversionFactor,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          discount: c.discount,
        })),
        orderDiscount,
        payments: splitPayments
          .filter((p) => (Number(p.amount) || 0) > 0 && p.method !== 'credit')
          .map((p) => ({
            method: p.method,
            amount: Number(p.amount) || 0,
            reference: p.reference.trim() || undefined,
          })),
        customerId: selectedCustomerId || undefined,
        notes: orderNotes.trim() || undefined,
        isOffline: !isOnline,
      });

      // Prepare receipt from saved state before resetting cart
      const itemsSnap: SaleItem[] = cart.map((c, idx) => ({
        id: `rcp_${idx}`,
        saleId: sale.id,
        productId: c.productId,
        productName: c.productName,
        sku: c.sku,
        unitName: c.unitName,
        conversionFactor: c.conversionFactor,
        quantity: c.quantity,
        baseQuantity: c.quantity * c.conversionFactor,
        unitPrice: c.unitPrice,
        unitCost: c.unitCost,
        discount: c.discount,
        lineTotal: subMoney(mulMoney(c.unitPrice, c.quantity), c.discount),
        returnedQuantity: 0,
      }));

      const paymentsSnap: SalePayment[] = splitPayments
        .filter((p) => (Number(p.amount) || 0) > 0 && p.method !== 'credit')
        .map((p, idx) => ({
          id: `pay_${idx}`,
          saleId: sale.id,
          method: p.method,
          amount: Number(p.amount) || 0,
          reference: p.reference.trim() || undefined,
          createdAt: sale.createdAt,
        }));

      await refresh(user);
      setReceiptSale(sale);
      setReceiptItems(itemsSnap);
      setReceiptPayments(paymentsSnap);
      setCheckoutOpen(false);
      setCart([]);
      setOrderDiscount(0);
      setOrderNotes('');
      setSelectedCustomerId('');
      notify(
        'success',
        isOnline ? `Sale Complete · ${sale.receiptNumber}` : `Saved Offline · ${sale.receiptNumber}`,
        `Total: ${formatCurrency(sale.totalAmount, sym)}${sale.balanceDue > 0 ? ` · Balance due: ${formatCurrency(sale.balanceDue, sym)}` : ''}`,
      );
      searchRef.current?.focus();
    } catch (err) {
      notify('error', 'Checkout Failed', err instanceof Error ? err.message : 'Transaction was rolled back.');
    } finally {
      setSubmitting(false);
    }
  };

  const holdCurrentCart = () => {
    if (cart.length === 0) return;
    const held: HeldCart = {
      id: generateId('hold'),
      label: `${cart.length} item(s) · ${formatCurrency(totals.totalAmount, sym)}`,
      customerId: selectedCustomerId,
      orderDiscount,
      items: cart,
      savedAt: new Date().toISOString(),
    };
    const next = [held, ...heldCarts];
    setHeldCarts(next);
    localStorage.setItem(HELD_KEY, JSON.stringify(next));
    setCart([]);
    setOrderDiscount(0);
    setSelectedCustomerId('');
    notify('info', 'Transaction Held', 'You can retrieve this cart anytime from Held Sales.');
  };

  const restoreHeldCart = (held: HeldCart) => {
    setCart(held.items);
    setSelectedCustomerId(held.customerId);
    setOrderDiscount(held.orderDiscount);
    const next = heldCarts.filter((h) => h.id !== held.id);
    setHeldCarts(next);
    localStorage.setItem(HELD_KEY, JSON.stringify(next));
    setHeldOpen(false);
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = customerSchema.safeParse({
      ...custForm,
      customerType: 'retail',
      creditLimit: Number(custForm.creditLimit) || 0,
    });
    if (!parsed.success) {
      notify('error', 'Invalid Customer Details', parsed.error.issues[0]?.message);
      return;
    }
    try {
      const created = await saveCustomer(user, parsed.data);
      await refresh(user);
      setSelectedCustomerId(created.id);
      setNewCustOpen(false);
      setCustForm({ fullName: '', phone: '+234 ', email: '', address: '', creditLimit: '0' });
      notify('success', 'Customer Registered', created.fullName);
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Could not save customer.');
    }
  };

  const openShift = snapshot.shifts.find((s) => s.status === 'open');

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Left: Product Search & Selection Grid */}
      <div className="flex flex-col gap-4 xl:col-span-7 2xl:col-span-8">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Scan barcode or search product name / SKU..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
              <Barcode className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
            {heldCarts.length > 0 && (
              <Button variant="secondary" size="sm" onClick={() => setHeldOpen(true)}>
                <PauseCircle className="h-3.5 w-3.5" />
                Held ({heldCarts.length})
              </Button>
            )}
          </div>

          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                categoryFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Products ({activeProducts.length})
            </button>
            {snapshot.categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategoryFilter(cat.id)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  categoryFilter === cat.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 2xl:grid-cols-4">
          {filteredProducts.map((p) => {
            const convs = unitConversionsByProduct.get(p.id) ?? [];
            const outOfStock = p.stockQuantity <= 0 && !settings.allowNegativeStock;
            const lowStock = p.stockQuantity > 0 && p.stockQuantity <= p.minStockLevel;

            return (
              <div
                key={p.id}
                className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition ${
                  outOfStock ? 'opacity-60' : 'hover:border-slate-300 hover:shadow-xs'
                }`}
              >
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addProductToCart(p)}
                  className="flex flex-1 flex-col text-left disabled:cursor-not-allowed"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <ProductThumb
                      imageUrl={p.imageUrl}
                      name={p.name}
                      className="h-full w-full rounded-none border-0"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-3">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug text-slate-900">
                      {p.name}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">{p.sku}</p>
                    <div className="mt-auto flex items-baseline justify-between gap-1 pt-2">
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatCurrency(p.sellingPrice, sym, false)}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-medium tabular-nums ${
                          outOfStock ? 'text-red-700' : lowStock ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {outOfStock ? 'Out' : `${formatQty(p.stockQuantity)} ${p.baseUnit}`}
                      </span>
                    </div>
                  </div>
                </button>
                {convs.length > 0 && !outOfStock && (
                  <div className="flex flex-wrap gap-1 border-t border-slate-100 bg-slate-50 px-2.5 py-1.5">
                    {convs.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => addProductToCart(p, c.unitName, c.conversionFactor, c.sellingPrice)}
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-left text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                      >
                        + {c.unitName} · {formatCurrency(c.sellingPrice, sym, false)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {filteredProducts.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No matching products found. Try a different name, SKU, or barcode.
            </div>
          )}
        </div>
      </div>

      {/* Right: Shopping Cart & Checkout Panel */}
      <div className="flex flex-col xl:sticky xl:top-20 xl:col-span-5 xl:h-[calc(100vh-6.5rem)] 2xl:col-span-4">
        <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Current Cart ({cart.length})</h2>
            </div>
            <div className="flex items-center gap-1">
              {cart.length > 0 && (
                <>
                  <button
                    onClick={holdCurrentCart}
                    className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    title="Hold cart"
                  >
                    Hold
                  </button>
                  <button
                    onClick={() => { setCart([]); setOrderDiscount(0); }}
                    className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Customer Selector */}
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="">Walk-in Customer (No Account)</option>
              {snapshot.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} · {c.phone}
                  {c.outstandingBalance > 0 ? ` (Owes ${formatCurrency(c.outstandingBalance, sym, false)})` : ''}
                </option>
              ))}
            </select>
            <button
              onClick={() => setNewCustOpen(true)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              title="Register new customer"
            >
              <UserPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Cart Items */}
          <div className="flex-1 overflow-y-auto px-4 py-2">
            {cart.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-slate-400">
                <ShoppingCart className="mb-2 h-8 w-8 text-slate-300" />
                <p>Click products or scan a barcode to build the order.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {cart.map((line) => {
                  const lineGross = mulMoney(line.unitPrice, line.quantity);
                  const lineNet = subMoney(lineGross, line.discount);
                  return (
                    <div key={line.key} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-900">{line.productName}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatCurrency(line.unitPrice, sym)} / {line.unitName}
                          </p>
                        </div>
                        <button
                          onClick={() => updateCartQty(line.key, 0)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                          <button
                            onClick={() => updateCartQty(line.key, line.quantity - 1)}
                            className="p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min="0.1"
                            step="any"
                            value={line.quantity}
                            onChange={(e) => updateCartQty(line.key, Number(e.target.value))}
                            className="w-12 border-x border-slate-200 py-1 text-center font-mono text-xs tabular-nums focus:outline-none"
                          />
                          <button
                            onClick={() => updateCartQty(line.key, line.quantity + 1)}
                            className="p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        {can('pos.discount') && (
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={line.discount || ''}
                            onChange={(e) => updateCartDiscount(line.key, Number(e.target.value) || 0)}
                            placeholder="Disc"
                            title="Line discount amount"
                            className="w-20 rounded border border-slate-200 px-2 py-1 text-right font-mono text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                          />
                        )}

                        <span className="min-w-[82px] text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(lineNet, sym)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Totals & Checkout CTA */}
          <div className="border-t border-slate-200 bg-slate-50 p-4">
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(totals.subtotal, sym)}</span>
              </div>
              {can('pos.discount') && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Order Discount ({sym})</span>
                  <input
                    type="number"
                    min="0"
                    value={orderDiscount || ''}
                    onChange={(e) => setOrderDiscount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0.00"
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
              )}
              {totals.discountTotal > 0 && (
                <div className="flex justify-between text-red-700">
                  <span>Total Discount</span>
                  <span className="font-mono">-{formatCurrency(totals.discountTotal, sym)}</span>
                </div>
              )}
              {settings.defaultTaxRate > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>VAT ({settings.defaultTaxRate}% {settings.taxInclusive ? 'incl.' : 'excl.'})</span>
                  <span className="font-mono">{formatCurrency(totals.taxTotal, sym)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
                <span className="text-sm font-semibold text-slate-900">Total Payable</span>
                <span className="font-mono text-xl font-bold text-slate-900">
                  {formatCurrency(totals.totalAmount, sym)}
                </span>
              </div>
            </div>

            {!openShift && (
              <p className="mt-2 text-[11px] text-amber-700">
                No open cash register shift. Open a shift in Cash Register to track drawer cash.
              </p>
            )}

            <Button
              variant="emerald"
              size="lg"
              className="mt-3 w-full"
              disabled={cart.length === 0}
              onClick={openCheckout}
            >
              <CreditCard className="h-4 w-4" />
              {isOnline ? 'Proceed to Checkout' : 'Checkout Offline'}
            </Button>
          </div>
        </div>
      </div>

      {/* Checkout Payment Modal (Supports Split & Credit) */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Complete Checkout & Payment"
        subtitle={`Total payable: ${formatCurrency(totals.totalAmount, sym)}${!isOnline ? ' · Offline mode active' : ''}`}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          {!isOnline && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Transaction will be saved securely offline and synced when connection returns.</span>
            </div>
          )}

          {/* Quick preset cash buttons */}
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">Quick Exact / Rounded Tender</p>
            <div className="flex flex-wrap gap-2">
              {[totals.totalAmount, 5000, 10000, 20000, 50000, 100000].map((val, i) => (
                <button
                  key={`${val}-${i}`}
                  type="button"
                  onClick={() => setSplitPayments([{ method: 'cash', amount: String(val), reference: '' }])}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {i === 0 ? `Exact (${formatCurrency(val, sym, false)})` : formatCurrency(val, sym, false)}
                </button>
              ))}
            </div>
          </div>

          {/* Payment lines */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Payment Lines</span>
              <button
                type="button"
                onClick={() =>
                  setSplitPayments((prev) => [
                    ...prev,
                    { method: 'bank_transfer', amount: balancePreview > 0 ? String(balancePreview) : '', reference: '' },
                  ])
                }
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                + Split payment
              </button>
            </div>
            {splitPayments.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <select
                  value={line.method}
                  onChange={(e) =>
                    setSplitPayments((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, method: e.target.value as PaymentMethod } : p)),
                    )
                  }
                  className="col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  {settings.enabledPaymentMethods
                    .filter((m) => m !== 'credit')
                    .map((m) => (
                      <option key={m} value={m}>
                        {getPaymentMethodLabel(m)}
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={line.amount}
                  onChange={(e) =>
                    setSplitPayments((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, amount: e.target.value } : p)),
                    )
                  }
                  placeholder="Amount"
                  className="col-span-4 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums"
                />
                <input
                  value={line.reference}
                  onChange={(e) =>
                    setSplitPayments((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, reference: e.target.value } : p)),
                    )
                  }
                  placeholder="Ref (optional)"
                  className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
                <div className="col-span-1 flex items-center justify-center">
                  {splitPayments.length > 1 && (
                    <button
                      onClick={() => setSplitPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Field label="Receipt Note (optional)">
            <input
              className={inputCls}
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="e.g., Paid on delivery, VIP order"
            />
          </Field>

          <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-xs tabular-nums">
            <div>
              <p className="text-slate-500">Tendered</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">{formatCurrency(totalTendered, sym)}</p>
            </div>
            <div>
              <p className="text-slate-500">Change</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700">{formatCurrency(changePreview, sym)}</p>
            </div>
            <div>
              <p className="text-slate-500">Balance Due</p>
              <p className={`mt-0.5 font-mono text-sm font-bold ${balancePreview > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {formatCurrency(balancePreview, sym)}
              </p>
            </div>
          </div>

          {balancePreview > 0 && !selectedCustomerId && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              Select a registered customer on the cart screen to complete a partial or credit sale.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCheckoutOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="emerald"
              disabled={submitting || (balancePreview > 0 && (!selectedCustomerId || !settings.allowCreditSales))}
              onClick={handleCompleteSale}
            >
              {submitting ? 'Completing...' : 'Complete Sale & Print Receipt'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Held Carts Modal */}
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title="Held Transactions" maxWidth="max-w-md">
        <div className="space-y-2">
          {heldCarts.map((h) => (
            <div key={h.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{h.label}</p>
                <p className="text-xs text-slate-500">{new Date(h.savedAt).toLocaleTimeString()}</p>
              </div>
              <Button size="sm" onClick={() => restoreHeldCart(h)}>
                Retrieve
              </Button>
            </div>
          ))}
        </div>
      </Modal>

      {/* Quick Register Customer Modal */}
      <Modal open={newCustOpen} onClose={() => setNewCustOpen(false)} title="Quick Register Customer" maxWidth="max-w-md">
        <form onSubmit={handleQuickAddCustomer} className="space-y-3">
          <Field label="Full Name" required>
            <input
              className={inputCls}
              value={custForm.fullName}
              onChange={(e) => setCustForm({ ...custForm, fullName: e.target.value })}
              required
            />
          </Field>
          <Field label="Phone Number" required>
            <input
              className={inputCls}
              value={custForm.phone}
              onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
              required
            />
          </Field>
          <Field label="Credit Limit">
            <input
              className={inputCls}
              type="number"
              min="0"
              value={custForm.creditLimit}
              onChange={(e) => setCustForm({ ...custForm, creditLimit: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewCustOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save & Select</Button>
          </div>
        </form>
      </Modal>

      <ReceiptModal
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        items={receiptItems}
        payments={receiptPayments}
        settings={settings}
      />
    </div>
  );
};
