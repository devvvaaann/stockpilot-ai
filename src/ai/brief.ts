import type { Business } from './business.js';
import {
  portionCoverage,
  portionsFrom,
  waitingDraftQty,
  type Coverage,
  type CoverageItem,
} from './coverage.js';
import { profitOf } from './profit.js';

export interface BriefRow extends CoverageItem {
  /** Goods in drafts the owner has not approved yet. */
  inDrafts: number;
  coversWithDrafts: number;
}

/** The state of the stall for tomorrow, as the Saran screen opens with it. */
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
