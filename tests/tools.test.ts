import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planPurchase } from '../src/ai/purchasePlan.js';
import { runTool, toolDefinitions, ToolError } from '../src/ai/tools.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

const names = () => toolDefinitions(stall()).map((t) => t.name);

test('every tool has a description, a JSON schema and a label for the screen', () => {
  for (const tool of toolDefinitions(stall())) {
    assert.match(tool.name, /^[a-z_]+$/);
    assert.ok(tool.description.length > 40, tool.name);
    assert.equal(tool.parameters.type, 'object');
    assert.ok(tool.label.length > 5, tool.name);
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
        const { result, summary } = runTool(business, name, {});
        assert.equal(typeof result, 'object', name);
        assert.ok(summary.length > 5, name);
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
  refused('plan_purchase', { budget: -5 });
  refused('plan_purchase', { budget: 'banyak' });
  refused('plan_purchase', { ingredientIds: ['keju'] });
  refused('compare_suppliers', {});
  refused('simulate_profit', {});
  refused('simulate_profit', { ingredientPrices: [{ ingredientId: 'dada-ayam' }] });
  refused('recommend_menu_price', { targetMarginPct: 100 });
  refused('propose_stock_update', { changes: [{ ingredientId: 'dada-ayam', newStock: -1 }] });
  refused('propose_menu_price', { changes: [{ menuId: 'jb-geprek-dadak', newPrice: 0 }] });
});

test('names are accepted where ids are expected', () => {
  const { result } = runTool(stall(), 'compare_suppliers', { ingredientId: 'Cabai' });
  assert.equal((result as any).ingredientId, 'cabai-rawit');
});

test('the overview tells whether tomorrow\'s stock reaches break-even', () => {
  const { result } = runTool(stall(), 'get_business_overview', {});
  assert.equal((result as any).stock.portionsCovered, 32);
  assert.equal((result as any).stock.portionsNeeded, 110);
  assert.deepEqual((result as any).stock.stops.map((s: any) => s.name), ['Dada Ayam Fillet']);
  assert.equal((result as any).stock.dayProfit, -215_748);
  assert.equal((result as any).profit.breakEvenPortions, 88);
});

test('plan_purchase only calculates, propose_purchase_order makes a card to approve', () => {
  const business = stall();
  assert.equal(runTool(business, 'plan_purchase', { budget: 500_000 }).proposal, undefined);
  const { proposal } = runTool(business, 'propose_purchase_order', { budget: 500_000 });
  assert.equal(proposal?.kind, 'orders');
  const plan = planPurchase(business, { budget: 500_000 });
  assert.equal(proposal?.kind === 'orders' && proposal.total, plan.total);
});

test('an exact amount asked for by the owner is ordered as asked', () => {
  const { proposal } = runTool(stall(), 'propose_purchase_order', {
    items: [{ ingredientId: 'dada-ayam', qty: 10 }],
  });
  assert.ok(proposal?.kind === 'orders');
  assert.equal(proposal.orders.length, 1);
  assert.deepEqual(proposal.orders[0].lines.map((l) => [l.ingredientId, l.qty, l.unitPrice]), [['dada-ayam', 10, 48_500]]);
  assert.equal(proposal.total, 500_000);
});

test('the owner can name the supplier', () => {
  const { proposal } = runTool(stall(), 'propose_purchase_order', {
    items: [{ ingredientId: 'dada-ayam', qty: 10 }],
    supplierId: 'jb-agen-lama',
  });
  assert.ok(proposal?.kind === 'orders');
  assert.equal(proposal.orders[0].supplierId, 'jb-agen-lama');
  assert.equal(proposal.total, 545_000);
});

test('no order card is made when there is nothing to buy', () => {
  const business = stall();
  for (const ing of business.ingredients) ing.currentStock = ing.maxCapacity;
  const { proposal, result } = runTool(business, 'propose_purchase_order', {});
  assert.equal(proposal, undefined);
  assert.match(JSON.stringify(result), /tidak ada/i);
});

test('goods that are only in waiting drafts are not called stock', () => {
  const need = planPurchase(stall()).orders;
  const drafts = need.map((o) =>
    draftOrder('jawa-barat', o.supplierId, Object.fromEntries(o.lines.map((l) => [l.ingredientId, l.qty])))
  );
  const { result, proposal } = runTool(stall('jawa-barat', { orders: drafts }), 'propose_purchase_order', {});
  assert.equal(proposal, undefined);
  assert.match((result as any).note, /draf yang menunggu persetujuan/);
});

test('a stock correction shows the old and the new amount', () => {
  const { proposal } = runTool(stall(), 'propose_stock_update', {
    changes: [{ ingredientId: 'dada-ayam', newStock: 3 }],
  });
  assert.ok(proposal?.kind === 'stock');
  assert.deepEqual(proposal.changes, [
    { ingredientId: 'dada-ayam', name: 'Dada Ayam Fillet', unit: 'kg', from: 4.5, to: 3 },
  ]);
});

test('a price change shows what it does to the profit per portion', () => {
  const { proposal } = runTool(stall(), 'propose_menu_price', {
    changes: [{ menuId: 'jb-geprek-dadak', newPrice: 19_000 }],
  });
  assert.ok(proposal?.kind === 'menu_price');
  assert.deepEqual(proposal.changes, [
    {
      menuId: 'jb-geprek-dadak', name: 'Paket Ayam Geprek Sambal Dadak',
      from: 18_000, to: 19_000, profitFrom: 3_127, profitTo: 4_127,
    },
  ]);
});

test('waiting drafts are part of the overview and of the order list', () => {
  const business = stall('jawa-barat', { orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })] });
  const overview = runTool(business, 'get_business_overview', {}).result as any;
  assert.equal(overview.stock.portionsCovered, 32);
  assert.equal(overview.stock.portionsCoveredWithWaitingDrafts, 51);
  const orders = runTool(business, 'list_orders', {}).result as any;
  assert.equal(orders.waitingForApproval.length, 1);
  assert.equal(orders.waitingForApproval[0].total, 718_250);
});
