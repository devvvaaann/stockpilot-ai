import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyProposal, isOutdated, type Proposal } from '../src/ai/proposals.js';
import { runTool } from '../src/ai/tools.js';
import { simulateDynamicBEP } from '../src/utils/calculations.js';
import { draftOrder, stall } from './helpers.js';

const now = new Date(2026, 11, 29, 5, 7);
const propose = (tool: string, args: Record<string, unknown>, business = stall()) => {
  const { proposal } = runTool(business, tool, args);
  return { business, proposal: proposal as Proposal };
};
const dataOf = (business: ReturnType<typeof stall>) => ({
  ingredients: business.ingredients,
  orders: business.orders,
  menuPrices: {},
});

test('an approved shopping plan becomes one draft per supplier, still waiting for the owner', () => {
  const { business, proposal } = propose('propose_purchase_order', {});
  assert.ok(proposal.kind === 'orders');
  const { orders } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(orders.length, proposal.orders.length);
  assert.ok(orders.length > 1);
  for (const order of orders) assert.equal(order.status, 'Menunggu Persetujuan');
  assert.equal(orders.reduce((sum, o) => sum + o.totalAmount, 0), proposal.total);
  assert.equal(new Set(orders.map((o) => o.poNumber)).size, orders.length);
  assert.equal(new Set(orders.map((o) => o.id)).size, orders.length);
  assert.match(orders[0].poNumber, /^PO-[A-Z]+-\d{4}$/);
  assert.equal(orders[0].createdAt, '05.07 WIB');
  assert.equal(orders[0].bepAfter, simulateDynamicBEP(business.province, business.ingredients).bepPortions);
});

test('the savings on the drafts add up to the real difference with the usual supplier', () => {
  const { business, proposal } = propose('propose_purchase_order', {});
  assert.ok(proposal.kind === 'orders');
  const { orders } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(orders.reduce((sum, o) => sum + o.savingsAmount, 0), proposal.usualSupplier!.saving);
});

test('no saving is claimed when there is none', () => {
  const { business, proposal } = propose('propose_purchase_order', { supplierId: 'jb-agen-lama' });
  const { orders } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(orders[0].savingsAmount, 0);

  const dear = stall();
  for (const ing of dear.ingredients) ing.supplierQuotes['jb-agen-lama'] = 1_000;
  const second = propose('propose_purchase_order', {}, dear);
  const result = applyProposal(dataOf(dear), second.proposal, dear.province, now);
  assert.ok(result.orders.every((o) => o.savingsAmount >= 0));
});

test('new drafts go on top and existing orders stay', () => {
  const old = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 2 });
  const { business, proposal } = propose('propose_purchase_order', {}, stall('jawa-barat', { orders: [old] }));
  const { orders } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(orders.at(-1), business.orders[0]);
});

test('an approved stock note changes only that ingredient', () => {
  const { business, proposal } = propose('propose_stock_update', {
    changes: [{ ingredientId: 'cabai-rawit', newStock: 0.4 }],
  });
  const { ingredients } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(ingredients[1].currentStock, 0.4);
  assert.equal(ingredients[0], business.ingredients[0]);
});

test('an approved price is remembered next to earlier price changes', () => {
  const { business, proposal } = propose('propose_menu_price', {
    changes: [{ menuId: 'jb-geprek-dadak', newPrice: 19_000 }],
  });
  const data = { ...dataOf(business), menuPrices: { 'jb-geprek-telur': 23_000 } };
  assert.deepEqual(applyProposal(data, proposal, business.province, now).menuPrices, {
    'jb-geprek-telur': 23_000,
    'jb-geprek-dadak': 19_000,
  });
});

test('a plan within a budget puts aside the drafts it replaces, and only those', () => {
  const draft = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 });
  const sent = draftOrder('jawa-barat', 'jb-tani-priangan', { 'cabai-rawit': 1 }, 'Terkirim ke Pemasok');
  const { business, proposal } = propose('propose_purchase_order', { budget: 500_000 }, stall('jawa-barat', { orders: [draft, sent] }));
  const { orders } = applyProposal(dataOf(business), proposal, business.province, now);
  assert.equal(orders.find((o) => o.id === draft.id)!.status, 'Diabaikan');
  assert.equal(orders.find((o) => o.id === sent.id)!.status, 'Terkirim ke Pemasok');
  const waiting = orders.filter((o) => o.status === 'Menunggu Persetujuan');
  assert.ok(waiting.reduce((sum, o) => sum + o.totalAmount, 0) <= 500_000);
});

test('a card tells whether its starting point includes drafts that are still waiting', () => {
  const orders = [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })];
  const countsDrafts = (args: Record<string, unknown>, business = stall('jawa-barat', { orders })) => {
    const { proposal } = propose('propose_purchase_order', args, business);
    return proposal.kind === 'orders' && proposal.countsDrafts;
  };
  assert.equal(countsDrafts({}), true);
  assert.equal(countsDrafts({ budget: 500_000 }), false, 'the plan replaces them');
  assert.equal(countsDrafts({}, stall()), false);
});

test('a card is out of date once the numbers behind it have changed', () => {
  const start = stall();
  const cards = [
    ['propose_purchase_order', {}],
    ['propose_stock_update', { changes: [{ ingredientId: 'dada-ayam', newStock: 3 }] }],
    ['propose_menu_price', { changes: [{ menuId: 'jb-geprek-dadak', newPrice: 19_000 }] }],
  ] as [string, Record<string, unknown>][];
  const [orders, stock, price] = cards.map(([tool, args]) => propose(tool, args, start).proposal);
  for (const card of [orders, stock, price]) assert.equal(isOutdated(card, start), false);

  const lessChicken = stall('jawa-barat', { ingredient: { 'dada-ayam': { currentStock: 4 } } });
  assert.deepEqual([orders, stock, price].map((c) => isOutdated(c, lessChicken)), [true, true, false]);

  const lessChili = stall('jawa-barat', { ingredient: { 'cabai-rawit': { currentStock: 0.1 } } });
  assert.deepEqual([orders, stock, price].map((c) => isOutdated(c, lessChili)), [true, false, false]);

  const newDraft = stall('jawa-barat', { orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 2 })] });
  assert.deepEqual([orders, stock, price].map((c) => isOutdated(c, newDraft)), [true, false, false]);

  const newPrice = stall('jawa-barat', { menuPrices: { 'jb-geprek-dadak': 18_500 } });
  assert.deepEqual([orders, stock, price].map((c) => isOutdated(c, newPrice)), [false, false, true]);
});

test('a card stays good after a trip over the network, and is spent once it is used', () => {
  const { business, proposal } = propose('propose_purchase_order', {});
  const received = JSON.parse(JSON.stringify(proposal)) as Proposal;
  assert.equal(isOutdated(received, business), false);
  const after = applyProposal(dataOf(business), received, business.province, now);
  assert.equal(isOutdated(received, { ...business, orders: after.orders }), true);
});
