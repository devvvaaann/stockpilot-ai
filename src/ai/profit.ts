import type { Ingredient } from '../types/stockpilot.js';
import { calculateMenuHPP, formatRupiah, withMenuPrices } from '../utils/calculations.js';
import type { Business } from './business.js';

export interface MenuProfit {
  menuId: string;
  name: string;
  price: number;
  hpp: number;
  /** Selling price minus HPP. Negative when the dish loses money. */
  profitPerPortion: number;
  marginPct: number;
  dailyPortions: number;
}

export interface ProfitSummary {
  portions: number;
  fixedCost: number;
  dailyProfit: number;
  marginPct: number;
  /** Portions needed to cover the fixed costs, or null when every portion loses money. */
  bepPortions: number | null;
  menus: MenuProfit[];
}

export interface PriceChange {
  newPrice?: number;
  changePct?: number;
}

export interface WhatIf {
  ingredientPrices?: ({ ingredientId: string } & PriceChange)[];
  menuPrices?: ({ menuId: string } & PriceChange)[];
  portions?: number;
  volumeChangePct?: number;
  fixedCost?: number;
}

export interface ProfitSimulation {
  changes: string[];
  before: ProfitSummary;
  after: ProfitSummary;
  profitChange: number;
  /** Highest price of each changed ingredient at which the day still makes no loss. */
  limits: { ingredientId: string; name: string; unit: string; maxPrice: number }[];
}

export interface MenuPriceAdvice {
  menuId: string;
  name: string;
  currentPrice: number;
  /** Cost per portion before and after the change in ingredient prices. */
  hppBefore: number;
  hpp: number;
  profitPerPortion: number;
  marginPct: number;
  suggestedPrice: number;
  newProfitPerPortion: number;
  newMarginPct: number;
  dailyPortions: number;
  /** Portions at the new price that earn what the dish earned before ingredients got dearer. */
  portionsForSameProfit: number;
}

/** Menu prices on the board go up in steps of Rp500. */
export const PRICE_STEP = 500;

const percentOf = (part: number, whole: number) => Number(((part / whole) * 100).toFixed(1));
const changed = (price: number, change: PriceChange) =>
  change.newPrice ?? Math.round(price * (1 + (change.changePct ?? 0) / 100));

export function profitOf(
  business: Business,
  options: { portions?: number; fixedCost?: number } = {}
): ProfitSummary {
  const { province, ingredients } = business;
  const menus = province.menus.map((menu): MenuProfit => {
    const hpp = calculateMenuHPP(menu, ingredients);
    const profitPerPortion = menu.sellingPrice - hpp;
    return {
      menuId: menu.id,
      name: menu.name,
      price: menu.sellingPrice,
      hpp,
      profitPerPortion,
      marginPct: percentOf(profitPerPortion, menu.sellingPrice),
      dailyPortions: menu.estimatedDailyPortions,
    };
  });

  const usualPortions = menus.reduce((sum, m) => sum + m.dailyPortions, 0);
  const earned = menus.reduce((sum, m) => sum + m.profitPerPortion * m.dailyPortions, 0);
  const revenue = menus.reduce((sum, m) => sum + m.price * m.dailyPortions, 0);
  const portions = options.portions ?? usualPortions;
  const fixedCost = options.fixedCost ?? province.dailyFixedCost;
  const perPortion = earned / usualPortions;

  return {
    portions,
    fixedCost,
    dailyProfit: Math.round(perPortion * portions - fixedCost),
    marginPct: percentOf(earned, revenue),
    bepPortions: perPortion > 0 ? Math.ceil(fixedCost / perPortion) : null,
    menus,
  };
}

function withIngredientPrices(
  ingredients: Ingredient[],
  changes: WhatIf['ingredientPrices'] = []
): Ingredient[] {
  return ingredients.map((ing) => {
    const change = changes.find((c) => c.ingredientId === ing.id);
    return change ? { ...ing, marketPrice: changed(ing.marketPrice, change) } : ing;
  });
}

/** Kilos or litres of an ingredient that the usual sales of all dishes use up in a day. */
function dailyUse(business: Business, ingredientId: string): number {
  return business.province.menus.reduce((sum, menu) => {
    const item = menu.ingredients.find((i) => i.ingredientId === ingredientId);
    return sum + (item?.qtyPerPortion ?? 0) * menu.estimatedDailyPortions;
  }, 0);
}

/** The highest price of one ingredient, in steps of Rp100, at which the day still makes no loss. */
function highestPrice(
  business: Business,
  ingredientId: string,
  conditions: { portions: number; fixedCost?: number }
): number | null {
  const ing = business.ingredients.find((i) => i.id === ingredientId)!;
  const use = dailyUse(business, ingredientId) * (conditions.portions / profitOf(business).portions);
  if (!use) return null;
  const profitAt = (newPrice: number) =>
    profitOf(
      {
        ...business,
        ingredients: withIngredientPrices(business.ingredients, [{ ingredientId, newPrice }]),
      },
      conditions
    ).dailyProfit;
  let price = Math.floor((ing.marketPrice + profitOf(business, conditions).dailyProfit / use) / 100) * 100;
  // The cost is rounded per dish, so step down if the rounding tipped the day into a loss.
  while (price > 0 && profitAt(price) < 0) price -= 100;
  return price > 0 ? price : null;
}

export interface PriceLimit {
  ingredientId: string;
  name: string;
  unit: string;
  price: number;
  maxPrice: number;
  /** How far the price may still go up, in percent. */
  risePct: number;
}

/**
 * How far each ingredient may get dearer, by itself, before the day makes a loss.
 * The tightest first. Empty when the day makes no profit in the first place.
 */
export function priceLimits(
  business: Business,
  portions = profitOf(business).portions
): PriceLimit[] {
  if (profitOf(business, { portions }).dailyProfit <= 0) return [];
  return business.ingredients
    .flatMap((ing): PriceLimit[] => {
      const maxPrice = highestPrice(business, ing.id, { portions });
      if (maxPrice === null) return [];
      const risePct = percentOf(maxPrice - ing.marketPrice, ing.marketPrice);
      return [
        { ingredientId: ing.id, name: ing.name, unit: ing.unit, price: ing.marketPrice, maxPrice, risePct },
      ];
    })
    .sort((a, b) => a.risePct - b.risePct);
}

export interface DishTrial {
  menuId: string;
  name: string;
  /** Cost per portion. */
  cost: number;
  price: number;
  newPrice: number;
  portions: number;
  /** Fewest portions at the new price that earn what the dish earns now. Null when no number is enough. */
  enoughPortions: number | null;
}

/** What other selling prices do to the day, dish by dish. */
export function tryMenuPrices(
  business: Business,
  prices: Record<string, number>,
  portions?: number
): { dishes: DishTrial[]; profitNow: number; profitThen: number } {
  const now = profitOf(business, { portions });
  const busier = now.portions / profitOf(business).portions;
  const then = profitOf(
    { ...business, province: withMenuPrices(business.province, prices) },
    { portions }
  );
  return {
    dishes: now.menus.map((dish, i) => {
      const { price: newPrice, profitPerPortion } = then.menus[i];
      const sold = dish.dailyPortions * busier;
      return {
        menuId: dish.menuId,
        name: dish.name,
        cost: dish.hpp,
        price: dish.price,
        newPrice,
        portions: Math.round(sold),
        enoughPortions:
          newPrice === dish.price
            ? Math.round(sold)
            : profitPerPortion > 0
              ? Math.max(0, Math.ceil((dish.profitPerPortion * sold) / profitPerPortion - 1e-9))
              : null,
      };
    }),
    profitNow: now.dailyProfit,
    profitThen: then.dailyProfit,
  };
}

export function simulateProfit(business: Business, whatIf: WhatIf): ProfitSimulation {
  const before = profitOf(business);
  const menuPrices = Object.fromEntries(
    (whatIf.menuPrices ?? []).map((change) => {
      const menu = business.province.menus.find((m) => m.id === change.menuId)!;
      return [menu.id, changed(menu.sellingPrice, change)];
    })
  );
  const scenario: Business = {
    ...business,
    province: withMenuPrices(business.province, menuPrices),
    ingredients: withIngredientPrices(business.ingredients, whatIf.ingredientPrices),
  };
  const portions =
    whatIf.portions ?? Math.round(before.portions * (1 + (whatIf.volumeChangePct ?? 0) / 100));
  const conditions = { portions, fixedCost: whatIf.fixedCost };
  const after = profitOf(scenario, conditions);

  const changes: string[] = [];
  const limits: ProfitSimulation['limits'] = [];
  scenario.ingredients.forEach((ing, i) => {
    const old = business.ingredients[i];
    if (ing === old) return;
    changes.push(
      `${ing.name}: ${formatRupiah(old.marketPrice)} jadi ${formatRupiah(ing.marketPrice)} per ${ing.unit}`
    );

    const maxPrice = highestPrice(scenario, ing.id, conditions);
    if (maxPrice !== null) limits.push({ ingredientId: ing.id, name: ing.name, unit: ing.unit, maxPrice });
  });
  for (const menu of business.province.menus) {
    if (menu.id in menuPrices) {
      changes.push(
        `${menu.name}: ${formatRupiah(menu.sellingPrice)} jadi ${formatRupiah(menuPrices[menu.id])} per porsi`
      );
    }
  }
  if (portions !== before.portions) changes.push(`Porsi: ${before.portions} jadi ${portions} per hari`);
  if (after.fixedCost !== before.fixedCost) {
    changes.push(
      `Biaya tetap: ${formatRupiah(before.fixedCost)} jadi ${formatRupiah(after.fixedCost)} per hari`
    );
  }

  return { changes, before, after, profitChange: after.dailyProfit - before.dailyProfit, limits };
}

/**
 * Suggests a selling price per dish. Without a target it wins back the profit
 * per portion the dish had before ingredient prices moved: since yesterday, or
 * before the price rise asked about.
 */
export function adviseMenuPrices(
  business: Business,
  options: {
    menuIds?: string[];
    targetMarginPct?: number;
    ingredientPrices?: WhatIf['ingredientPrices'];
  } = {}
): MenuPriceAdvice[] {
  const { menuIds, targetMarginPct, ingredientPrices } = options;
  const now = withIngredientPrices(business.ingredients, ingredientPrices);
  const earlier = ingredientPrices?.length
    ? business.ingredients
    : business.ingredients.map((ing) => ({ ...ing, marketPrice: ing.previousMarketPrice }));

  return business.province.menus
    .filter((menu) => !menuIds?.length || menuIds.includes(menu.id))
    .map((menu) => {
      const price = menu.sellingPrice;
      const hpp = calculateMenuHPP(menu, now);
      const hppBefore = calculateMenuHPP(menu, earlier);
      const profitBefore = Math.max(0, price - hppBefore);
      const needed =
        targetMarginPct === undefined ? hpp + profitBefore : hpp / (1 - targetMarginPct / 100);
      const suggestedPrice =
        needed <= price ? price : Math.ceil(needed / PRICE_STEP - 1e-9) * PRICE_STEP;
      const newProfit = suggestedPrice - hpp;
      return {
        menuId: menu.id,
        name: menu.name,
        currentPrice: price,
        hppBefore,
        hpp,
        profitPerPortion: price - hpp,
        marginPct: percentOf(price - hpp, price),
        suggestedPrice,
        newProfitPerPortion: newProfit,
        newMarginPct: percentOf(newProfit, suggestedPrice),
        dailyPortions: menu.estimatedDailyPortions,
        portionsForSameProfit:
          newProfit > 0 ? Math.ceil((profitBefore * menu.estimatedDailyPortions) / newProfit) : 0,
      };
    });
}
