import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stallBrief } from '../src/ai/brief.js';
import { profitOf } from '../src/ai/profit.js';
import { draftOrder, stall } from './helpers.js';

test('tells how far the stock goes and what that means for the day', () => {
  const brief = stallBrief(stall());
  assert.equal(brief.target, 110);
  assert.equal(brief.covered, 32);
  assert.deepEqual(brief.stops.map((stop) => stop.name), ['Dada Ayam Fillet']);
  assert.equal(brief.breakEven, 88);
  // 32 portions earn 32 x 3.882,86 - 340.000.
  assert.equal(brief.profitAsIs, -215_748);
  assert.equal(brief.profitAtTarget, 87_115);
  assert.equal(brief.drafts, null);
  assert.deepEqual(brief.rows.map((r) => r.coversPortions), [32, 51, 93, 110, 133, 183]);
});

test('without eggs the day still earns what the other dishes bring in', () => {
  const brief = stallBrief(stall('jawa-barat', { ingredient: { 'telur-ayam': { currentStock: 0 }, 'dada-ayam': { currentStock: 25 }, 'cabai-rawit': { currentStock: 8 }, 'beras-pandan': { currentStock: 40 } } }));
  assert.equal(brief.covered, 80);
  // 65 x 3.127 and 15 x 4.076 per portion, minus the fixed Rp340.000.
  const [sambalDadak, , krispi] = profitOf(stall()).menus;
  assert.equal(brief.profitAsIs, 65 * sambalDadak.profitPerPortion + 15 * krispi.profitPerPortion - 340_000);
  assert.ok(brief.profitAsIs > -340_000);
});

test('goods in waiting drafts are kept apart from the stock', () => {
  const draft = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 });
  const { covered, rows, drafts } = stallBrief(stall('jawa-barat', { orders: [draft] }));
  assert.equal(covered, 32);
  assert.deepEqual(drafts, { total: 718_250, covered: 51 });
  const [chicken, chili] = rows;
  assert.deepEqual([chicken.coversPortions, chicken.inDrafts, chicken.coversWithDrafts], [32, 14.5, 135]);
  assert.deepEqual([chili.coversPortions, chili.inDrafts, chili.coversWithDrafts], [51, 0, 51]);
});
