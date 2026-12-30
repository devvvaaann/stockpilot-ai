import { PROVINCE_CONFIGS } from '../data/provinces.js';
import type {
  Ingredient,
  POItem,
  ProvinceConfig,
  ProvinceId,
  PurchaseOrder,
} from '../types/stockpilot.js';
import { withMenuPrices } from '../utils/calculations.js';

/** What the app sends to the server: the owner's numbers as they are right now. */
export interface AiState {
  provinceId: ProvinceId;
  ingredients: Ingredient[];
  orders: PurchaseOrder[];
  /** Selling prices the owner changed, by menu id. */
  menuPrices: Record<string, number>;
}

/** The same numbers, joined with the province's menus and suppliers. Every tool works on this. */
export interface Business {
  province: ProvinceConfig;
  ingredients: Ingredient[];
  orders: PurchaseOrder[];
}

const MAX_ORDERS = 40;
const STATUSES: PurchaseOrder['status'][] = [
  'Menunggu Persetujuan',
  'Terkirim ke Pemasok',
  'Diabaikan',
];

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null;
const asList = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isObject) : []);

function numberWithin(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : fallback;
}

function sanitizeIngredient(base: Ingredient, sent: Loose | undefined): Ingredient {
  if (!sent) return structuredClone(base);
  const quotes = isObject(sent.supplierQuotes) ? sent.supplierQuotes : {};
  return {
    ...base,
    currentStock: numberWithin(sent.currentStock, 0, 100_000, base.currentStock),
    tomorrowPredictedPortions: Number.isInteger(sent.tomorrowPredictedPortions)
      ? numberWithin(sent.tomorrowPredictedPortions, 1, 100_000, base.tomorrowPredictedPortions)
      : base.tomorrowPredictedPortions,
    safetyStock: numberWithin(sent.safetyStock, 0, 100_000, base.safetyStock),
    regularPrice: numberWithin(sent.regularPrice, 1, 1e8, base.regularPrice),
    marketPrice: numberWithin(sent.marketPrice, 1, 1e8, base.marketPrice),
    previousMarketPrice: numberWithin(sent.previousMarketPrice, 1, 1e8, base.previousMarketPrice),
    priceChangePct: numberWithin(sent.priceChangePct, -100, 10_000, base.priceChangePct),
    supplierQuotes: Object.fromEntries(
      Object.entries(base.supplierQuotes).map(([id, quote]) => [
        id,
        numberWithin(quotes[id], 1, 1e8, quote),
      ])
    ),
  };
}

function sanitizeOrder(province: ProvinceConfig, sent: Loose): PurchaseOrder | null {
  const supplier = province.suppliers.find((s) => s.id === sent.supplierId);
  const status = STATUSES.find((s) => s === sent.status);
  if (!supplier || !status || sent.provinceId !== province.id) return null;

  const items: POItem[] = asList(sent.items).flatMap((item) => {
    const ing = province.ingredients.find((i) => i.id === item.ingredientId);
    const qty = numberWithin(item.qty, 0.01, 100_000, 0);
    if (!ing || !qty) return [];
    const unitPrice = numberWithin(item.unitPrice, 1, 1e8, ing.marketPrice);
    return [
      { ingredientId: ing.id, name: ing.name, qty, unit: ing.unit, unitPrice, subtotal: Math.round(qty * unitPrice) },
    ];
  });
  if (!items.length) return null;

  const poNumber = String(sent.poNumber ?? '');
  const shippingCost = numberWithin(sent.shippingCost, 0, 1e8, supplier.shippingCost);
  return {
    id: String(sent.id ?? '').replace(/[^\w-]/g, '').slice(0, 60),
    poNumber: /^PO-[A-Z]{2,12}-\d{1,8}$/.test(poNumber) ? poNumber : 'PO',
    createdAt: '',
    provinceId: province.id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierCity: supplier.city,
    supplierPhone: supplier.phone,
    items,
    shippingCost,
    totalAmount: items.reduce((sum, item) => sum + item.subtotal, 0) + shippingCost,
    status,
    triggerTitle: '',
    riskBadge: '',
    agentReasoning: '',
    bepBefore: 0,
    bepAfter: 0,
    savingsAmount: 0,
  };
}

/**
 * Turns whatever arrived over the network into numbers the tools can trust.
 * Only quantities, prices and statuses are taken from the request. Names and
 * other text come from the app's own data, so nothing in a request can slip
 * instructions into the AI prompt.
 */
export function sanitizeState(raw: unknown): AiState | null {
  if (!isObject(raw) || typeof raw.provinceId !== 'string') return null;
  if (!Object.hasOwn(PROVINCE_CONFIGS, raw.provinceId)) return null;
  const province = PROVINCE_CONFIGS[raw.provinceId as ProvinceId];

  const sentIngredients = asList(raw.ingredients);
  const sentPrices = isObject(raw.menuPrices) ? raw.menuPrices : {};
  const menuPrices: Record<string, number> = {};
  for (const menu of province.menus) {
    const price = numberWithin(sentPrices[menu.id], 1, 1e8, 0);
    if (price) menuPrices[menu.id] = price;
  }

  return {
    provinceId: province.id,
    ingredients: province.ingredients.map((base) =>
      sanitizeIngredient(base, sentIngredients.find((sent) => sent.id === base.id))
    ),
    orders: asList(raw.orders)
      .slice(0, MAX_ORDERS)
      .map((order) => sanitizeOrder(province, order))
      .filter((order) => order !== null),
    menuPrices,
  };
}

export function loadBusiness(state: AiState): Business {
  return {
    province: withMenuPrices(PROVINCE_CONFIGS[state.provinceId], state.menuPrices),
    ingredients: state.ingredients,
    orders: state.orders.filter((order) => order.provinceId === state.provinceId),
  };
}
