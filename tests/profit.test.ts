import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adviseMenuPrices, profitOf, simulateProfit } from '../src/ai/profit.js';
import { simulateDynamicBEP } from '../src/utils/calculations.js';
import { PROVINCES, stall } from './helpers.js';

test('margin and break-even are the same numbers the app shows', () => {
  for (const id of PROVINCES) {
    const business = stall(id);
    const app = simulateDynamicBEP(business.province, business.ingredients);
    const profit = profitOf(business);
    assert.equal(profit.bepPortions, app.bepPortions, id);
    assert.equal(profit.marginPct, app.todayMarginPct, id);
    assert.deepEqual(
      profit.menus.map((m) => [m.menuId, m.hpp, m.profitPerPortion, m.marginPct]),
      app.menuDetails.map((d) => [d.menu.id, d.hpp, d.marginPerPortion, d.marginPct]),
      id
    );
  }
});

test('daily profit is what the menus earn minus the fixed costs', () => {
  // 3127 x 65 + 5468 x 30 + 3988 x 15 = 427.115, minus 340.000 fixed.
  const profit = profitOf(stall());
  assert.equal(profit.portions, 110);
  assert.equal(profit.dailyProfit, 87_115);
});

test('a menu sold below cost shows the real loss instead of a made-up margin', () => {
  const profit = profitOf(stall('jawa-barat', { menuPrices: { 'jb-geprek-dadak': 14_000 } }));
  assert.equal(profit.menus[0].profitPerPortion, -873);
  assert.ok(profit.dailyProfit < 0);
});

test('when every portion loses money there is no break-even point', () => {
  const cheap = { 'jb-geprek-dadak': 10_000, 'jb-geprek-telur': 10_000, 'jb-kulit-sambal': 10_000 };
  assert.equal(profitOf(stall('jawa-barat', { menuPrices: cheap })).bepPortions, null);
});

test('a price rise of an ingredient is carried through to the daily profit', () => {
  const result = simulateProfit(stall(), {
    ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }],
  });
  // 9.900 more per kilo, 14,95 kg used per day.
  assert.equal(result.before.dailyProfit, 87_115);
  assert.equal(result.after.dailyProfit, 87_115 - 148_005);
  assert.equal(result.profitChange, -148_005);
  assert.deepEqual(result.changes, ['Dada Ayam Fillet: Rp49.500 jadi Rp59.400 per kg']);
});

test('says up to which price an ingredient may rise before the day makes a loss', () => {
  const { limits } = simulateProfit(stall(), {
    ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }],
  });
  assert.deepEqual(limits, [{ ingredientId: 'dada-ayam', name: 'Dada Ayam Fillet', unit: 'kg', maxPrice: 55_300 }]);
  const atLimit = simulateProfit(stall(), { ingredientPrices: [{ ingredientId: 'dada-ayam', newPrice: 55_300 }] });
  const above = simulateProfit(stall(), { ingredientPrices: [{ ingredientId: 'dada-ayam', newPrice: 55_500 }] });
  assert.ok(atLimit.after.dailyProfit >= 0);
  assert.ok(above.after.dailyProfit < 0);
});

test('a new selling price, more portions and a higher rent can be combined', () => {
  const result = simulateProfit(stall(), {
    menuPrices: [{ menuId: 'jb-geprek-dadak', newPrice: 20_000 }],
    portions: 220,
    fixedCost: 400_000,
  });
  // (427.115 + 2.000 x 65) x 2 - 400.000
  assert.equal(result.after.dailyProfit, 714_230);
  assert.equal(result.after.portions, 220);
  assert.equal(result.before.portions, 110);
});

test('a volume change in percent works too', () => {
  assert.equal(simulateProfit(stall(), { volumeChangePct: -20 }).after.portions, 88);
});

test('the what-if leaves the owner\'s own numbers alone', () => {
  const business = stall();
  simulateProfit(business, {
    ingredientPrices: [{ ingredientId: 'dada-ayam', newPrice: 90_000 }],
    menuPrices: [{ menuId: 'jb-geprek-dadak', newPrice: 30_000 }],
  });
  assert.equal(business.ingredients[0].marketPrice, 49_500);
  assert.equal(business.province.menus[0].sellingPrice, 18_000);
});

test('menu price advice wins back the profit lost to dearer ingredients', () => {
  const [advice] = adviseMenuPrices(stall(), { menuIds: ['jb-geprek-dadak'] });
  // Cost per portion went from 14.715 to 14.873, so 18.158, rounded up to the next 500.
  assert.equal(advice.hppBefore, 14_715);
  assert.equal(advice.hpp, 14_873);
  assert.equal(advice.suggestedPrice, 18_500);
  assert.equal(advice.newProfitPerPortion, 3_627);
  // Earned (18.000 - 14.715) x 65 before; 59 portions at the new price earn at least that.
  assert.equal(advice.portionsForSameProfit, 59);
});

test('advice for a price rise that has not happened yet', () => {
  const [advice] = adviseMenuPrices(stall(), {
    menuIds: ['jb-geprek-dadak'],
    ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }],
  });
  assert.equal(advice.hppBefore, 14_873);
  assert.equal(advice.hpp, 16_259);
  assert.equal(advice.suggestedPrice, 19_500);
});

test('advice towards a target margin really reaches that margin', () => {
  const [advice] = adviseMenuPrices(stall(), { menuIds: ['jb-geprek-dadak'], targetMarginPct: 30 });
  assert.equal(advice.suggestedPrice, 21_500);
  assert.ok(advice.newMarginPct >= 30);
});

test('no price rise is suggested when ingredients got cheaper', () => {
  const business = stall();
  for (const ing of business.ingredients) ing.marketPrice = ing.previousMarketPrice - 500;
  for (const advice of adviseMenuPrices(business)) {
    assert.equal(advice.suggestedPrice, advice.currentPrice);
    assert.equal(advice.portionsForSameProfit <= advice.dailyPortions, true);
  }
});
