import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Barcode,
  Download,
  Edit2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { BarcodeSvg } from '../components/BarcodeSvg.tsx';
import { Button, EmptyState, Field, inputCls, Modal, ProductThumb } from '../components/ui.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { bulkImportProducts, saveBrand, saveCategory, saveProduct, toggleArchiveProduct } from '../db/repository.ts';
import { generateEAN13, generateSKU } from '../lib/barcode.ts';
import { downloadCsv, parseCsv } from '../lib/csv.ts';
import { formatCurrency, formatDate, formatQty } from '../lib/money.ts';
import { productSchema } from '../lib/validation.ts';
import type { Product } from '../types/pos.ts';

const UNIT_OPTIONS = ['Piece', 'Pack', 'Carton', 'Bag', 'Bottle', 'Kilogram', 'Litre', 'Meter'];

export const ProductsPage: React.FC = () => {
  const { user, snapshot, navigate, refresh, notify, can } = useStore();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'price' | 'stock'>('name');
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [labelQty, setLabelQty] = useState(6);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!snapshot || !user) return null;
  const sym = snapshot.settings.currencySymbol;
  const showCost = can('products.view_cost');
  const catMap = new Map(snapshot.categories.map((c) => [c.id, c.name]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.products
      .filter((p) => {
        if (!showArchived && p.status === 'archived') return false;
        if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
        if (stockFilter === 'low' && !(p.stockQuantity > 0 && p.stockQuantity <= p.minStockLevel)) return false;
        if (stockFilter === 'out' && p.stockQuantity > 0) return false;
        if (stockFilter === 'ok' && p.stockQuantity <= p.minStockLevel) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'price') return b.sellingPrice - a.sellingPrice;
        if (sortBy === 'stock') return a.stockQuantity - b.stockQuantity;
        return a.name.localeCompare(b.name);
      });
  }, [snapshot.products, search, catFilter, stockFilter, showArchived, sortBy]);

  const handleExport = () => {
    downloadCsv(
      'nairatill-products',
      ['Name', 'SKU', 'Barcode', 'Category', 'BaseUnit', ...(showCost ? ['PurchaseCost'] : []), 'SellingPrice', 'Stock', 'MinStock', 'ExpiryDate', 'Status'],
      filtered.map((p) => [
        p.name,
        p.sku,
        p.barcode,
        catMap.get(p.categoryId) ?? '',
        p.baseUnit,
        ...(showCost ? [p.purchaseCost] : []),
        p.sellingPrice,
        p.stockQuantity,
        p.minStockLevel,
        p.expiryDate ?? '',
        p.status,
      ]),
    );
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { rows } = parseCsv(text);
      const mapped = rows.map((r) => ({
        name: r.Name || r.name || '',
        sku: r.SKU || r.sku || '',
        barcode: r.Barcode || r.barcode || '',
        categoryName: r.Category || r.category || 'General',
        baseUnit: r.BaseUnit || r.unit || 'Piece',
        purchaseCost: Number(r.PurchaseCost || r.cost || 0),
        sellingPrice: Number(r.SellingPrice || r.price || 0),
        stockQuantity: Number(r.Stock || r.stock || 0),
        minStockLevel: Number(r.MinStock || r.minStock || 5),
      }));
      const res = await bulkImportProducts(user, mapped);
      await refresh(user);
      notify('success', 'Import Complete', `Imported ${res.imported} product(s), skipped ${res.skipped}.`);
    } catch (err) {
      notify('error', 'Import Failed', err instanceof Error ? err.message : 'Invalid CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleArchive = async (p: Product) => {
    try {
      await toggleArchiveProduct(user, p.id);
      await refresh(user);
      notify('info', p.status === 'active' ? 'Product Archived' : 'Product Restored', p.name);
    } catch (err) {
      notify('error', 'Action Failed', err instanceof Error ? err.message : 'Could not update product.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products</h1>
          <p className="text-sm text-slate-500">{filtered.length} product(s) listed</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          {can('products.manage') && (
            <>
              <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleImportCsv} />
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                Import CSV
              </Button>
              <Button variant="emerald" size="sm" onClick={() => navigate('product_new')}>
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, or barcode..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Categories</option>
          {snapshot.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="all">All Stock Status</option>
          <option value="ok">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
          <option value="name">Sort: Name</option>
          <option value="price">Sort: Price (High–Low)</option>
          <option value="stock">Sort: Stock (Low–High)</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Archived
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No products found"
          description="Add your first retail product or adjust filters."
          action={can('products.manage') ? <Button onClick={() => navigate('product_new')}>Add Product</Button> : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">SKU / Barcode</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  {showCost && <th className="px-4 py-3 text-right font-medium">Cost</th>}
                  <th className="px-4 py-3 text-right font-medium">Selling Price</th>
                  <th className="px-4 py-3 text-right font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Expiry</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isOut = p.stockQuantity <= 0;
                  const isLow = p.stockQuantity > 0 && p.stockQuantity <= p.minStockLevel;
                  const isExpired = p.expiryDate && p.expiryDate < new Date().toISOString().slice(0, 10);
                  return (
                    <tr key={p.id} className={`hover:bg-slate-50 ${p.status === 'archived' ? 'opacity-60' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <ProductThumb imageUrl={p.imageUrl} name={p.name} className="h-9 w-9" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{p.name}</p>
                            <p className="text-[11px] text-slate-500">
                              Unit: {p.baseUnit}
                              {p.status === 'archived' ? ' · Archived' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        <div>{p.sku}</div>
                        <div className="text-slate-400">{p.barcode}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{catMap.get(p.categoryId) ?? '—'}</td>
                      {showCost && (
                        <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatCurrency(p.purchaseCost, sym)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(p.sellingPrice, sym)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            isOut ? 'text-red-700' : isLow ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatQty(p.stockQuantity)}
                        </span>
                        <div className="text-[10px] text-slate-500">Min {p.minStockLevel}</div>
                      </td>
                      <td className={`px-4 py-3 font-mono text-[11px] ${isExpired ? 'font-semibold text-red-700' : 'text-slate-600'}`}>
                        {p.expiryDate ? formatDate(p.expiryDate, snapshot.settings.dateFormat) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setLabelProduct(p)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                            title="Print barcode label"
                          >
                            <Barcode className="h-3.5 w-3.5" />
                          </button>
                          {can('products.manage') && (
                            <button
                              onClick={() => navigate('product_edit', p.id)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                              title="Edit product"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {can('products.archive') && (
                            <button
                              onClick={() => handleArchive(p)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                              title={p.status === 'active' ? 'Archive' : 'Restore'}
                            >
                              {p.status === 'active' ? <Archive className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable Barcode Labels Modal */}
      <Modal
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        title={`Barcode Labels · ${labelProduct?.name ?? ''}`}
        maxWidth="max-w-xl"
      >
        {labelProduct && (
          <div className="space-y-4">
            <div className="no-print flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span>Number of labels:</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={labelQty}
                  onChange={(e) => setLabelQty(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                  className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
                />
              </div>
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print Sheet
              </Button>
            </div>
            <div className="print-area grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
              {Array.from({ length: labelQty }).map((_, i) => (
                <div key={i} className="flex flex-col items-center rounded border border-dashed border-slate-300 p-2 text-center">
                  <p className="line-clamp-1 text-[10px] font-semibold text-slate-900">{labelProduct.name}</p>
                  <p className="font-mono text-xs font-bold text-slate-900">{formatCurrency(labelProduct.sellingPrice, sym)}</p>
                  <BarcodeSvg value={labelProduct.barcode} height={32} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export const ProductFormPage: React.FC<{ productId?: string }> = ({ productId }) => {
  const { user, snapshot, navigate, refresh, notify } = useStore();
  const existing = productId ? snapshot?.products.find((p) => p.id === productId) : undefined;
  const existingConvs = productId
    ? snapshot?.unitConversions.filter((uc) => uc.productId === productId) ?? []
    : [];

  const [form, setForm] = useState({
    name: existing?.name ?? '',
    sku: existing?.sku ?? '',
    barcode: existing?.barcode ?? generateEAN13(),
    categoryId: existing?.categoryId ?? snapshot?.categories[0]?.id ?? '',
    brandId: existing?.brandId ?? '',
    supplierId: existing?.supplierId ?? '',
    description: existing?.description ?? '',
    baseUnit: existing?.baseUnit ?? snapshot?.settings.defaultUnit ?? 'Piece',
    purchaseCost: existing ? String(existing.purchaseCost) : '',
    sellingPrice: existing ? String(existing.sellingPrice) : '',
    wholesalePrice: existing?.wholesalePrice ? String(existing.wholesalePrice) : '',
    stockQuantity: existing ? String(existing.stockQuantity) : '0',
    minStockLevel: existing ? String(existing.minStockLevel) : String(snapshot?.settings.defaultLowStockThreshold ?? 10),
    expiryDate: existing?.expiryDate ?? '',
    imageUrl: existing?.imageUrl ?? '',
  });

  const [conversions, setConversions] = useState(
    existingConvs.map((c) => ({
      id: c.id,
      unitName: c.unitName,
      conversionFactor: String(c.conversionFactor),
      sellingPrice: String(c.sellingPrice),
      wholesalePrice: c.wholesalePrice ? String(c.wholesalePrice) : '',
      barcode: c.barcode ?? '',
    })),
  );
  const [saving, setSaving] = useState(false);

  if (!snapshot || !user) return null;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      notify('warning', 'Image Too Large', 'Select an image under 400KB for fast offline storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, imageUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = productSchema.safeParse({
      ...form,
      brandId: form.brandId || undefined,
      supplierId: form.supplierId || undefined,
      wholesalePrice: form.wholesalePrice ? Number(form.wholesalePrice) : undefined,
      expiryDate: form.expiryDate || undefined,
      imageUrl: form.imageUrl || undefined,
    });
    if (!parsed.success) {
      notify('error', 'Validation Error', parsed.error.issues[0]?.message);
      return;
    }

    setSaving(true);
    try {
      await saveProduct(
        user,
        { id: existing?.id, ...parsed.data },
        conversions.map((c) => ({
          id: c.id,
          unitName: c.unitName,
          conversionFactor: Number(c.conversionFactor) || 1,
          sellingPrice: Number(c.sellingPrice) || 0,
          wholesalePrice: c.wholesalePrice ? Number(c.wholesalePrice) : undefined,
          barcode: c.barcode || undefined,
        })),
      );
      await refresh(user);
      notify('success', existing ? 'Product Updated' : 'Product Added', parsed.data.name);
      navigate('products');
    } catch (err) {
      notify('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate('products')}
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Products
          </button>
          <h1 className="text-2xl font-bold text-slate-900">{existing ? 'Edit Product' : 'Add New Product'}</h1>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('products')}>Cancel</Button>
          <Button type="submit" variant="emerald" disabled={saving}>{saving ? 'Saving...' : 'Save Product'}</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Product Details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Product Name" required>
                <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </Field>
            </div>
            <Field label="SKU" required>
              <div className="flex gap-1.5">
                <input className={`${inputCls} font-mono`} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const catName = snapshot.categories.find((c) => c.id === form.categoryId)?.name ?? 'GEN';
                    setForm({ ...form, sku: generateSKU(catName, form.name || 'PRD') });
                  }}
                >
                  Gen
                </Button>
              </div>
            </Field>
            <Field label="Barcode (EAN-13)" required>
              <div className="flex gap-1.5">
                <input className={`${inputCls} font-mono`} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} required />
                <Button type="button" variant="secondary" size="sm" onClick={() => setForm({ ...form, barcode: generateEAN13() })}>
                  Gen
                </Button>
              </div>
            </Field>
            <Field label="Category" required>
              <select className={inputCls} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
                <option value="">Select category</option>
                {snapshot.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Brand">
              <select className={inputCls} value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })}>
                <option value="">No brand</option>
                {snapshot.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="Primary Supplier">
              <select className={inputCls} value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
                <option value="">No supplier</option>
                {snapshot.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Base Unit of Measure" required>
              <select className={inputCls} value={form.baseUnit} onChange={(e) => setForm({ ...form, baseUnit: e.target.value })}>
                {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <textarea className={inputCls} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
            </div>
          </div>

          {/* Unit Conversions (Carton -> Piece) */}
          <div className="border-t border-slate-200 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Selling Unit Conversions</h3>
                <p className="text-xs text-slate-500">Sell cartons or packs while deducting base {form.baseUnit.toLowerCase()}s automatically.</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setConversions((prev) => [
                    ...prev,
                    { id: '', unitName: 'Carton (12 pcs)', conversionFactor: '12', sellingPrice: '', wholesalePrice: '', barcode: '' },
                  ])
                }
              >
                + Add Unit
              </Button>
            </div>
            <div className="space-y-2">
              {conversions.map((c, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <input
                    className="col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    placeholder="Unit name"
                    value={c.unitName}
                    onChange={(e) => setConversions((p) => p.map((x, i) => (i === idx ? { ...x, unitName: e.target.value } : x)))}
                  />
                  <input
                    type="number"
                    min="2"
                    className="col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    placeholder="Qty"
                    value={c.conversionFactor}
                    onChange={(e) => setConversions((p) => p.map((x, i) => (i === idx ? { ...x, conversionFactor: e.target.value } : x)))}
                  />
                  <input
                    type="number"
                    min="0"
                    className="col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    placeholder="Price"
                    value={c.sellingPrice}
                    onChange={(e) => setConversions((p) => p.map((x, i) => (i === idx ? { ...x, sellingPrice: e.target.value } : x)))}
                  />
                  <input
                    className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs"
                    placeholder="Barcode"
                    value={c.barcode}
                    onChange={(e) => setConversions((p) => p.map((x, i) => (i === idx ? { ...x, barcode: e.target.value } : x)))}
                  />
                  <button
                    type="button"
                    onClick={() => setConversions((p) => p.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center rounded text-red-600 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Pricing, Stock & Image */}
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Pricing &amp; Inventory</h2>
            <Field label={`Purchase Cost (${snapshot.settings.currencySymbol})`} required>
              <input type="number" min="0" step="any" className={`${inputCls} font-mono`} value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} required />
            </Field>
            <Field label={`Selling Price (${snapshot.settings.currencySymbol})`} required>
              <input type="number" min="0" step="any" className={`${inputCls} font-mono`} value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} required />
            </Field>
            <Field label="Wholesale Price (optional)">
              <input type="number" min="0" step="any" className={`${inputCls} font-mono`} value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} />
            </Field>
            <Field
              label={existing ? 'Current Stock (adjust via Inventory)' : 'Opening Stock Quantity'}
              hint={existing ? 'Use Stock Adjustment so all changes stay audited.' : undefined}
            >
              <input
                type="number"
                min="0"
                step="any"
                className={`${inputCls} font-mono`}
                value={form.stockQuantity}
                disabled={Boolean(existing)}
                onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
              />
            </Field>
            <Field label="Minimum Stock Alert Level" required>
              <input type="number" min="0" className={`${inputCls} font-mono`} value={form.minStockLevel} onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })} required />
            </Field>
            <Field label="Expiry Date (optional)">
              <input type="date" className={inputCls} value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Product Image &amp; Barcode</h2>
            <div className="flex items-center gap-3">
              <ProductThumb imageUrl={form.imageUrl} name={form.name || 'Product'} className="h-16 w-16" />
              <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                Upload Image
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
            </div>
            <div className="flex justify-center rounded-lg border border-slate-100 bg-slate-50 p-3">
              <BarcodeSvg value={form.barcode} height={38} />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};

export const CategoriesPage: React.FC = () => {
  const { user, snapshot, refresh, notify } = useStore();
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [brandName, setBrandName] = useState('');

  if (!snapshot || !user) return null;

  const handleAddCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await saveCategory(user, catName, catDesc);
      setCatName('');
      setCatDesc('');
      await refresh(user);
      notify('success', 'Category Added');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to save category.');
    }
  };

  const handleAddBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    try {
      await saveBrand(user, brandName);
      setBrandName('');
      await refresh(user);
      notify('success', 'Brand Added');
    } catch (err) {
      notify('error', 'Failed', err instanceof Error ? err.message : 'Unable to save brand.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Categories &amp; Brands</h1>
        <p className="text-sm text-slate-500">Organize your retail catalog for fast POS filtering and reporting</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Categories ({snapshot.categories.length})</h2>
          <form onSubmit={handleAddCat} className="space-y-2.5">
            <input className={inputCls} value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="New category name" required />
            <div className="flex gap-2">
              <input className={inputCls} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} placeholder="Short description (optional)" />
              <Button type="submit" variant="primary" size="sm">Add</Button>
            </div>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {snapshot.categories.map((c) => {
              const count = snapshot.products.filter((p) => p.categoryId === c.id && p.status === 'active').length;
              return (
                <div key={c.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-[11px] text-slate-500">{c.description || 'No description'}</p>
                  </div>
                  <span className="font-mono text-slate-500">{count} product(s)</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Brands ({snapshot.brands.length})</h2>
          <form onSubmit={handleAddBrand} className="flex gap-2">
            <input className={inputCls} value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="New brand name" required />
            <Button type="submit" variant="primary" size="sm">Add</Button>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {snapshot.brands.map((b) => {
              const count = snapshot.products.filter((p) => p.brandId === b.id).length;
              return (
                <div key={b.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-slate-900">{b.name}</span>
                  <span className="font-mono text-slate-500">{count} product(s)</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
