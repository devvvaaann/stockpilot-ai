import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Business } from '../src/ai/business.js';
import { budgetCurve, planPurchase, type PurchasePlan } from '../src/ai/purchasePlan.js';
import { calculateProcurementQty } from '../src/utils/calculations.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

const quantities = (plan: PurchasePlan) =>
  Object.fromEntries(plan.orders.flatMap((o) => o.lines.map((l) => [l.ingredientId, l.qty])));

/** Every way of assigning each ingredient to a supplier, priced one by one. */
function cheapestByHand(business: Business, qty: Record<string, number>, suppliers: string[]) {
  const ids = Object.keys(qty);
  let best = Infinity;
  for (let code = 0; code < suppliers.length ** ids.length; code++) {
    let rest = code;
    let cost = 0;
    const used = new Set<string>();
    for (const id of ids) {
      const supplier = suppliers[rest % suppliers.length];
      rest = Math.floor(rest / suppliers.length);
      const ing = business.ingredients.find((i) => i.id === id)!;
      cost += Math.round(qty[id] * ing.supplierQuotes[supplier]);
      used.add(supplier);
    }
    for (const id of used) cost += business.province.suppliers.find((s) => s.id === id)!.shippingCost;
    best = Math.min(best, cost);
  }
  return best;
}

test('without a budget the amounts are the same ones the home screen shows', () => {
  for (const id of PROVINCES) {
    const business = stall(id);
    const expected: Record<string, number> = {};
    for (const i of business.ingredients) {
      const { qtyToBuy } = calculateProcurementQty(
        i.tomorrowPredictedPortions, i.recipeUsagePerPortion, i.baseSafetyStock, i.currentStock, i.priceChangePct
      );
      if (qtyToBuy > 0) expected[i.id] = qtyToBuy;
    }
    assert.deepEqual(quantities(planPurchase(business)), expected, id);
  }
});

test('the split over suppliers is the cheapest one that exists', () => {
  for (const id of PROVINCES) {
    const business = stall(id);
    const plan = planPurchase(business);
    // The usual supplier has limited stock, so it is not a candidate.
    const candidates = business.province.suppliers.filter((s) => s.stockAvailability !== 'Terbatas').map((s) => s.id);
    assert.equal(plan.total, cheapestByHand(business, quantities(plan), candidates), id);
  }
});

test('stays the cheapest when prices and stock are unusual', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 40; round++) {
    const business = stall(PROVINCES[round % 3]);
    for (const ing of business.ingredients) {
      ing.currentStock = Number((random() * 6).toFixed(1));
      for (const s of Object.keys(ing.supplierQuotes)) {
        ing.supplierQuotes[s] = Math.round(ing.marketPrice * (0.7 + random() * 0.6));
      }
    }
    for (const s of business.province.suppliers) s.shippingCost = Math.round(random() * 60_000);
    const plan = planPurchase(business);
    const candidates = business.province.suppliers.filter((s) => s.stockAvailability !== 'Terbatas').map((s) => s.id);
    assert.equal(plan.total, cheapestByHand(business, quantities(plan), candidates), `round ${round}`);
  }
});

test('totals add up line by line', () => {
  const plan = planPurchase(stall());
  for (const order of plan.orders) {
    assert.equal(order.itemsTotal, order.lines.reduce((s, l) => s + l.subtotal, 0));
    assert.equal(order.total, order.itemsTotal + order.shippingCost);
  }
  assert.equal(plan.total, plan.orders.reduce((s, o) => s + o.total, 0));
});

test('a budget is never exceeded and buys as many portions as possible', () => {
  for (const id of PROVINCES) {
    const business = stall(id);
    for (const budget of [100_000, 250_000, 500_000, 800_000, 1_000_000]) {
      const plan = planPurchase(business, { budget });
      assert.ok(plan.total <= budget, `${id} ${budget}: ${plan.total}`);
      assert.equal(plan.budgetLeft, budget - plan.total);
      if (plan.coveredAfter < plan.target) {
        const oneMore = planPurchase(business, { portions: plan.coveredAfter + 1, includeSafetyStock: false });
        assert.ok(oneMore.total > budget, `${id} ${budget}: ${plan.coveredAfter + 1} portions also fit`);
      }
    }
  }
});

test('what the plan buys really covers the portions it promises', () => {
  const business = stall();
  const plan = planPurchase(business, { budget: 500_000 });
  const bought = quantities(plan);
  assert.ok(plan.coveredAfter > plan.coveredBefore);
  for (const ing of business.ingredients) {
    const stock = ing.currentStock + (bought[ing.id] ?? 0);
    assert.ok(stock / ing.recipeUsagePerPortion >= plan.coveredAfter - 1e-6, ing.id);
  }
});

test('all portions come first, the spare stock only gets what is left', () => {
  const business = stall();
  const need = planPurchase(business, { includeSafetyStock: false }).total;
  const full = planPurchase(business).total;
  const between = planPurchase(business, { budget: Math.round((need + full) / 2) });
  assert.equal(between.coveredAfter, 110);
  assert.ok(between.safetyShare > 0 && between.safetyShare < 1);
  assert.equal(planPurchase(business, { budget: full }).safetyShare, 1);
  assert.equal(planPurchase(business, { budget: need }).coveredAfter, 110);
});

test('says how much money is missing when a budget cannot buy even one more portion', () => {
  const plan = planPurchase(stall(), { budget: 5_000 });
  assert.deepEqual(plan.orders, []);
  assert.equal(plan.coveredAfter, plan.coveredBefore);
  assert.ok(plan.smallestUsefulBudget > 5_000);
  const enough = planPurchase(stall(), { budget: plan.smallestUsefulBudget });
  assert.equal(enough.coveredAfter, plan.coveredBefore + 1);
});

test('goods already in a waiting draft are not ordered twice', () => {
  const business = stall('jawa-barat', {
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })],
  });
  const plan = planPurchase(business);
  assert.equal(quantities(plan)['dada-ayam'], undefined);
  assert.deepEqual(plan.inDrafts, [{ ingredientId: 'dada-ayam', name: 'Dada Ayam Fillet', qty: 14.5, unit: 'kg' }]);
});

test('one supplier only: everything lands in a single order that costs at least as much', () => {
  const business = stall();
  const single = planPurchase(business, { maxSuppliers: 1 });
  assert.equal(single.orders.length, 1);
  assert.ok(single.total >= planPurchase(business).total);
});

test('only the ingredients asked for are bought', () => {
  assert.deepEqual(Object.keys(quantities(planPurchase(stall(), { ingredientIds: ['cabai-rawit'] }))), ['cabai-rawit']);
});

test('a supplier with limited stock is used only when nobody else is left', () => {
  const business = stall();
  for (const ing of business.ingredients) ing.supplierQuotes['jb-agen-lama'] = 1_000;
  assert.equal(planPurchase(business).orders.some((o) => o.supplierId === 'jb-agen-lama'), false);
  const onlyLimited = planPurchase(business, {
    excludeSupplierIds: ['jb-unggas-jaya', 'jb-tani-priangan', 'jb-beras-cianjur'],
  });
  assert.deepEqual(onlyLimited.orders.map((o) => o.supplierId), ['jb-agen-lama']);
});

test('the saving against the usual supplier is the real difference, even when it is a loss', () => {
  const business = stall();
  const plan = planPurchase(business);
  const usual = business.province.suppliers.find((s) => s.isRegular)!;
  const same = plan.orders
    .flatMap((o) => o.lines)
    .reduce((sum, l) => sum + Math.round(l.qty * business.ingredients.find((i) => i.id === l.ingredientId)!.supplierQuotes[usual.id]), usual.shippingCost);
  assert.equal(plan.usualSupplier!.total, same);
  assert.equal(plan.usualSupplier!.saving, same - plan.total);

  for (const ing of business.ingredients) ing.supplierQuotes[usual.id] = 1_000;
  assert.ok(planPurchase(business).usualSupplier!.saving < 0);
});

test('warns when the delivery will not fit in the storeroom', () => {
  assert.deepEqual(planPurchase(stall()).overCapacity, []);
  const busy = planPurchase(stall(), { portions: 200 });
  assert.equal(busy.overCapacity[0].ingredientId, 'dada-ayam');
  assert.equal(busy.overCapacity[0].capacity, 25);
});

test('nothing to buy gives an empty plan, not a shipping bill', () => {
  const business = stall();
  for (const ing of business.ingredients) ing.currentStock = ing.maxCapacity;
  const plan = planPurchase(business);
  assert.deepEqual(plan.orders, []);
  assert.equal(plan.total, 0);
  assert.equal(plan.coveredAfter, 110);
});

test('exact amounts from the owner are bought as asked, from the cheapest supplier', () => {
  const plan = planPurchase(stall(), {
    items: [{ ingredientId: 'dada-ayam', qty: 10 }, { ingredientId: 'cabai-rawit', qty: 2 }],
  });
  assert.deepEqual(quantities(plan), { 'dada-ayam': 10, 'cabai-rawit': 2 });
  assert.equal(plan.total, cheapestByHand(stall(), quantities(plan), ['jb-unggas-jaya', 'jb-tani-priangan', 'jb-beras-cianjur']));
  assert.deepEqual(plan.postponed, []);
});

test('the same ingredient asked for twice becomes one line', () => {
  const plan = planPurchase(stall(), {
    items: [{ ingredientId: 'dada-ayam', qty: 4 }, { ingredientId: 'dada-ayam', qty: 6 }],
  });
  assert.deepEqual(quantities(plan), { 'dada-ayam': 10 });
});

test('a supplier named by the owner gets the whole order, even with limited stock', () => {
  const plan = planPurchase(stall(), { supplierId: 'jb-agen-lama' });
  assert.deepEqual(plan.orders.map((o) => o.supplierId), ['jb-agen-lama']);
  assert.equal(plan.usualSupplier!.saving, 0);
});

test('tells how far the whole stall gets, also when only one ingredient is bought', () => {
  const plan = planPurchase(stall(), { ingredientIds: ['dada-ayam'] });
  assert.equal(plan.stallCoveredBefore, 32);
  assert.equal(plan.coveredAfter, 110);
  assert.equal(plan.stallCoveredAfter, 51);
  assert.deepEqual(plan.runsOutNext, { name: 'Cabai Rawit Merah', afterPortions: 51 });
});

test('a budget is for the whole shopping, so waiting drafts are replaced, not counted as paid', () => {
  // The draft alone costs 718.250, more than the owner has.
  const withDraft = stall('jawa-barat', {
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })],
  });
  const plan = planPurchase(withDraft, { budget: 500_000 });
  const fresh = planPurchase(stall(), { budget: 500_000 });
  assert.deepEqual(plan.orders, fresh.orders);
  assert.equal(plan.stallCoveredBefore, 32);
  assert.deepEqual(plan.inDrafts, []);
  assert.deepEqual(plan.replacedDrafts, { orderIds: [withDraft.orders[0].id], total: 718_250 });
});

test('a budget for one ingredient, or an exact order, leaves waiting drafts alone', () => {
  const business = stall('jawa-barat', {
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })],
  });
  const none = { orderIds: [], total: 0 };
  assert.deepEqual(planPurchase(business, { budget: 200_000, ingredientIds: ['cabai-rawit'] }).replacedDrafts, none);
  assert.deepEqual(planPurchase(business, { budget: 200_000, items: [{ ingredientId: 'cabai-rawit', qty: 1 }] }).replacedDrafts, none);
  assert.deepEqual(planPurchase(business).replacedDrafts, none);
});

test('tells what the day earns without and with the purchase', () => {
  const { dayProfitBefore, dayProfitAfter } = planPurchase(stall());
  assert.equal(dayProfitBefore, -215_748);
  assert.equal(dayProfitAfter, 87_115);
});

test('tells the least money that brings the day to break-even', () => {
  const { breakEven } = planPurchase(stall(), { budget: 300_000 });
  assert.equal(breakEven!.portions, 88);
  assert.equal(planPurchase(stall(), { budget: breakEven!.total }).stallCoveredAfter, 88);
  assert.equal(planPurchase(stall(), { budget: breakEven!.total - 1 }).stallCoveredAfter, 87);
});

test('leaves break-even out when the stock is there already, it is out of reach, or only some goods are bought', () => {
  const full = stall();
  for (const ing of full.ingredients) ing.currentStock = ing.maxCapacity;
  assert.equal(planPurchase(full).breakEven, null);
  assert.equal(planPurchase(stall(), { portions: 50 }).breakEven, null);
  assert.equal(planPurchase(stall(), { ingredientIds: ['dada-ayam'] }).breakEven, null);
  const loss = stall('jawa-barat', { ingredient: { 'dada-ayam': { marketPrice: 500_000 } } });
  assert.equal(planPurchase(loss).breakEven, null);
});

/* ---- What every amount of money brings ---- */

const emptied = (business: Business, share: number): Business => ({
  ...business,
  ingredients: business.ingredients.map((i) => ({ ...i, currentStock: Number((i.currentStock * share).toFixed(1)) })),
});

test('the budget curve runs from no shopping to everything with spare stock', () => {
  const curve = budgetCurve(stall());
  assert.deepEqual(curve.points[0], { budget: 0, portions: 32, dayProfit: -215_748 });
  assert.deepEqual(curve.points.at(-1), { budget: 1_319_080, portions: 110, dayProfit: 87_115 });
  assert.equal(curve.breakEven, 485_900);
  assert.equal(curve.everything, 726_650);
  assert.equal(curve.withSpare, 1_319_080);
});

for (const id of PROVINCES) {
  for (const [state, business] of [
    ['the starting stock', stall(id)],
    ['nearly nothing left', emptied(stall(id), 0.1)],
    ['no eggs', stall(id, { ingredient: { 'telur-ayam': { currentStock: 0 } } })],
    ['a waiting draft', stall(id, { orders: [draftOrder(id, stall(id).province.suppliers[0].id, { 'dada-ayam': 6 })] })],
    ['a busy day', { ...stall(id), ingredients: stall(id).ingredients.map((i) => ({ ...i, tomorrowPredictedPortions: 200 })) }],
  ] as [string, Business][]) {
    test(`every point of the budget curve is what the plan for that money really brings: ${id}, ${state}`, () => {
      const { points, breakEven, everything } = budgetCurve(business);
      points.forEach((point, i) => {
        const before = points[i - 1];
        if (!before) return;
        assert.ok(point.budget > before.budget);
        // A few more eggs can draw chicken to the dish that needs both, which costs one portion at most.
        assert.ok(point.portions >= before.portions - 1 && point.dayProfit > before.dayProfit - 2_000);
        if (i % 9 !== 1 && i !== points.length - 1) return;
        const plan = planPurchase(business, { budget: point.budget });
        assert.deepEqual([plan.stallCoveredAfter, plan.dayProfitAfter], [point.portions, point.dayProfit], `Rp${point.budget}`);
        const short = planPurchase(business, { budget: point.budget - 1 });
        assert.deepEqual([short.stallCoveredAfter, short.dayProfitAfter], [before.portions, before.dayProfit], `Rp${point.budget - 1}`);
      });
      assert.equal(everything, planPurchase(business, { budget: 1e9 }).needTotal);
      assert.equal(breakEven, points[0].dayProfit < 0 ? (points.find((p) => p.dayProfit >= 0)?.budget ?? null) : null);
      assert.equal(planPurchase(business, { budget: 1e9 }).breakEven?.total ?? null, breakEven, 'the plan says the same');
    });
  }
}
