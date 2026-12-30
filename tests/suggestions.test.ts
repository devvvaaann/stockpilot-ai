import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Business } from '../src/ai/business.js';
import { portionCoverage } from '../src/ai/coverage.js';
import { PRICE_STEP, profitOf, tryMenuPrices } from '../src/ai/profit.js';
import { applyProposal } from '../src/ai/proposals.js';
import { planPurchase } from '../src/ai/purchasePlan.js';
import { suggestionsFor, type Suggestion } from '../src/ai/suggestions.js';
import { runTool } from '../src/ai/tools.js';
import { collectNumbers, findUnverified } from '../src/ai/verify.js';
import { PROVINCE_CONFIGS } from '../src/data/provinces.js';
import type { Ingredient } from '../src/types/stockpilot.js';
import { withMenuPrices } from '../src/utils/calculations.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

type Kind = Suggestion['kind'];
function pick<K extends Kind>(business: Business, kind: K) {
  return suggestionsFor(business).find((s): s is Extract<Suggestion, { kind: K }> => s.kind === kind);
}
const kinds = (business: Business) => suggestionsFor(business).map((s) => s.kind);
const textOf = ({ title, reason }: Suggestion) => `${title}. ${reason}`;
const every = (business: Business, change: (ing: Ingredient) => Partial<Ingredient>): Business => ({
  ...business,
  ingredients: business.ingredients.map((ing) => ({ ...ing, ...change(ing) })),
});
const full = (business: Business) => every(business, (ing) => ({ currentStock: ing.maxCapacity }));
/** The draft the app itself starts with. */
const chickenDraft = () => draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 });

/** Presses the button that belongs to a suggestion. */
function follow(business: Business, tool: string, args: Record<string, unknown>): Business {
  const { proposal } = runTool(business, tool, args);
  const data = { ingredients: business.ingredients, orders: business.orders, menuPrices: {} };
  const next = applyProposal(data, proposal!, business.province, new Date(2026, 11, 30, 5, 0));
  return { ...business, orders: next.orders, province: withMenuPrices(business.province, next.menuPrices) };
}
/** What the app does when the owner approves every draft in Pesanan. */
function approveAll(business: Business): Business {
  const arrived = new Map<string, number>();
  for (const order of business.orders) {
    if (order.status !== 'Menunggu Persetujuan') continue;
    for (const item of order.items) arrived.set(item.ingredientId, (arrived.get(item.ingredientId) ?? 0) + item.qty);
  }
  return {
    ...every(business, (ing) => ({
      currentStock: Math.min(ing.maxCapacity, Number((ing.currentStock + (arrived.get(ing.id) ?? 0)).toFixed(1))),
    })),
    orders: business.orders.map((o) => (o.status === 'Menunggu Persetujuan' ? { ...o, status: 'Terkirim ke Pemasok' } : o)),
  };
}

/* ---- Shopping ---- */

test('short stock puts the shopping first, for all portions, with the least that avoids a loss', () => {
  const [first] = suggestionsFor(stall());
  assert.ok(first.kind === 'buy');
  assert.equal(first.title, 'Belanja Rp726.650, cukup untuk 110 porsi');
  assert.equal(first.reason, 'Kurang dari Rp485.900, besok rugi.');
  assert.equal(first.curve.everything, 726_650);
});

test('a draft that spends the money badly is not simply approved', () => {
  const buy = pick(stall('jawa-barat', { orders: [chickenDraft()] }), 'buy')!;
  // The same Rp718.250 buys a bit of everything instead of only chicken.
  assert.equal(planPurchase(stall(), { budget: 718_250 }).stallCoveredAfter, 108);
  assert.equal(
    buy.reason,
    'Draf di Pesanan (Rp718.250) cuma sampai 51 porsi, padahal uang yang sama bisa sampai 108. Kurang dari Rp485.900, besok rugi.'
  );
});

test('drafts that spend the money well only need approval', () => {
  for (const budget of [500_000, 726_650, 1_319_080]) {
    const business = follow(stall('jawa-barat', { orders: [chickenDraft()] }), 'plan_purchase', { budget });
    const approve = pick(business, 'approve')!;
    assert.ok(approve, `Rp${budget}`);
    assert.equal(pick(business, 'buy'), undefined, `Rp${budget}`);
    const plan = planPurchase(stall(), { budget });
    assert.deepEqual([approve.before, approve.after, approve.target], [32, plan.stallCoveredAfter, 110]);
    assert.equal(approve.total, plan.total);
    assert.equal(suggestionsFor(business)[0].kind, 'approve', 'it comes first');
  }
});

test('one draft is named by its supplier, several are counted', () => {
  const one = stall('jawa-barat', {
    ingredient: { 'cabai-rawit': { currentStock: 9 }, 'beras-pandan': { currentStock: 40 } },
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 10.6 })],
  });
  assert.equal(pick(one, 'approve')!.title, 'Setujui draf dari Mitra Unggas Jaya');
  const several = follow(stall(), 'plan_purchase', { budget: 1_319_080 });
  assert.match(pick(several, 'approve')!.title, /^Setujui \d draf di Pesanan$/);
});

test('with enough stock there is nothing to buy or approve', () => {
  assert.deepEqual(kinds(full(stall())), ['prices', 'limits']);
  const withLeftover = { ...full(stall()), orders: [chickenDraft()] };
  assert.deepEqual(kinds(withLeftover), ['prices', 'limits']);
});

test('shopping that only adds to a profit is not sold as avoiding a loss', () => {
  const nearly = every(stall(), (ing) => ({ currentStock: ing.recipeUsagePerPortion * 100 }));
  const buy = pick(nearly, 'buy')!;
  assert.doesNotMatch(buy.reason, /rugi/);
  assert.match(buy.reason, /sudah balik modal/);
});

/* ---- Selling prices ---- */

test('a busy day leaves room enough, so the prices stay as they are', () => {
  const price = pick(every(stall(), () => ({ tomorrowPredictedPortions: 250 })), 'prices')!;
  assert.deepEqual(price.prices, {});
  assert.equal(price.reason, '88 dari 250 porsi sudah menutup biaya. Selebihnya untung.');
});

test('on a thin day the dish that sells most goes up one step', () => {
  const price = pick(stall(), 'prices')!;
  assert.deepEqual(price.prices, { 'jb-geprek-dadak': 18_500 });
  assert.equal(price.title, 'Naikkan Paket Ayam Geprek Sambal Dadak jadi Rp18.500');
  assert.equal(
    price.reason,
    '88 dari 110 porsi habis untuk menutup biaya. Tambahan Rp500 di menu terlaris ini menaikkan untung besok Rp32.500.'
  );
});

test('a stall that earns well is left alone, but still sees its prices', () => {
  const price = pick(stall('di-yogyakarta'), 'prices')!;
  assert.deepEqual(price.prices, {});
  assert.equal(price.title, 'Harga jual sudah aman');
  assert.equal(price.reason, '82 dari 120 porsi sudah menutup biaya. Selebihnya untung.');
});

test('dearer ingredients: the prices that win back the usual profit, and what caused it', () => {
  const spike = stall('jawa-barat', { ingredient: { 'cabai-rawit': { marketPrice: 85_800, previousMarketPrice: 66_000 } } });
  const price = pick(spike, 'prices')!;
  const usual = profitOf(stall()).menus;
  const now = profitOf(spike).menus;
  assert.equal(Object.keys(price.prices).length, 3);
  assert.equal(price.title, 'Naikkan harga 3 menu');
  assert.match(price.reason, /^Cabai Rawit Merah makin mahal/);
  now.forEach((dish, i) => {
    const newProfit = price.prices[dish.menuId] - dish.hpp;
    assert.ok(newProfit >= usual[i].profitPerPortion, dish.name);
    assert.ok(newProfit < usual[i].profitPerPortion + 500, dish.name);
  });
});

test('a price rise is not asked for twice, whatever the reason was', () => {
  for (const provinceId of PROVINCES) {
    for (const chili of [1, 1.3, 2]) {
      const base = PROVINCE_CONFIGS[provinceId].ingredients.find((i) => i.id === 'cabai-rawit')!.marketPrice;
      const business = stall(provinceId, { ingredient: { 'cabai-rawit': { marketPrice: Math.round(base * chili) } } });
      const { prices } = pick(business, 'prices')!;
      const after = { ...business, province: withMenuPrices(PROVINCE_CONFIGS[provinceId], prices) };
      assert.deepEqual(pick(after, 'prices')!.prices, {}, `${provinceId}, chili x${chili}`);
    }
  }
});

test('a price the owner lowered on purpose is respected', () => {
  const promo = stall('jawa-barat', { menuPrices: { 'jb-geprek-dadak': 16_500 } });
  assert.deepEqual(pick(promo, 'prices')!.prices, {});
});

test('a day that cannot cover its costs says so plainly', () => {
  const quiet = every(stall(), () => ({ tomorrowPredictedPortions: 60 }));
  const price = pick(quiet, 'prices')!;
  assert.equal(price.title, '60 porsi belum menutup biaya');
  assert.equal(price.reason, 'Balik modal di 88 porsi. Kalau 60 porsi terjual semua, besok rugi Rp107.028.');
  assert.equal(profitOf(quiet, { portions: 60 }).dailyProfit, -107_028);
});

/* ---- Market price limits ---- */

test('the tightest ingredient gets a price not to pay more than', () => {
  const limit = pick(stall(), 'limits')!;
  assert.equal(limit.title, 'Jangan beli Dada Ayam Fillet di atas Rp55.300 per kg');
  assert.equal(limit.reason, 'Lewat dari itu, 110 porsi pun tidak menutup biaya. Harga pasar sekarang Rp49.500.');
  assert.equal(limit.limits.length, 6);
});

test('no price limit is invented for a day that makes no profit', () => {
  const quiet = every(stall(), () => ({ tomorrowPredictedPortions: 60 }));
  assert.equal(pick(quiet, 'limits'), undefined);
});

/* ---- Whatever the state of the stall ---- */

const states: [string, (business: Business) => Business][] = [
  ['the starting stock', (b) => b],
  ['the starting draft', (b) => ({ ...b, orders: [draftOrder(b.province.id, b.province.suppliers[0].id, { 'dada-ayam': 14.5 })] })],
  ['empty shelves', (b) => every(b, () => ({ currentStock: 0 }))],
  ['full shelves', full],
  ['a busy day', (b) => every(b, () => ({ tomorrowPredictedPortions: 250 }))],
  ['a very quiet day', (b) => every(b, () => ({ tomorrowPredictedPortions: 10 }))],
  ['chicken at twice the price', (b) => every(b, (i) => (i.id === 'dada-ayam' ? { marketPrice: i.marketPrice * 2 } : {}))],
  ['no eggs', (b) => every(b, (i) => (i.id === 'telur-ayam' ? { currentStock: 0 } : {}))],
  ['very cheap dishes', (b) => ({ ...b, province: withMenuPrices(b.province, Object.fromEntries(b.province.menus.map((m) => [m.id, 5_000]))) })],
];

for (const provinceId of PROVINCES) {
  for (const [name, change] of states) {
    test(`suggestions are complete, short and backed by the sums: ${provinceId}, ${name}`, () => {
      const business = change(stall(provinceId));
      const all = suggestionsFor(business);
      assert.ok(all.length >= 1);
      assert.equal(new Set(all.map((s) => s.kind)).size, all.length);
      const target = Math.max(...business.ingredients.map((i) => i.tomorrowPredictedPortions));
      const drafts = business.orders.reduce((sum, o) => sum + o.totalAmount, 0);
      const known = collectNumbers([
        all.map(({ title, reason, ...data }) => data),
        drafts,
        planPurchase(business, { budget: drafts || 1 }),
        portionCoverage(business),
        portionCoverage(business, { withDrafts: true }),
        profitOf(business),
        profitOf(business, { portions: target }),
        profitOf(stall(provinceId)),
        business.province.menus.map((m) => Math.round((m.estimatedDailyPortions * target) / profitOf(business).portions)),
      ]);
      for (const suggestion of all) {
        const text = textOf(suggestion);
        assert.doesNotMatch(text, /undefined|null|NaN|Infinity|-Rp|Rp-|\. \.|  /, text);
        assert.ok(suggestion.title.length <= 75, text);
        assert.ok(suggestion.reason.length <= 180, text);
        const { profitNow, profitThen, dishes } = tryMenuPrices(business, suggestion.kind === 'prices' ? suggestion.prices : {}, target);
        const gains = [profitThen - profitNow, ...dishes.map((dish) => dish.enoughPortions), PRICE_STEP];
        if (suggestion.kind === 'buy') {
          const { points } = suggestion.curve;
          gains.push(points.at(-1)!.dayProfit - points[0].dayProfit);
        }
        assert.deepEqual(findUnverified(text, [...known, ...collectNumbers(gains)]), [], text);
      }
    });

    test(`doing what is suggested comes to an end: ${provinceId}, ${name}`, () => {
      let business = change(stall(provinceId));
      const done: string[] = [];
      for (;;) {
        assert.ok(done.length < 6, done.join(' | '));
        const buy = pick(business, 'buy');
        const price = pick(business, 'prices');
        if (buy) {
          business = follow(business, 'plan_purchase', { budget: buy.curve.everything });
          done.push(buy.title);
          assert.ok(pick(business, 'approve'), `after "${buy.title}" the drafts wait for approval`);
        } else if (pick(business, 'approve')) {
          done.push(pick(business, 'approve')!.title);
          const before = portionCoverage(business).covered;
          business = approveAll(business);
          assert.ok(portionCoverage(business).covered > before);
          // What does not fit in the storeroom cannot be bought for tomorrow either.
          if (portionCoverage(business).covered < portionCoverage(business).target) break;
        } else if (price && Object.keys(price.prices).length) {
          done.push(price.title);
          business = follow(business, 'simulate_profit', {
            menuPrices: Object.entries(price.prices).map(([menuId, newPrice]) => ({ menuId, newPrice })),
          });
        } else break;
      }
    });
  }
}
