import { formatRupiah } from '../utils/calculations.js';
import type { Business } from './business.js';
import {
  portionCoverage,
  portionsFrom,
  waitingDraftQty,
  type Coverage,
  type CoverageItem,
} from './coverage.js';
import { profitOf } from './profit.js';
import { planPurchase } from './purchasePlan.js';

export interface BriefRow extends CoverageItem {
  /** Goods in drafts the owner has not approved yet. */
  inDrafts: number;
  coversWithDrafts: number;
}

/** The state of the stall for tomorrow, as the assistant screen opens with it. */
export interface StallBrief extends Pick<Coverage, 'target' | 'covered' | 'stops' | 'menus'> {
  breakEven: number | null;
  /** What the day earns with the stock as it is, and when all portions are sold. */
  profitAsIs: number;
  profitAtTarget: number;
  /** Sorted by what runs out first. */
  rows: BriefRow[];
  drafts: { total: number; covered: number } | null;
}

export function stallBrief(business: Business): StallBrief {
  const { target, covered, stops, menus, items, dayProfit } = portionCoverage(business);
  const inDrafts = waitingDraftQty(business.orders);
  const waiting = business.orders.filter((order) => order.status === 'Menunggu Persetujuan');
  return {
    target,
    covered,
    stops,
    menus,
    breakEven: profitOf(business).bepPortions,
    profitAsIs: dayProfit,
    profitAtTarget: profitOf(business, { portions: target }).dailyProfit,
    rows: items.map((item) => {
      const ing = business.ingredients.find((i) => i.id === item.ingredientId)!;
      const qty = inDrafts[ing.id] ?? 0;
      return {
        ...item,
        inDrafts: qty,
        coversWithDrafts: portionsFrom(ing.currentStock + qty, ing.recipeUsagePerPortion),
      };
    }),
    drafts: waiting.length
      ? {
          total: waiting.reduce((sum, order) => sum + order.totalAmount, 0),
          covered: portionCoverage(business, { withDrafts: true }).covered,
        }
      : null,
  };
}

const largest = <T>(list: T[], size: (item: T) => number) =>
  list.reduce((best, item) => (size(item) > size(best) ? item : best));

/** Questions worth asking in this state of the stall, the most useful first. */
export function suggestQuestions(business: Business, asked: string[] = []): string[] {
  const { target, covered } = portionCoverage(business);
  const plan = planPurchase(business);
  const lines = plan.orders.flatMap((order) => order.lines);
  const short = covered < target;
  // Once waiting drafts bring in everything, the owner has to approve them, not buy more.
  const mustBuy = short && lines.length > 0;
  // A plan with a budget replaces waiting drafts, so it has to pay for their goods too.
  const wholeNeed = planPurchase({ ...business, orders: [] }).needTotal;
  const budget = Math.floor((wholeNeed * 0.65) / 100_000) * 100_000;
  const costliest = largest(business.ingredients, (i) => i.marketPrice * i.recipeUsagePerPortion);
  const thinnest = largest(profitOf(business).menus, (menu) => -menu.marginPct);

  const questions = [
    mustBuy && `Siapkan belanja untuk ${target} porsi`,
    mustBuy && budget > 0 && `Modal cuma ${formatRupiah(budget)}, beli apa dulu?`,
    !short && `Kalau besok ${Math.ceil(target * 0.15) * 10} porsi, stoknya cukup?`,
    `Kalau harga ${costliest.name} naik 20%, masih untung?`,
    `Sebaiknya ${thinnest.name} dijual berapa?`,
    lines.length > 0 &&
      `Pemasok mana yang paling murah untuk ${largest(lines, (line) => line.subtotal).name}?`,
    business.ingredients.some((i) => i.marketPrice > i.previousMarketPrice) && 'Harga bahan apa yang naik?',
    'Berapa untung saya sehari?',
  ].filter((question) => question !== false);

  const before = asked.map((question) => question.trim().toLowerCase());
  return questions.filter((question) => !before.includes(question.toLowerCase()));
}
