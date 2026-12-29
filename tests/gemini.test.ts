import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatEvent, ChatTurn } from '../src/ai/chat.js';
import { answerWithGemini, MAX_ROUNDS } from '../server/gemini.js';
import { planPurchase } from '../src/ai/purchasePlan.js';
import { call, fakeGemini, says, thought, type Reply } from './fakeGemini.js';
import { stall } from './helpers.js';

async function ask(
  replies: Reply[],
  question: string | ChatTurn[] = 'modal 500rb beli apa?',
  signal = new AbortController().signal
) {
  const google = await fakeGemini(replies);
  const turns = typeof question === 'string' ? [{ role: 'user' as const, text: question }] : question;
  const events: ChatEvent[] = [];
  try {
    for await (const event of answerWithGemini(google.ai, stall(), turns, signal)) events.push(event);
    return { events, requests: google.requests, text: textOf(events), error: null };
  } catch (error) {
    return { events, requests: google.requests, text: textOf(events), error: error as Error };
  } finally {
    google.close();
  }
}
const textOf = (events: ChatEvent[]) => events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('');
const lastStep = (request: { body: any }) => request.body.input.at(-1);

test('runs the tool Gemini asks for and hands back the real result', async () => {
  const { events, requests, text } = await ask([
    { steps: [thought('tanda-1'), call('plan_purchase', { budget: 500_000 }, 'c1')] },
    { steps: [says('Bisa cukup untuk 89 porsi.')] },
  ]);
  const result = lastStep(requests[1]);
  assert.equal(result.type, 'function_result');
  assert.equal(result.call_id, 'c1');
  assert.equal(result.name, 'plan_purchase');
  assert.equal(result.result.total, planPurchase(stall(), { budget: 500_000 }).total);
  assert.equal(text, 'Bisa cukup untuk 89 porsi.');
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'gemini', unverified: [] });
  assert.ok(events.some((e) => e.type === 'step' && e.label === 'Mencari belanja termurah' && e.status === 'done'));
});

test('sends back everything Gemini produced unchanged, thought signatures included', async () => {
  const made = [thought('tanda-rahasia'), call('check_stock', {}, 'c1')];
  const { requests } = await ask([{ steps: made }, { steps: [says('Cukup 32 porsi.')] }]);
  assert.deepEqual(requests[1].body.input.slice(1, 3), made);
});

test('gives Gemini the tools and the state of the stall, and asks Google not to keep it', async () => {
  const { requests } = await ask([{ steps: [says('Cukup 32 porsi.')] }]);
  const [{ body, key, path }] = requests;
  assert.match(path, /\/interactions/);
  assert.equal(key, 'kunci-uji');
  assert.equal(body.store, false);
  assert.equal(body.model, 'gemini-4-hydrogen');
  assert.ok(body.tools.length >= 10);
  assert.ok(body.tools.every((t: any) => t.type === 'function' && t.parameters.type === 'object'));
  const first = JSON.stringify(body.input[0]);
  assert.ok(first.includes('portionsCovered') && first.includes('modal 500rb beli apa?'));
});

test('several tools in one go are all answered', async () => {
  const { requests } = await ask([
    { steps: [call('check_stock', {}, 'a'), call('compare_suppliers', { ingredientId: 'dada-ayam' }, 'b')] },
    { steps: [says('Beres.')] },
  ]);
  assert.deepEqual(requests[1].body.input.slice(-2).map((s: any) => s.call_id), ['a', 'b']);
});

test('a wrong argument goes back as an error, so Gemini can correct itself', async () => {
  const { requests, events, text } = await ask([
    { steps: [call('compare_suppliers', { ingredientId: 'keju' }, 'a')] },
    { steps: [says('Keju tidak ada di daftar.')] },
  ]);
  const result = lastStep(requests[1]);
  assert.equal(result.is_error, true);
  assert.match(result.result, /keju/);
  assert.ok(events.some((e) => e.type === 'step' && e.status === 'failed'));
  assert.equal(text, 'Keju tidak ada di daftar.');
});

test('a made-up amount never reaches the owner: Gemini has to write it again', async () => {
  const { requests, text, events } = await ask([
    { steps: [says('Belanja habis Rp123.456.')] },
    { steps: [call('plan_purchase', { budget: 500_000 })] },
    { steps: [says('Belanja habis Rp497.500.')] },
  ]);
  assert.match(JSON.stringify(lastStep(requests[1])), /Rp123\.456/);
  assert.equal(text, 'Belanja habis Rp497.500.');
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'gemini', unverified: [] });
});

test('an amount that stays unproven is marked', async () => {
  const { text, events, requests } = await ask([{ steps: [says('Untung Rp999.999.')] }]);
  assert.equal(requests.length, 2);
  assert.equal(text, 'Untung Rp999.999.');
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'gemini', unverified: ['Rp999.999'] });
});

test('an amount from an earlier answer has to be worked out again, it may be out of date', async () => {
  const { requests } = await ask(
    [{ steps: [says('Seperti tadi, Rp777.000.')] }, { steps: [says('Saya hitung ulang dulu.')] }],
    [
      { role: 'user', text: 'belanja berapa?' },
      { role: 'assistant', text: 'Rp777.000.' },
      { role: 'user', text: 'berapa tadi?' },
    ]
  );
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].body.input.map((s: any) => s.type), ['user_input', 'model_output', 'user_input']);
});

test('a proposal becomes a card, and only the last one of its kind is shown', async () => {
  const { events } = await ask([
    { steps: [call('propose_purchase_order', { budget: 300_000 }, 'a')] },
    { steps: [call('propose_purchase_order', { budget: 500_000 }, 'b')] },
    { steps: [says('Kartunya sudah siap.')] },
  ]);
  const cards = events.flatMap((e) => (e.type === 'proposal' ? [e.proposal] : []));
  assert.equal(cards.length, 1);
  assert.ok(cards[0].kind === 'orders');
  assert.equal(cards[0].total, planPurchase(stall(), { budget: 500_000 }).total);
});

test('Gemini cannot keep calling tools for ever', async () => {
  const { requests, error } = await ask([{ steps: [call('check_stock', {})] }]);
  assert.equal(requests.length, MAX_ROUNDS);
  assert.equal(requests.at(-1)!.body.generation_config.tool_choice, 'none');
  assert.ok(error);
});

for (const [what, reply] of [
  ['an error from Google', { httpError: 429 }],
  ['an empty answer', { steps: [] }],
  ['an answer cut off halfway', { status: 'incomplete', steps: [says('Belanja habis')] }],
] as [string, Reply][]) {
  test(`${what} is reported, so the app can answer in another way`, async () => {
    const started = Date.now();
    const { error, text } = await ask([reply]);
    assert.ok(error);
    assert.equal(text, '');
    assert.ok(Date.now() - started < 3_000, 'took too long to give up');
  });
}

test('stops when the owner leaves', async () => {
  const leaving = new AbortController();
  setTimeout(() => leaving.abort(), 50);
  const { error } = await ask([{ hang: true }], 'stok aman?', leaving.signal);
  assert.ok(error);
});
