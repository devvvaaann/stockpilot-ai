import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Business } from '../src/ai/business.js';
import { portionCoverage } from '../src/ai/coverage.js';
import { profitOf } from '../src/ai/profit.js';
import { shortageSentences } from '../src/ai/wording.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

const PLENTY = { currentStock: 25 };
/** Full shelves, except for what a test empties. */
const wellStocked = (except: Record<string, number>) =>
  stall('jawa-barat', {
    ingredient: {
      ...Object.fromEntries(stall().ingredients.map((ing) => [ing.id, PLENTY])),
      ...Object.fromEntries(Object.entries(except).map(([id, currentStock]) => [id, { currentStock }])),
    },
  });

test('the ingredient that runs out first decides how many portions can be sold', () => {
  const coverage = portionCoverage(stall());
  // 4.5 kg of chicken at 0.14 kg per portion is 32 portions, the lowest of all six.
  assert.equal(coverage.target, 110);
  assert.equal(coverage.covered, 32);
  assert.equal(coverage.items[0].ingredientId, 'dada-ayam');
  assert.equal(coverage.shortPortions, 78);
});

test('ingredients are listed in the order they run out', () => {
  const { items } = portionCoverage(stall());
  assert.deepEqual(
    items.map((i) => [i.ingredientId, i.coversPortions]),
    [
      ['dada-ayam', 32],
      ['cabai-rawit', 51],
      ['beras-pandan', 93],
      ['bawang-putih', 110],
      ['minyak-goreng', 133],
      ['telur-ayam', 183],
    ]
  );
});

test('coverage never claims more portions than tomorrow needs', () => {
  const coverage = portionCoverage(wellStocked({}));
  assert.equal(coverage.covered, 110);
  assert.equal(coverage.shortPortions, 0);
  assert.deepEqual(coverage.stops, []);
  assert.equal(coverage.items.every((i) => i.shortQty === 0), true);
});

test('without an ingredient that every dish needs, nothing can be sold', () => {
  const { covered, stops } = portionCoverage(wellStocked({ 'dada-ayam': 0 }));
  assert.equal(covered, 0);
  assert.equal(stops[0].menus.length, 3);
});

test('when the eggs are gone, only the dish with egg stops', () => {
  const { covered, stops, menus } = portionCoverage(wellStocked({ 'telur-ayam': 0 }));
  assert.equal(covered, 80, '65 and 15 portions of the two dishes without egg');
  assert.deepEqual(stops, [
    { ingredientId: 'telur-ayam', name: 'Telur Ayam Negeri', afterPortions: 0, menus: ['Ayam Geprek Telur Dadar Cikur'], endsDay: false },
  ]);
  assert.deepEqual(menus.map((m) => [m.wanted, m.covered]), [[65, 65], [30, 0], [15, 15]]);
});

test('eggs for half of the egg dishes cost the other half, nothing more', () => {
  // 0.9 kg at 0.06 kg per portion is 15 of the 30 portions, gone halfway through the day.
  const { covered, stops, menus } = portionCoverage(wellStocked({ 'telur-ayam': 0.9 }));
  assert.equal(covered, 95);
  assert.equal(stops[0].afterPortions, 55);
  assert.equal(menus[1].covered, 15);
});

test('the other dishes go on until something they need runs out as well', () => {
  const { covered, stops } = portionCoverage(wellStocked({ 'telur-ayam': 0, 'dada-ayam': 4.5 }));
  assert.equal(covered, 32);
  assert.deepEqual(stops.map((s) => [s.ingredientId, s.afterPortions, s.menus.length, s.endsDay]), [
    ['telur-ayam', 0, 1, false],
    ['dada-ayam', 32, 2, true],
  ]);
});

test('ingredients that are gone at the same moment are all named', () => {
  const { covered, stops } = portionCoverage(wellStocked({ 'dada-ayam': 0, 'cabai-rawit': 0, 'telur-ayam': 0 }));
  assert.equal(covered, 0);
  assert.deepEqual(stops.map((s) => [s.ingredientId, s.menus.length, s.endsDay]), [
    ['dada-ayam', 3, true],
    ['cabai-rawit', 3, true],
    ['telur-ayam', 1, true],
  ]);
});

test('the profit of the day follows the dishes that can really be sold', () => {
  const profitOfDay = (business: Business) => portionCoverage(business).dayProfit;
  // 32 portions in the usual mix earn 32 x 3.882,86 - 340.000.
  assert.equal(profitOfDay(stall()), -215_748);
  assert.equal(profitOfDay(wellStocked({})), profitOf(stall()).dailyProfit);
  assert.equal(profitOfDay(wellStocked({ 'dada-ayam': 0 })), -340_000);
  const [sambalDadak, , krispi] = profitOf(stall()).menus;
  assert.equal(
    profitOfDay(wellStocked({ 'telur-ayam': 0 })),
    65 * sambalDadak.profitPerPortion + 15 * krispi.profitPerPortion - 340_000
  );
});

test('says in plain words what runs out and what that stops', () => {
  const says = (except: Record<string, number>) => shortageSentences(portionCoverage(wellStocked(except))).join(' ');
  assert.equal(says({}), '');
  assert.equal(says({ 'dada-ayam': 4.5 }), 'Dada Ayam Fillet habis duluan.');
  assert.equal(says({ 'dada-ayam': 0 }), 'Dada Ayam Fillet habis, jadi belum bisa jualan.');
  assert.equal(says({ 'dada-ayam': 0, 'cabai-rawit': 0 }), 'Dada Ayam Fillet dan Cabai Rawit Merah habis, jadi belum bisa jualan.');
  assert.equal(says({ 'telur-ayam': 0 }), 'Telur Ayam Negeri habis, jadi Ayam Geprek Telur Dadar Cikur belum bisa dijual.');
  assert.equal(says({ 'telur-ayam': 0.9 }), 'Telur Ayam Negeri habis duluan, jadi Ayam Geprek Telur Dadar Cikur cuma cukup 15 porsi.');
  assert.equal(
    says({ 'telur-ayam': 0, 'dada-ayam': 4.5 }),
    'Telur Ayam Negeri habis, jadi Ayam Geprek Telur Dadar Cikur belum bisa dijual. Untuk menu lain, Dada Ayam Fillet yang habis duluan.'
  );
});

test('an ingredient of one dish is also counted in portions of that dish', () => {
  const { items } = portionCoverage(stall());
  const eggs = items.find((i) => i.ingredientId === 'telur-ayam')!;
  assert.deepEqual(eggs.onlyFor, { menus: ['Ayam Geprek Telur Dadar Cikur'], wanted: 30, covers: 50 });
  assert.equal(items.find((i) => i.ingredientId === 'dada-ayam')!.onlyFor, null);
});

/** Sells the day customer by customer, in the usual mix, as long as the ingredients last. */
function sellOneByOne({ province, ingredients }: Business): number {
  const usual = province.menus.reduce((sum, m) => sum + m.estimatedDailyPortions, 0);
  const left = Object.fromEntries(ingredients.map((i) => [i.id, i.currentStock]));
  const use = Object.fromEntries(ingredients.map((ing) => {
    const perDay = province.menus.reduce(
      (sum, m) => sum + m.estimatedDailyPortions * (m.ingredients.find((x) => x.ingredientId === ing.id)?.qtyPerPortion ?? 0), 0);
    return [ing.id, (ing.recipeUsagePerPortion * usual) / perDay];
  }));
  const customers = province.menus
    .flatMap((menu) => Array.from({ length: menu.estimatedDailyPortions }, (_, i) => ({ menu, at: (i + 0.5) / menu.estimatedDailyPortions })))
    .sort((a, b) => a.at - b.at);
  let sold = 0;
  for (const { menu } of customers) {
    const needs = menu.ingredients.map((x) => [x.ingredientId, x.qtyPerPortion * use[x.ingredientId]] as const);
    if (needs.some(([id, qty]) => left[id] < qty - 1e-9)) continue;
    for (const [id, qty] of needs) left[id] -= qty;
    sold += 1;
  }
  return sold;
}

test('gives the same number as selling the day one customer at a time', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const id of PROVINCES) {
    for (let round = 0; round < 60; round++) {
      const business = stall(id);
      for (const ing of business.ingredients) {
        ing.currentStock = Number((random() * 1.6 * ing.recipeUsagePerPortion * ing.tomorrowPredictedPortions).toFixed(1));
      }
      const { covered } = portionCoverage(business);
      const byHand = sellOneByOne(business);
      assert.ok(Math.abs(covered - byHand) <= 3, `${id} round ${round}: ${covered}, one by one ${byHand}`);
    }
  }
});

test('waiting drafts count only when asked for', () => {
  const business = stall('jawa-barat', {
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })],
  });
  assert.equal(portionCoverage(business).covered, 32);
  assert.equal(portionCoverage(business, { withDrafts: true }).covered, 51);
});

test('sent and dismissed orders are not counted as waiting', () => {
  const business = stall('jawa-barat', {
    orders: [
      draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }, 'Terkirim ke Pemasok'),
      draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }, 'Diabaikan'),
    ],
  });
  assert.equal(portionCoverage(business, { withDrafts: true }).covered, 32);
});

test('a busier day can be asked about', () => {
  const coverage = portionCoverage(stall(), { portions: 200 });
  assert.equal(coverage.target, 200);
  assert.equal(coverage.shortPortions, 168);
  const oil = coverage.items.find((i) => i.ingredientId === 'minyak-goreng')!;
  assert.equal(oil.shortQty, 4);
});

test('the average use per portion on the home screen fits the recipes', () => {
  for (const id of PROVINCES) {
    const { province, ingredients } = stall(id);
    const portions = province.menus.reduce((sum, m) => sum + m.estimatedDailyPortions, 0);
    for (const ing of ingredients) {
      const need = province.menus.reduce(
        (sum, m) => sum + m.estimatedDailyPortions * (m.ingredients.find((x) => x.ingredientId === ing.id)?.qtyPerPortion ?? 0), 0);
      const ratio = (ing.recipeUsagePerPortion * portions) / need;
      assert.ok(ratio > 0.95 && ratio < 1.3, `${id} ${ing.id}: ${ratio.toFixed(2)} times what the recipes use`);
    }
  }
});
