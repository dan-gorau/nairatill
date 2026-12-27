import Decimal from 'decimal.js';
import type { ShopSettings } from '../types/pos.ts';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: number | string | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function round2(value: number | string | Decimal): number {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function round4(value: number | string | Decimal): number {
  return toDecimal(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}

export function addMoney(...values: Array<number | string | Decimal>): number {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDecimal(v)), new Decimal(0)).toDecimalPlaces(2).toNumber();
}

export function subMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  return toDecimal(a).minus(toDecimal(b)).toDecimalPlaces(2).toNumber();
}

export function mulMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  return toDecimal(a).times(toDecimal(b)).toDecimalPlaces(2).toNumber();
}

export function divMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  const denom = toDecimal(b);
  if (denom.isZero()) return 0;
  return toDecimal(a).dividedBy(denom).toDecimalPlaces(2).toNumber();
}

export interface CartLineInput {
  quantity: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
}

export interface CartTotals {
  subtotal: number;
  lineDiscountTotal: number;
  orderDiscount: number;
  discountTotal: number;
  taxableAmount: number;
  taxTotal: number;
  totalAmount: number;
  cogsTotal: number;
}

export function calculateCartTotals(
  lines: CartLineInput[],
  orderDiscountAmount: number,
  taxRatePercent: number,
  taxInclusive: boolean,
): CartTotals {
  let subtotalDec = new Decimal(0);
  let lineDiscountDec = new Decimal(0);
  let cogsDec = new Decimal(0);

  for (const line of lines) {
    const qty = toDecimal(line.quantity);
    const lineGross = qty.times(toDecimal(line.unitPrice));
    const lineDisc = Decimal.min(lineGross, Decimal.max(0, toDecimal(line.discount)));
    subtotalDec = subtotalDec.plus(lineGross);
    lineDiscountDec = lineDiscountDec.plus(lineDisc);
    cogsDec = cogsDec.plus(qty.times(toDecimal(line.unitCost)));
  }

  const afterLineDisc = Decimal.max(0, subtotalDec.minus(lineDiscountDec));
  const orderDiscDec = Decimal.min(afterLineDisc, Decimal.max(0, toDecimal(orderDiscountAmount)));
  const totalDiscDec = lineDiscountDec.plus(orderDiscDec);
  const netAfterDiscount = Decimal.max(0, subtotalDec.minus(totalDiscDec));
  const rate = Decimal.max(0, toDecimal(taxRatePercent)).dividedBy(100);

  let taxDec = new Decimal(0);
  let taxableDec = netAfterDiscount;
  let totalDec = netAfterDiscount;

  if (!rate.isZero()) {
    if (taxInclusive) {
      taxableDec = netAfterDiscount.dividedBy(new Decimal(1).plus(rate));
      taxDec = netAfterDiscount.minus(taxableDec);
      totalDec = netAfterDiscount;
    } else {
      taxableDec = netAfterDiscount;
      taxDec = netAfterDiscount.times(rate);
      totalDec = netAfterDiscount.plus(taxDec);
    }
  }

  return {
    subtotal: subtotalDec.toDecimalPlaces(2).toNumber(),
    lineDiscountTotal: lineDiscountDec.toDecimalPlaces(2).toNumber(),
    orderDiscount: orderDiscDec.toDecimalPlaces(2).toNumber(),
    discountTotal: totalDiscDec.toDecimalPlaces(2).toNumber(),
    taxableAmount: taxableDec.toDecimalPlaces(2).toNumber(),
    taxTotal: taxDec.toDecimalPlaces(2).toNumber(),
    totalAmount: totalDec.toDecimalPlaces(2).toNumber(),
    cogsTotal: cogsDec.toDecimalPlaces(2).toNumber(),
  };
}

export function formatCurrency(
  amount: number | string | null | undefined,
  symbol = '₦',
  showDecimals = true,
): string {
  const dec = toDecimal(amount);
  const isNeg = dec.isNegative();
  const absVal = dec.abs().toNumber();
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absVal);
  return `${isNeg ? '-' : ''}${symbol}${formatted}`;
}

export function formatCompactCurrency(amount: number, symbol = '₦'): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(1)}k`;
  return formatCurrency(amount, symbol, false);
}

export function formatQty(value: number): string {
  const dec = toDecimal(value);
  if (dec.isInteger()) return dec.toString();
  return dec.toDecimalPlaces(2).toString();
}

export function formatDate(
  isoOrDate: string | Date | undefined,
  format: ShopSettings['dateFormat'] = 'DD/MM/YYYY',
  timeZone = 'Africa/Lagos',
): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string'
    ? new Date(isoOrDate.length === 10 ? `${isoOrDate}T12:00:00Z` : isoOrDate)
    : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  if (format === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (format === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(
  iso: string | Date | undefined,
  format: ShopSettings['dateFormat'] = 'DD/MM/YYYY',
  timeZone = 'Africa/Lagos',
): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  const d = formatDate(date, format, timeZone);
  const t = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${d} ${t}`;
}

export function toISODateLocal(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'pos_terminal':
      return 'POS Terminal';
    case 'credit':
      return 'Credit';
    case 'split':
      return 'Split Payment';
    default:
      return 'Other';
  }
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'owner':
      return 'Shop Owner';
    case 'manager':
      return 'Manager';
    case 'cashier':
      return 'Cashier';
    default:
      return role;
  }
}
