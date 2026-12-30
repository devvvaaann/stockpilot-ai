import { PROVINCE_CONFIGS } from '../data/provinces.js';
import type { Business } from './business.js';
import { portionCoverage, tomorrowPortions } from './coverage.js';
import {
  PRICE_STEP,
  priceLimits,
  profitOf,
  tryMenuPrices,
  type MenuProfit,
  type PriceLimit,
} from './profit.js';
import { budgetCurve, planPurchase, type BudgetCurve } from './purchasePlan.js';
import { profitWords, rupiah } from './wording.js';

/** One thing the owner can do for tomorrow. The numbers behind it are drawn as a graph. */
export type Suggestion = BuySuggestion | ApproveSuggestion | PriceSuggestion | LimitSuggestion;

interface Words {
  title: string;
  reason: string;
}

export interface BuySuggestion extends Words {
  kind: 'buy';
  curve: BudgetCurve;
}

/** Drafts that are already the best use of their money only have to be approved. */
export interface ApproveSuggestion extends Words {
  kind: 'approve';
  total: number;
  /** Portions the stall can sell without and with the drafts. */
  before: number;
  after: number;
  target: number;
}

export interface PriceSuggestion extends Words {
  kind: 'prices';
  /** The selling prices to change, by menu id. Empty when they are fine as they are. */
  prices: Record<string, number>;
}

export interface LimitSuggestion extends Words {
  kind: 'limits';
  limits: PriceLimit[];
}

/** When this share of tomorrow's portions only pays the costs, the day leaves too little room. */
const THIN_DAY = 0.75;
/** A rise in cost per portion smaller than this is not worth changing the price board for. */
const SMALL_RISE = PRICE_STEP / 2;
/** Above this many percent of room, no ingredient price is worth a warning. */
const PLENTY_OF_ROOM = 50;

const roundUp = (price: number) => Math.ceil(price / PRICE_STEP - 1e-9) * PRICE_STEP;
const largest = <T>(list: T[], size: (item: T) => number) =>
  list.reduce((best, item) => (size(item) > size(best) ? item : best));

/** The heading above the shopping graph, which follows the amount the owner picks. */
export const shoppingTitle = (total: number, portions: number) =>
  total > 0 ? `Belanja ${rupiah(total)}, cukup untuk ${portions} porsi` : `Tanpa belanja, cukup untuk ${portions} porsi`;

function shopping(business: Business): BuySuggestion | ApproveSuggestion | null {
  const now = portionCoverage(business);
  const { target } = now;
  if (now.covered >= target) return null;

  const waiting = business.orders.filter((order) => order.status === 'Menunggu Persetujuan');
  const spent = waiting.reduce((sum, order) => sum + order.totalAmount, 0);
  const withDrafts = portionCoverage(business, { withDrafts: true });
  const sameMoney = waiting.length ? planPurchase(business, { budget: spent }).stallCoveredAfter : 0;

  if (withDrafts.covered > now.covered && withDrafts.covered >= sameMoney) {
    const portions = withDrafts.covered < target ? `${withDrafts.covered} dari ${target}` : `semua ${target}`;
    return {
      kind: 'approve',
      title:
        waiting.length > 1
          ? `Setujui ${waiting.length} draf di Pesanan`
          : `Setujui draf dari ${waiting[0].supplierName}`,
      reason: `Barang baru dikirim setelah disetujui. Dengan ${rupiah(spent)}, stok cukup untuk ${portions} porsi dan besok ${profitWords(withDrafts.dayProfit)}.`,
      total: spent,
      before: now.covered,
      after: withDrafts.covered,
      target,
    };
  }

  const curve = budgetCurve(business);
  const [without] = curve.points;
  const complete = curve.points.at(-1)!;
  // When every portion loses money, selling more of them does not help.
  if (complete.dayProfit <= without.dayProfit) return null;

  const drafts = waiting.length
    ? `Draf di Pesanan (${rupiah(spent)}) cuma sampai ${withDrafts.covered} porsi, padahal uang yang sama bisa sampai ${sameMoney}. `
    : '';
  let result: string;
  if (curve.breakEven !== null) result = `Kurang dari ${rupiah(curve.breakEven)}, besok rugi.`;
  else if (complete.dayProfit < 0) {
    result = `Besok masih rugi ${rupiah(-complete.dayProfit)}, tapi tanpa belanja ruginya ${rupiah(-without.dayProfit)}.`;
  } else {
    result = `Stok sekarang sudah balik modal. Belanja ini menambah untung besok ${rupiah(complete.dayProfit - without.dayProfit)}.`;
  }
  return {
    kind: 'buy',
    title: shoppingTitle(curve.everything, target),
    reason: drafts + result,
    curve,
  };
}

/** The dishes as the app came with them: the usual profit that a rise in costs is measured against. */
function startOf(business: Business) {
  const province = PROVINCE_CONFIGS[business.province.id];
  return { ingredients: province.ingredients, dishes: profitOf({ province, ingredients: province.ingredients, orders: [] }).menus };
}

/** The ingredient that made a day's cooking dearer more than any other. */
function culprit(business: Business): string {
  const start = startOf(business).ingredients;
  return largest(business.ingredients, (ing) => {
    const before = start.find((i) => i.id === ing.id)!.marketPrice;
    return (ing.marketPrice - before) * ing.recipeUsagePerPortion;
  }).name;
}

function sellingPrices(business: Business): PriceSuggestion {
  const target = tomorrowPortions(business.ingredients);
  const usual = profitOf(business);
  const tomorrow = profitOf(business, { portions: target });
  const start = startOf(business).dishes;
  const title = (raised: MenuProfit[], prices: Record<string, number>) =>
    raised.length > 1
      ? `Naikkan harga ${raised.length} menu`
      : `Naikkan ${raised[0].name} jadi ${rupiah(prices[raised[0].menuId])}`;

  // Costs went up more than the price did, or a dish is sold below its cost.
  const costRise = (dish: MenuProfit, i: number) => dish.hpp - start[i].hpp;
  const missing = (dish: MenuProfit, i: number) => costRise(dish, i) - Math.max(0, dish.price - start[i].price);
  const behind = usual.menus.filter(
    (dish, i) => missing(dish, i) >= SMALL_RISE || dish.profitPerPortion < 0
  );
  if (behind.length) {
    const profitBefore = (dish: MenuProfit) => start[usual.menus.indexOf(dish)].profitPerPortion;
    const prices = Object.fromEntries(
      behind.map((dish) => {
        const i = usual.menus.indexOf(dish);
        const wanted = dish.profitPerPortion < 0 ? dish.hpp + profitBefore(dish) : dish.price + missing(dish, i);
        return [dish.menuId, roundUp(wanted)];
      })
    );
    const bestSeller = largest(behind, (dish) => dish.dailyPortions);
    const { name, profitPerPortion, hpp, price } = bestSeller;
    const isDearer = costRise(bestSeller, usual.menus.indexOf(bestSeller)) >= SMALL_RISE;
    return {
      kind: 'prices',
      title: title(behind, prices),
      reason: isDearer
        ? `${culprit(business)} makin mahal, jadi ${name} ${
            profitPerPortion < 0 ? `sekarang ${profitWords(profitPerPortion)}` : `tinggal ${profitWords(profitPerPortion)}`
          } per porsi, biasanya ${profitWords(profitBefore(bestSeller))}.`
        : `${name} dijual ${rupiah(price)}, padahal modalnya ${rupiah(hpp)} per porsi.`,
      prices,
    };
  }

  const isThin = usual.bepPortions !== null && usual.bepPortions >= THIN_DAY * target;
  const isUnchanged = usual.menus.every((dish, i) => dish.price === start[i].price);
  if (isThin && isUnchanged && tomorrow.dailyProfit > 0) {
    const bestSeller = largest(usual.menus, (dish) => dish.dailyPortions);
    const prices = { [bestSeller.menuId]: bestSeller.price + PRICE_STEP };
    const { profitNow, profitThen } = tryMenuPrices(business, prices, target);
    return {
      kind: 'prices',
      title: title([bestSeller], prices),
      reason: `${usual.bepPortions} dari ${target} porsi habis untuk menutup biaya. Tambahan ${rupiah(PRICE_STEP)} di menu terlaris ini menaikkan untung besok ${rupiah(profitThen - profitNow)}.`,
      prices,
    };
  }

  const words: Words =
    usual.bepPortions === null
      ? {
          title: 'Harga jual di bawah modal',
          reason: 'Rata-rata tiap porsi dijual rugi, jadi makin laku makin rugi.',
        }
      : tomorrow.dailyProfit < 0
        ? {
            title: `${target} porsi belum menutup biaya`,
            reason: `Balik modal di ${usual.bepPortions} porsi. Kalau ${target} porsi terjual semua, besok ${profitWords(tomorrow.dailyProfit)}.`,
          }
        : {
            title: 'Harga jual sudah aman',
            reason: `${usual.bepPortions} dari ${target} porsi sudah menutup biaya. Selebihnya untung.`,
          };
  return { kind: 'prices', ...words, prices: {} };
}

function marketLimits(business: Business): LimitSuggestion | null {
  const target = tomorrowPortions(business.ingredients);
  const limits = priceLimits(business, target);
  if (!limits.length) return null;
  const [{ name, unit, price, maxPrice, risePct }] = limits;
  const words: Words =
    risePct > PLENTY_OF_ROOM
      ? {
          title: 'Harga bahan masih longgar',
          reason: `Yang paling dekat batasnya ${name}, dan itu pun baru rugi di atas ${rupiah(maxPrice)} per ${unit}.`,
        }
      : {
          title: `Jangan beli ${name} di atas ${rupiah(maxPrice)} per ${unit}`,
          reason: `Lewat dari itu, ${target} porsi pun tidak menutup biaya. Harga pasar sekarang ${rupiah(price)}.`,
        };
  return { kind: 'limits', ...words, limits };
}

/**
 * What the assistant suggests for tomorrow, worked out by the app itself: the
 * shopping first, then the selling prices, then the prices to watch at the market.
 */
export function suggestionsFor(business: Business): Suggestion[] {
  return [shopping(business), sellingPrices(business), marketLimits(business)].filter(
    (suggestion) => suggestion !== null
  );
}
