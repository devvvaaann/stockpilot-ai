import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_ROUNDS, MAX_SUGGESTIONS, suggestWithGemini } from '../server/gemini.js';
import { planPurchase } from '../src/ai/purchasePlan.js';
import type { GeminiSuggestion } from '../src/ai/askGemini.js';
import { call, fakeGemini, says, thought, type Reply } from './fakeGemini.js';
import { stall } from './helpers.js';

async function run(replies: Reply[], signal = new AbortController().signal) {
  const google = await fakeGemini(replies);
  let suggestions: GeminiSuggestion[] | null = null;
  let error: Error | null = null;
  try {
    suggestions = await suggestWithGemini(google.ai, stall(), signal);
  } catch (e) {
    error = e as Error;
  }
  google.close();
  return { suggestions, error, requests: google.requests };
}
const show = (...suggestions: object[]) => ({ steps: [call('show_suggestions', { suggestions }, 'tampil')] });
const eggs = {
  title: 'Tawarkan menu telur saat ayam mulai habis',
  reason: 'Kalau harga dada ayam naik 20%, besok rugi Rp60.890.',
  calculation: 1,
};
const chickenUp = call('simulate_profit', { ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }] }, 'c1');
const lastStep = (request: { body: any }) => request.body.input.at(-1);

test('gives back suggestions with the calculation each one rests on', async () => {
  const { suggestions, requests } = await run([{ steps: [thought('tanda-1'), chickenUp] }, show(eggs)]);
  assert.deepEqual(suggestions, [
    {
      title: eggs.title,
      reason: eggs.reason,
      tool: 'simulate_profit',
      args: { ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 20 }] },
    },
  ]);
  const result = lastStep(requests[1]);
  assert.equal(result.type, 'function_result');
  assert.equal(result.call_id, 'c1');
  assert.equal(result.result.calculation, 1);
  assert.equal(result.result.after.dailyProfit, -60_890);
});

test('sends back everything Gemini produced unchanged, thought signatures included', async () => {
  const made = [thought('tanda-rahasia'), call('check_stock', {}, 'c1')];
  const { requests } = await run([{ steps: made }, show()]);
  assert.deepEqual(requests[1].body.input.slice(1, 3), made);
});

test('tells Gemini the state of the stall and what is on the screen already, and asks Google not to keep it', async () => {
  const { requests } = await run([show()]);
  const [{ body, key, path }] = requests;
  assert.match(path, /\/interactions/);
  assert.equal(key, 'kunci-uji');
  assert.equal(body.store, false);
  assert.equal(body.model, 'gemini-4-hydrogen');
  assert.deepEqual(
    body.tools.map((t: any) => t.name),
    ['check_stock', 'plan_purchase', 'compare_suppliers', 'simulate_profit', 'recommend_menu_price', 'show_suggestions']
  );
  assert.ok(body.tools.every((t: any) => t.type === 'function' && t.parameters.type === 'object'));
  const first = JSON.stringify(body.input[0]);
  assert.ok(first.includes('portionsCovered'));
  assert.ok(first.includes('Belanja Rp726.650, cukup untuk 110 porsi'));
});

test('several calculations in one go are all answered and numbered', async () => {
  const { requests, suggestions } = await run([
    { steps: [call('check_stock', {}, 'a'), call('compare_suppliers', { ingredientId: 'dada-ayam' }, 'b')] },
    show({ title: 'Ambil ayam di Mitra Unggas Jaya', reason: 'Itu yang termurah dengan ongkir.', calculation: 2 }),
  ]);
  const results = requests[1].body.input.slice(-2);
  assert.deepEqual(results.map((s: any) => [s.call_id, s.result.calculation]), [['a', 1], ['b', 2]]);
  assert.equal(suggestions![0].tool, 'compare_suppliers');
});

test('a wrong argument goes back as an error, takes no number, and Gemini can correct itself', async () => {
  const { requests, suggestions } = await run([
    { steps: [call('compare_suppliers', { ingredientId: 'keju' }, 'a')] },
    { steps: [call('compare_suppliers', { ingredientId: 'telur-ayam' }, 'b')] },
    show({ title: 'Cek harga telur', reason: 'Pemasok lain bisa lebih murah.', calculation: 1 }),
  ]);
  const refused = lastStep(requests[1]);
  assert.equal(refused.is_error, true);
  assert.match(refused.result, /keju/);
  assert.deepEqual(suggestions![0].args, { ingredientId: 'telur-ayam' });
});

test('a made-up amount goes back once, and the corrected suggestion is used', async () => {
  const { requests, suggestions } = await run([
    { steps: [chickenUp] },
    show({ ...eggs, reason: 'Besok rugi Rp123.456.' }),
    show(eggs),
  ]);
  const refused = lastStep(requests[2]);
  assert.equal(refused.is_error, true);
  assert.match(refused.result, /Rp123\.456/);
  assert.equal(suggestions![0].reason, eggs.reason);
});

test('a suggestion that stays wrong is left out, the good ones are kept', async () => {
  const wrong = [
    { ...eggs, title: 'Naikkan harga jadi Rp999.999' },
    { ...eggs, calculation: 7 },
    { ...eggs, title: '' },
  ];
  for (const bad of wrong) {
    const { suggestions, requests } = await run([{ steps: [chickenUp] }, show(eggs, bad)]);
    assert.equal(requests.length, 3, 'one chance to correct it');
    assert.deepEqual(suggestions!.map((s) => s.title), [eggs.title]);
  }
});

test('amounts the owner can already see on the screen may be repeated', async () => {
  const seen = { ...eggs, reason: 'Belanja Rp726.650 cukup untuk 110 porsi, asal harga ayam tidak lewat Rp55.300.' };
  const { suggestions, requests } = await run([{ steps: [chickenUp] }, show(seen)]);
  assert.equal(requests.length, 2);
  assert.equal(suggestions![0].reason, seen.reason);
});

test('no more than a few suggestions, without markup, and none is fine too', async () => {
  const many = Array.from({ length: 6 }, (_, i) => ({ ...eggs, title: `**Saran** ke ${i}` }));
  const { suggestions } = await run([{ steps: [chickenUp] }, show(...many)]);
  assert.equal(suggestions!.length, MAX_SUGGESTIONS);
  assert.equal(suggestions![0].title, 'Saran ke 0');
  assert.deepEqual((await run([show()])).suggestions, []);
});

test('an answer in plain text is not shown: Gemini has to hand in suggestions', async () => {
  const { suggestions, requests } = await run([{ steps: [chickenUp] }, { steps: [says('Halo! Ada yang bisa dibantu?')] }, show(eggs)]);
  assert.deepEqual(requests[2].body.generation_config.tool_choice, {
    allowed_tools: { mode: 'any', tools: ['show_suggestions'] },
  });
  assert.equal(suggestions!.length, 1);
});

test('Gemini cannot keep calculating for ever', async () => {
  const { requests, error } = await run([{ steps: [call('check_stock', {})] }]);
  assert.equal(requests.length, MAX_ROUNDS);
  assert.deepEqual(requests.at(-1)!.body.generation_config.tool_choice, {
    allowed_tools: { mode: 'any', tools: ['show_suggestions'] },
  });
  assert.ok(error);
});

test('a shopping suggestion is worked out by the app, whatever Gemini writes', async () => {
  const { suggestions, requests } = await run([
    { steps: [call('plan_purchase', { budget: 500_000 }, 'c1')] },
    show({ title: 'Belanja Rp497.500 dulu', reason: 'Cukup untuk 89 porsi.', calculation: 1 }),
  ]);
  assert.equal(lastStep(requests[1]).result.total, planPurchase(stall(), { budget: 500_000 }).total);
  assert.deepEqual([suggestions![0].tool, suggestions![0].args], ['plan_purchase', { budget: 500_000 }]);
});

for (const [what, reply] of [
  ['an error from Google', { httpError: 429 }],
  ['an answer cut off halfway', { status: 'incomplete', steps: [says('Belanja habis')] }],
] as [string, Reply][]) {
  test(`${what} is reported quickly`, async () => {
    const started = Date.now();
    const { error, suggestions } = await run([reply]);
    assert.ok(error);
    assert.equal(suggestions, null);
    assert.ok(Date.now() - started < 3_000, 'took too long to give up');
  });
}

test('stops when the owner leaves', async () => {
  const leaving = new AbortController();
  setTimeout(() => leaving.abort(), 50);
  const { error } = await run([{ hang: true }], leaving.signal);
  assert.ok(error);
});
