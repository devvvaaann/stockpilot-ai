import type { Ingredient, PurchaseOrder } from '../types/stockpilot.js';
import type { Business } from './business.js';
import { profitOf } from './profit.js';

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
  /** Portions of all dishes, in the usual mix, sold by the time this ingredient is gone. */
  coversPortions: number;
  /** How much is missing to reach the target, without any spare stock. */
  shortQty: number;
  /** For an ingredient that some dishes do without: the dishes with it, counted by themselves. */
  onlyFor: { menus: string[]; wanted: number; covers: number } | null;
}

export interface Coverage {
  target: number;
  /** Portions that can be sold. A dish stops when one of its ingredients is gone, the others go on. */
  covered: number;
  shortPortions: number;
  /** Sorted by what runs out first. */
  items: CoverageItem[];
  /** The ingredients that run out during the day, and the dishes that stop because of it. */
  stops: Stop[];
  menus: { menuId: string; name: string; wanted: number; covered: number }[];
  /** What the day earns when everything covered is sold. */
  dayProfit: number;
}

export interface Stop {
  ingredientId: string;
  name: string;
  /** Portions of all dishes sold by then. */
  afterPortions: number;
  /** The dishes that can no longer be made. */
  menus: string[];
  /** Whether no dish is left to sell. */
  endsDay: boolean;
}

/** Whole portions, without losing one to float dust. */
const whole = (portions: number) => Math.floor(portions + 1e-6);

/**
 * Sells a day in the usual mix of dishes with the given stock. Each round runs
 * until the next ingredient is gone, and then the dishes that need it drop out.
 */
function sellDay({ province, ingredients }: Business, target: number, stock: Map<string, number>) {
  const usual = province.menus.reduce((sum, menu) => sum + menu.estimatedDailyPortions, 0);
  const dishes = province.menus.map((menu) => ({
    menu,
    wanted: (menu.estimatedDailyPortions * target) / usual,
    sold: 0,
  }));
  type Dish = (typeof dishes)[number];
  const perPortion = (dish: Dish, ing: Ingredient) =>
    dish.menu.ingredients.find((item) => item.ingredientId === ing.id)?.qtyPerPortion ?? 0;
  const useOf = (ing: Ingredient, among: Dish[]) =>
    among.reduce((sum, dish) => sum + dish.wanted * perPortion(dish, ing), 0);
  // The app rounds its average use per portion, so the recipes are brought in line with it.
  const rounding = new Map(
    ingredients.map((ing) => [ing.id, (ing.recipeUsagePerPortion * target) / useOf(ing, dishes)])
  );

  const left = new Map(stock);
  const stops: Stop[] = [];
  let selling = dishes;
  let day = 0;
  while (day < 1 && selling.length) {
    const restOfDay = 1 - day;
    // How much of a day each ingredient still lasts for the dishes on sale.
    const needed = ingredients
      .map((ing) => ({ ing, use: useOf(ing, selling) * rounding.get(ing.id)! }))
      .filter(({ use }) => use > 0)
      .map(({ ing, use }) => ({ ing, use, lasts: left.get(ing.id)! / use }));
    const part = Math.min(restOfDay, ...needed.map(({ lasts }) => lasts));
    const gone = needed
      .filter(({ lasts }) => lasts < restOfDay - 1e-9 && lasts <= part + 1e-9)
      .map(({ ing }) => ing);

    for (const { ing, use } of needed) left.set(ing.id, left.get(ing.id)! - use * part);
    for (const dish of selling) dish.sold += dish.wanted * part;
    day += part;
    if (!gone.length) break;
    const goOn = selling.filter((dish) => gone.every((ing) => perPortion(dish, ing) === 0));
    const afterPortions = whole(dishes.reduce((sum, dish) => sum + dish.sold, 0));
    for (const ing of gone) {
      stops.push({
        ingredientId: ing.id,
        name: ing.name,
        afterPortions,
        menus: selling.filter((dish) => perPortion(dish, ing) > 0).map((dish) => dish.menu.name),
        endsDay: goOn.length === 0,
      });
    }
    selling = goOn;
  }
  return { dishes, stops };
}

export function portionCoverage(
  business: Business,
  options: { portions?: number; withDrafts?: boolean; extraStock?: Record<string, number> } = {}
): Coverage {
  const { ingredients, province } = business;
  const target = options.portions ?? tomorrowPortions(ingredients);
  const drafts = options.withDrafts ? waitingDraftQty(business.orders) : {};
  const stock = new Map(
    ingredients.map((ing) => [
      ing.id,
      ing.currentStock + (drafts[ing.id] ?? 0) + (options.extraStock?.[ing.id] ?? 0),
    ])
  );
  const { dishes, stops } = sellDay(business, target, stock);

  const items = ingredients
    .map((ing): CoverageItem => {
      const qty = stock.get(ing.id)!;
      const withIt = dishes.filter((dish) => dish.menu.ingredients.some((i) => i.ingredientId === ing.id));
      const wanted = withIt.reduce((sum, dish) => sum + dish.wanted, 0);
      const covers = qty / ing.recipeUsagePerPortion;
      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        stock: qty,
        coversPortions: whole(covers),
        shortQty: roundUpQty(target * ing.recipeUsagePerPortion - qty),
        onlyFor:
          withIt.length < province.menus.length
            ? {
                menus: withIt.map((dish) => dish.menu.name),
                wanted: Math.round(wanted),
                covers: whole((covers * wanted) / target),
              }
            : null,
      };
    })
    .sort((a, b) => a.coversPortions - b.coversPortions);

  const sold = dishes.reduce((sum, dish) => sum + dish.sold, 0);
  const covered = whole(sold);
  const { menus, fixedCost } = profitOf(business);
  const earned = dishes.reduce((sum, dish, i) => sum + dish.sold * menus[i].profitPerPortion, 0);
  return {
    target,
    covered,
    shortPortions: target - covered,
    items,
    stops,
    menus: dishes.map((dish) => ({
      menuId: dish.menu.id,
      name: dish.menu.name,
      wanted: Math.round(dish.wanted),
      covered: whole(dish.sold),
    })),
    dayProfit: Math.round((sold > 0 ? (earned * covered) / sold : 0) - fixedCost),
  };
}
