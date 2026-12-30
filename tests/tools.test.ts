import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planPurchase } from '../src/ai/purchasePlan.js';
import { businessOverview, runTool, toolDefinitions, ToolError } from '../src/ai/tools.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

const names = () => toolDefinitions(stall()).map((t) => t.name);

test('every tool has a description and a JSON schema', () => {
  for (const tool of toolDefinitions(stall())) {
    assert.match(tool.name, /^[a-z_]+$/);
    assert.ok(tool.description.length > 40, tool.name);
    assert.equal(tool.parameters.type, 'object');
  }
  assert.equal(new Set(names()).size, names().length);
});

test('ids in the schemas are the ones of this province', () => {
  const schema = JSON.stringify(toolDefinitions(stall('sumatera-barat')));
  assert.ok(schema.includes('sb-ayam-lado') && schema.includes('sb-padang-unggas'));
  assert.equal(schema.includes('jb-'), false);
});

test('every tool runs without arguments or says what is missing', () => {
  for (const id of PROVINCES) {
    const business = stall(id);
    for (const { name } of toolDefinitions(business)) {
      try {
        const calculation = runTool(business, name, {});
        assert.equal(calculation.tool, name);
        assert.equal(typeof calculation.result, 'object', name);
        assert.ok(calculation.summary.length > 5, name);
      } catch (error) {
        assert.ok(error instanceof ToolError, `${name}: ${error}`);
      }
    }
  }
});

test('an unknown tool or a wrong argument is refused with a clear message', () => {
  const business = stall();
  const refused = (name: string, args: Record<string, unknown>) =>
    assert.throws(() => runTool(business, name, args), (e) => e instanceof ToolError && e.message.length > 10);
  refused('send_order', {});
  refused('toString', {});
  refused('plan_purchase', { budget: -5 });
  refused('plan_purchase', { budget: 'banyak' });
  refused('plan_purchase', { ingredientIds: ['keju'] });
  refused('compare_suppliers', {});
  refused('simulate_profit', {});
  refused('simulate_profit', { ingredientPrices: [{ ingredientId: 'dada-ayam' }] });
  refused('simulate_profit', { menuPrices: [{ menuId: 'jb-geprek-dadak', newPrice: 0 }] });
  refused('recommend_menu_price', { targetMarginPct: 100 });
});

test('full names are accepted where ids are expected, loose words are not', () => {
  const { result } = runTool(stall(), 'compare_suppliers', { ingredientId: ' cabai rawit merah ' });
  assert.equal((result as any).ingredientId, 'cabai-rawit');
  assert.throws(() => runTool(stall(), 'compare_suppliers', { ingredientId: 'cabai' }), /cabai-rawit \(Cabai Rawit Merah\)/);
});

test('the overview tells whether tomorrow\'s stock reaches break-even', () => {
  const overview = businessOverview(stall());
  assert.equal(overview.stock.portionsCovered, 32);
  assert.equal(overview.stock.portionsNeeded, 110);
  assert.deepEqual(overview.stock.stops.map((s) => s.name), ['Dada Ayam Fillet']);
  assert.equal(overview.stock.dayProfit, -215_748);
  assert.equal(overview.profit.breakEvenPortions, 88);
});

test('waiting drafts are in the overview, with what is in them', () => {
  const orders = [
    draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }),
    draftOrder('jawa-barat', 'jb-tani-priangan', { 'cabai-rawit': 1 }, 'Terkirim ke Pemasok'),
  ];
  const overview = businessOverview(stall('jawa-barat', { orders }));
  assert.equal(overview.stock.portionsCovered, 32);
  assert.equal(overview.stock.portionsCoveredWithWaitingDrafts, 51);
  assert.deepEqual(
    overview.waitingDrafts.map((draft) => [draft.supplier, draft.total, draft.items.map((i) => `${i.qty} ${i.unit} ${i.name}`)]),
    [['Mitra Unggas Jaya', 718_250, ['14.5 kg Dada Ayam Fillet']]]
  );
});

/* ---- What the owner can do with a calculation ---- */

test('a purchase that buys something can be put into the orders', () => {
  const business = stall();
  const { proposal } = runTool(business, 'plan_purchase', { budget: 500_000 });
  assert.ok(proposal?.kind === 'orders');
  assert.equal(proposal.total, planPurchase(business, { budget: 500_000 }).total);
});

test('exact amounts from one supplier are ordered as asked', () => {
  const { proposal } = runTool(stall(), 'plan_purchase', {
    items: [{ ingredientId: 'dada-ayam', qty: 10 }],
    supplierId: 'jb-agen-lama',
  });
  assert.ok(proposal?.kind === 'orders');
  assert.equal(proposal.orders.length, 1);
  assert.equal(proposal.orders[0].supplierId, 'jb-agen-lama');
  assert.deepEqual(proposal.orders[0].lines.map((l) => [l.ingredientId, l.qty]), [['dada-ayam', 10]]);
  assert.equal(proposal.total, 545_000);
});

test('with nothing to buy there is nothing to order', () => {
  const business = stall();
  for (const ing of business.ingredients) ing.currentStock = ing.maxCapacity;
  const { proposal, summary } = runTool(business, 'plan_purchase', {});
  assert.equal(proposal, undefined);
  assert.match(summary, /tidak ada/i);
});

test('a suggested selling price can be used, and shows what it does to the profit per portion', () => {
  const { proposal } = runTool(stall(), 'recommend_menu_price', {
    menuIds: ['jb-geprek-dadak'],
    ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }],
  });
  assert.ok(proposal?.kind === 'menu_price');
  assert.deepEqual(proposal.changes.map(({ menuId, from, to }) => [menuId, from, to]), [['jb-geprek-dadak', 18_000, 19_500]]);
  assert.deepEqual([proposal.changes[0].profitFrom, proposal.changes[0].profitTo], [3_127, 4_627]);
});

test('a price that is fine as it is has no button', () => {
  const cheaper = stall('jawa-barat', { ingredient: { 'dada-ayam': { previousMarketPrice: 60_000 } } });
  assert.equal(runTool(cheaper, 'recommend_menu_price', {}).proposal, undefined);
});

test('trying out selling prices can be used too, but not a wish about anything else', () => {
  const menuPrices = [{ menuId: 'jb-geprek-telur', newPrice: 21_000 }];
  const trial = runTool(stall(), 'simulate_profit', { menuPrices });
  assert.ok(trial.proposal?.kind === 'menu_price');
  assert.deepEqual(trial.proposal.changes.map(({ menuId, to }) => [menuId, to]), [['jb-geprek-telur', 21_000]]);
  assert.equal(runTool(stall(), 'simulate_profit', { menuPrices, volumeChangePct: 10 }).proposal, undefined);
  assert.equal(runTool(stall(), 'simulate_profit', { portions: 150 }).proposal, undefined);
});
