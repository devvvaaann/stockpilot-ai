import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stallBrief, suggestQuestions } from '../src/ai/brief.js';
import type { Business } from '../src/ai/business.js';
import type { ChatEvent } from '../src/ai/chat.js';
import { answerLocally } from '../src/ai/localAgent.js';
import { profitOf } from '../src/ai/profit.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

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

function emptied(business: Business, stock: (max: number) => number): Business {
  return { ...business, ingredients: business.ingredients.map((i) => ({ ...i, currentStock: stock(i.maxCapacity) })) };
}
const answerTo = (business: Business, question: string) => {
  const events: ChatEvent[] = [...answerLocally(business, [{ role: 'user', text: question }])];
  return {
    text: events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join(''),
    cards: events.flatMap((e) => (e.type === 'proposal' ? [e.proposal] : [])),
  };
};

for (const provinceId of PROVINCES) {
  for (const [state, business] of [
    ['the starting stock', stall(provinceId)],
    ['empty shelves', emptied(stall(provinceId), () => 0)],
    ['full shelves', emptied(stall(provinceId), (max) => max)],
  ] as [string, Business][]) {
    test(`every suggested question gets a real answer: ${provinceId} with ${state}`, () => {
      const questions = suggestQuestions(business);
      assert.ok(questions.length >= 3);
      assert.equal(new Set(questions).size, questions.length);
      for (const question of questions) {
        const { text } = answerTo(business, question);
        assert.doesNotMatch(text, /belum paham/, question);
        assert.ok(text.length > 20, question);
      }
    });
  }
}

test('short stock puts the shopping first, and one tap gives a card for all portions', () => {
  const [first] = suggestQuestions(stall());
  const { cards } = answerTo(stall(), first);
  assert.ok(cards[0].kind === 'orders');
  assert.equal(cards[0].coveredAfter, 110);
});

test('a suggested budget is a round amount that does not cover everything', () => {
  const question = suggestQuestions(stall()).find((q) => /modal/i.test(q))!;
  const { cards, text } = answerTo(stall(), question);
  assert.ok(cards[0].kind === 'orders');
  assert.ok(cards[0].coveredAfter > 32 && cards[0].coveredAfter < 110, text);
  assert.match(question, /Rp\d+00\.000/);
});

test('a waiting draft does not shrink the suggested budget, because a budget plan replaces it', () => {
  const draft = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 });
  const budgetIn = (business: Business) => suggestQuestions(business).find((q) => /modal/i.test(q));
  assert.equal(budgetIn(stall('jawa-barat', { orders: [draft] })), budgetIn(stall()));
});

test('once waiting drafts cover tomorrow, more shopping is not suggested', () => {
  const { cards } = answerTo(stall(), suggestQuestions(stall())[0]);
  assert.ok(cards[0].kind === 'orders');
  const drafts = cards[0].orders.map((order) =>
    draftOrder('jawa-barat', order.supplierId, Object.fromEntries(order.lines.map((l) => [l.ingredientId, l.qty])))
  );
  const covered = stall('jawa-barat', { orders: drafts });
  assert.equal(stallBrief(covered).drafts?.covered, 110);
  assert.deepEqual(suggestQuestions(covered).filter((q) => /belanja|modal/i.test(q)), []);
});

test('what was asked already is not suggested again', () => {
  const [first, second] = suggestQuestions(stall());
  const next = suggestQuestions(stall(), [first.toUpperCase()]);
  assert.equal(next[0], second);
  assert.ok(!next.includes(first));
});
