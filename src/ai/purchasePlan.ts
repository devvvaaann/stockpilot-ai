import type { Ingredient, Supplier } from '../types/stockpilot.js';
import { calculateProcurementQty } from '../utils/calculations.js';
import type { Business } from './business.js';
import {
  portionCoverage,
  portionsFrom,
  roundUpQty,
  tomorrowPortions,
  waitingDraftQty,
} from './coverage.js';
import { profitOf } from './profit.js';

export interface PlanOptions {
  /** Most the owner wants to spend on all the shopping, delivery included. */
  budget?: number;
  /** Portions to prepare for, when tomorrow is busier or quieter than usual. */
  portions?: number;
  ingredientIds?: string[];
  /** Exact amounts asked for by the owner, instead of amounts worked out from the stock. */
  items?: { ingredientId: string; qty: number }[];
  /** Buy everything from this supplier. */
  supplierId?: string;
  maxSuppliers?: number;
  excludeSupplierIds?: string[];
  includeSafetyStock?: boolean;
}

export interface PlanLine {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export interface PlanOrder {
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  lines: PlanLine[];
  itemsTotal: number;
  shippingCost: number;
  total: number;
}

interface NamedQty {
  ingredientId: string;
  name: string;
  qty: number;
  unit: string;
}

export interface PurchasePlan {
  target: number;
  /** Portions the chosen ingredients cover before and after this purchase. */
  coveredBefore: number;
  coveredAfter: number;
  /** Portions the whole stall can sell before and afterwards, and what then limits it. */
  stallCoveredBefore: number;
  stallCoveredAfter: number;
  runsOutNext: { name: string; afterPortions: number };
  /** What the day earns when all portions the stall can then make are sold. */
  dayProfitBefore: number;
  dayProfitAfter: number;
  /** How much of the spare stock is included: 0 is none, 1 is all of it. */
  safetyShare: number;
  orders: PlanOrder[];
  total: number;
  shippingTotal: number;
  budget: number | null;
  budgetLeft: number | null;
  /** Cost of covering every portion, without and with spare stock. */
  needTotal: number;
  fullTotal: number;
  /** Least money that buys at least one more portion. 0 when all are covered. */
  smallestUsefulBudget: number;
  /** Least money that gets the day to break-even. Null when the stock is enough for that already, or it is out of reach. */
  breakEven: { portions: number; total: number } | null;
  postponed: NamedQty[];
  /** Goods in waiting drafts that were counted as on their way. */
  inDrafts: NamedQty[];
  /** Waiting drafts this plan takes the place of, because the budget has to cover everything. */
  replacedDrafts: { orderIds: string[]; total: number };
  overCapacity: { ingredientId: string; name: string; after: number; capacity: number; unit: string }[];
  /** The same goods from the stall's usual supplier. The saving can be negative. */
  usualSupplier: { name: string; total: number; saving: number } | null;
  /** The same goods from the cheapest single supplier, when the plan uses several. */
  singleSupplier: { name: string; total: number; extraCost: number } | null;
  skippedSuppliers: string[];
}

type Quantities = Map<Ingredient, number>;

const quote = (ing: Ingredient, supplier: Supplier) =>
  ing.supplierQuotes[supplier.id] ?? ing.marketPrice;

function priceAt(quantities: Quantities, supplier: Supplier): number {
  let total = supplier.shippingCost;
  for (const [ing, qty] of quantities) total += Math.round(qty * quote(ing, supplier));
  return total;
}

/**
 * Finds the cheapest way to divide the shopping over suppliers, delivery fees
 * included. It tries every group of suppliers (15 groups for 4 suppliers) and
 * buys each item from the cheapest one in the group, so the answer is the real
 * minimum and not an estimate.
 */
function cheapestSplit(quantities: Quantities, suppliers: Supplier[], maxSuppliers: number) {
  let best: { total: number; orders: Map<Supplier, Ingredient[]> } | null = null;

  for (let group = 1; group < 1 << suppliers.length; group++) {
    const open = suppliers.filter((_, i) => group & (1 << i));
    if (open.length > maxSuppliers) continue;

    const orders = new Map<Supplier, Ingredient[]>();
    let total = 0;
    for (const [ing, qty] of quantities) {
      const supplier = open.reduce((a, b) => (quote(ing, b) < quote(ing, a) ? b : a));
      if (!orders.has(supplier)) {
        orders.set(supplier, []);
        total += supplier.shippingCost;
      }
      orders.get(supplier)!.push(ing);
      total += Math.round(qty * quote(ing, supplier));
    }
    if (!best || total < best.total || (total === best.total && orders.size < best.orders.size)) {
      best = { total, orders };
    }
  }
  return best ?? { total: 0, orders: new Map<Supplier, Ingredient[]>() };
}

/** Largest whole number from `low` to `high` that still passes. `low` must pass. */
function largest(low: number, high: number, passes: (n: number) => boolean): number {
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (passes(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** What the shopping costs at every level, whatever the budget turns out to be. */
function shoppingFor(business: Business, options: PlanOptions) {
  const { province, ingredients } = business;
  const { budget, portions, items, includeSafetyStock = true } = options;
  const wanted = items?.map((item) => item.ingredientId) ?? options.ingredientIds;
  const chosen = ingredients.filter((i) => !wanted?.length || wanted.includes(i.id));

  // A draft is not paid for yet. With one budget for all the shopping it cannot
  // count as bought, so the plan starts over and takes the place of those drafts.
  const replaced =
    budget !== undefined && !wanted?.length
      ? business.orders.filter((order) => order.status === 'Menunggu Persetujuan')
      : [];
  const orders = business.orders.filter((order) => !replaced.includes(order));
  const drafts = waitingDraftQty(orders);
  const onHand = (ing: Ingredient) => ing.currentStock + (drafts[ing.id] ?? 0);

  const allowed = province.suppliers.filter((s) =>
    options.supplierId ? s.id === options.supplierId : !options.excludeSupplierIds?.includes(s.id)
  );
  const wellStocked = allowed.filter((s) => s.stockAvailability !== 'Terbatas');
  const suppliers = wellStocked.length ? wellStocked : allowed;
  const maxSuppliers = options.maxSuppliers ?? suppliers.length;

  const target = portions ?? tomorrowPortions(chosen);
  const coveredBefore = Math.min(
    target,
    ...chosen.map((i) => portionsFrom(onHand(i), i.recipeUsagePerPortion))
  );

  /** What to buy for a number of portions plus a share of the spare stock. */
  const quantitiesFor = (level: number, safetyShare: number): Quantities => {
    const quantities: Quantities = new Map();
    for (const ing of chosen) {
      const count = portions ? level : Math.min(level, ing.tomorrowPredictedPortions);
      const app = calculateProcurementQty(
        count, ing.recipeUsagePerPortion, ing.baseSafetyStock, onHand(ing), ing.priceChangePct
      );
      // The complete plan uses the app's own formula, so it matches the home screen.
      const qty =
        level === target && safetyShare === 1
          ? app.qtyToBuy
          : roundUpQty(
              count * ing.recipeUsagePerPortion + app.adjustedSafetyStock * safetyShare - onHand(ing)
            );
      if (qty > 0) quantities.set(ing, qty);
    }
    return quantities;
  };
  const costOf = (level: number, safetyShare: number) =>
    cheapestSplit(quantitiesFor(level, safetyShare), suppliers, maxSuppliers).total;

  const needTotal = costOf(target, 0);
  return {
    wanted,
    chosen,
    replaced,
    stall: { ...business, orders },
    drafts,
    onHand,
    allowed,
    suppliers,
    maxSuppliers,
    target,
    coveredBefore,
    quantitiesFor,
    costOf,
    needTotal,
    fullTotal: includeSafetyStock ? costOf(target, 1) : needTotal,
  };
}

/** The day when these goods are added to the stock and the drafts that count. */
const dayWith = (stall: Business, target: number, quantities: Quantities) =>
  portionCoverage(stall, {
    portions: target,
    withDrafts: true,
    extraStock: Object.fromEntries([...quantities].map(([ing, qty]) => [ing.id, qty])),
  });

export interface BudgetPoint {
  budget: number;
  /** What the stall can sell with this shopping, and what the day then earns. */
  portions: number;
  dayProfit: number;
}

export interface BudgetCurve {
  /** No shopping first, then every amount that brings one more portion, up to spare stock for all goods. */
  points: BudgetPoint[];
  /** Least money that keeps the day from making a loss. Null when it makes none, or cannot be helped. */
  breakEven: number | null;
  /** What it costs to cover every portion, without and with spare stock. */
  everything: number;
  withSpare: number;
}

/** What every amount of shopping money brings tomorrow. Waiting drafts are replaced, as with any budget. */
export function budgetCurve(business: Business): BudgetCurve {
  const { stall, target, coveredBefore, quantitiesFor, costOf, needTotal, fullTotal } = shoppingFor(
    business,
    { budget: Infinity }
  );
  const pointAt = (budget: number, quantities: Quantities): BudgetPoint => {
    const { covered, dayProfit } = dayWith(stall, target, quantities);
    return { budget, portions: covered, dayProfit };
  };

  const points = [pointAt(0, new Map())];
  for (let level = coveredBefore + 1; level <= target; level++) {
    const point = pointAt(costOf(level, 0), quantitiesFor(level, 0));
    if (points.at(-1)!.budget === point.budget) points.pop();
    points.push(point);
  }
  if (fullTotal > points.at(-1)!.budget) points.push({ ...points.at(-1)!, budget: fullTotal });

  return {
    points,
    breakEven: points[0].dayProfit < 0 ? (points.find((p) => p.dayProfit >= 0)?.budget ?? null) : null,
    everything: needTotal,
    withSpare: fullTotal,
  };
}

export function planPurchase(business: Business, options: PlanOptions = {}): PurchasePlan {
  const { province } = business;
  const { budget, items, includeSafetyStock = true } = options;
  const {
    wanted,
    chosen,
    replaced,
    stall,
    drafts,
    onHand,
    allowed,
    suppliers,
    maxSuppliers,
    target,
    coveredBefore,
    quantitiesFor,
    costOf,
    needTotal,
    fullTotal,
  } = shoppingFor(business, options);

  // Cover every portion first; only money left after that goes to spare stock.
  let level = target;
  let safetyShare = includeSafetyStock ? 1 : 0;
  if (budget !== undefined && fullTotal > budget) {
    if (needTotal <= budget) {
      safetyShare = largest(0, 100, (percent) => costOf(target, percent / 100) <= budget) / 100;
    } else {
      safetyShare = 0;
      level = largest(coveredBefore, target, (n) => costOf(n, 0) <= budget);
    }
  }

  let quantities = quantitiesFor(level, safetyShare);
  if (items) {
    quantities = new Map(
      chosen.map((ing) => [
        ing,
        items.reduce((sum, item) => sum + (item.ingredientId === ing.id ? item.qty : 0), 0),
      ])
    );
    safetyShare = 0;
    level = Math.min(
      target,
      ...chosen.map((i) => portionsFrom(onHand(i) + quantities.get(i)!, i.recipeUsagePerPortion))
    );
  }
  const split = cheapestSplit(quantities, suppliers, maxSuppliers);
  const planned = [...split.orders].map(([supplier, items]): PlanOrder => {
    const lines = items.map((ing) => {
      const qty = quantities.get(ing)!;
      const unitPrice = quote(ing, supplier);
      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        qty,
        unitPrice,
        subtotal: Math.round(qty * unitPrice),
      };
    });
    const itemsTotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
    return {
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierCity: supplier.city,
      lines,
      itemsTotal,
      shippingCost: supplier.shippingCost,
      total: itemsTotal + supplier.shippingCost,
    };
  });

  const named = (ing: Ingredient, qty: number): NamedQty => ({
    ingredientId: ing.id,
    name: ing.name,
    qty: Number(qty.toFixed(1)),
    unit: ing.unit,
  });
  const complete = items ? quantities : quantitiesFor(target, includeSafetyStock ? 1 : 0);
  const usual = province.suppliers.find((s) => s.isRegular);
  const usualTotal = usual && quantities.size ? priceAt(quantities, usual) : null;
  const [cheapestAlone] = suppliers
    .map((supplier) => ({ name: supplier.name, total: priceAt(quantities, supplier) }))
    .sort((a, b) => a.total - b.total);
  const asIs = dayWith(stall, target, new Map());
  const { bepPortions } = profitOf(business);
  const canBreakEven =
    !wanted?.length && bepPortions !== null && bepPortions <= target && asIs.dayProfit < 0;
  const afterwards = dayWith(stall, target, quantities);

  return {
    target,
    coveredBefore,
    coveredAfter: level,
    stallCoveredBefore: asIs.covered,
    stallCoveredAfter: afterwards.covered,
    runsOutNext: { name: afterwards.items[0].name, afterPortions: afterwards.items[0].coversPortions },
    dayProfitBefore: asIs.dayProfit,
    dayProfitAfter: afterwards.dayProfit,
    safetyShare,
    orders: planned,
    total: split.total,
    shippingTotal: planned.reduce((sum, order) => sum + order.shippingCost, 0),
    budget: budget ?? null,
    budgetLeft: budget === undefined ? null : budget - split.total,
    needTotal,
    fullTotal,
    smallestUsefulBudget: coveredBefore < target ? costOf(coveredBefore + 1, 0) : 0,
    breakEven: canBreakEven ? { portions: bepPortions, total: costOf(bepPortions, 0) } : null,
    postponed: [...complete]
      .map(([ing, qty]) => named(ing, qty - (quantities.get(ing) ?? 0)))
      .filter((item) => item.qty > 0),
    inDrafts: chosen.filter((ing) => drafts[ing.id]).map((ing) => named(ing, drafts[ing.id])),
    replacedDrafts: {
      orderIds: replaced.map((order) => order.id),
      total: replaced.reduce((sum, order) => sum + order.totalAmount, 0),
    },
    overCapacity: chosen.flatMap((ing) => {
      const after = Number((onHand(ing) + (quantities.get(ing) ?? 0)).toFixed(1));
      return after > ing.maxCapacity
        ? [{ ingredientId: ing.id, name: ing.name, after, capacity: ing.maxCapacity, unit: ing.unit }]
        : [];
    }),
    usualSupplier:
      usual && usualTotal !== null
        ? { name: usual.name, total: usualTotal, saving: usualTotal - split.total }
        : null,
    singleSupplier:
      planned.length > 1
        ? { ...cheapestAlone, extraCost: cheapestAlone.total - split.total }
        : null,
    skippedSuppliers: allowed.filter((s) => !suppliers.includes(s)).map((s) => s.name),
  };
}
