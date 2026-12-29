import type { Ingredient, PurchaseOrder } from '../types/stockpilot.js';
import type { Business } from './business.js';

/** Rounds up to 0.1 without letting float dust (2.2000000000000002) add an extra 0.1. */
export function roundUpQty(value: number): number {
  return Math.max(0, Math.ceil(value * 10 - 1e-6) / 10);
}

export function tomorrowPortions(ingredients: Ingredient[]): number {
  return Math.max(...ingredients.map((i) => i.tomorrowPredictedPortions));
}

/** Goods in drafts the owner has not approved yet, by ingredient id. */
export function waitingDraftQty(orders: PurchaseOrder[]): Record<string, number> {
  const waiting: Record<string, number> = {};
  for (const order of orders) {
    if (order.status !== 'Menunggu Persetujuan') continue;
    for (const item of order.items) {
      waiting[item.ingredientId] = (waiting[item.ingredientId] ?? 0) + item.qty;
    }
  }
  return waiting;
}

export function portionsFrom(stock: number, usagePerPortion: number): number {
  return Math.floor(stock / usagePerPortion + 1e-9);
}

export interface CoverageItem {
  ingredientId: string;
  name: string;
  unit: string;
  stock: number;
  /** Portions this ingredient alone would last for. */
  coversPortions: number;
  /** How much is missing to reach the target, without any spare stock. */
  shortQty: number;
}

export interface Coverage {
  target: number;
  /** Portions the stall can really sell: the ingredient that runs out first decides. */
  covered: number;
  shortPortions: number;
  /** Sorted by what runs out first. */
  items: CoverageItem[];
}

export function portionCoverage(
  business: Business,
  options: { portions?: number; withDrafts?: boolean; extraStock?: Record<string, number> } = {}
): Coverage {
  const target = options.portions ?? tomorrowPortions(business.ingredients);
  const drafts = options.withDrafts ? waitingDraftQty(business.orders) : {};

  const items = business.ingredients
    .map((ing) => {
      const stock =
        ing.currentStock + (drafts[ing.id] ?? 0) + (options.extraStock?.[ing.id] ?? 0);
      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        stock,
        coversPortions: portionsFrom(stock, ing.recipeUsagePerPortion),
        shortQty: roundUpQty(target * ing.recipeUsagePerPortion - stock),
      };
    })
    .sort((a, b) => a.coversPortions - b.coversPortions);

  const covered = Math.min(target, items[0].coversPortions);
  return { target, covered, shortPortions: target - covered, items };
}
