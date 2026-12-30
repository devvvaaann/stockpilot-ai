import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askGemini, basisOf, rememberAnswers, type GeminiAnswer } from '../src/ai/askGemini.js';
import { loadBusiness, sanitizeState, type AiState, type Business } from '../src/ai/business.js';
import { businessOverview, runTool } from '../src/ai/tools.js';
import { draftOrder, stall } from './helpers.js';

const { ingredients } = stall();
const state = (changes: Partial<AiState> = {}): AiState => ({
  provinceId: 'jawa-barat',
  ingredients,
  orders: [],
  menuPrices: {},
  ...changes,
});
const suggestion = (changes: object = {}) => ({
  title: 'Ambil ayam di Mitra Unggas Jaya',
  reason: 'Itu yang termurah, sudah dengan ongkir.',
  tool: 'compare_suppliers',
  args: { ingredientId: 'dada-ayam' },
  ...changes,
});

function server(body: string | object, status = 200) {
  const requests: any[] = [];
  const fetcher = (async (_url: unknown, options?: RequestInit) => {
    requests.push(JSON.parse(String(options?.body)));
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fetcher, requests };
}
const ask = (fetcher: typeof fetch, s = state()) => askGemini(s, { fetcher, patienceMs: 60 });

test('runs the calculation behind each suggestion again, for the graph and the button', async () => {
  const answer = await ask(
    server({ suggestions: [suggestion(), suggestion({ tool: 'plan_purchase', args: { budget: 500_000 } })] }).fetcher
  );
  assert.equal(answer.status, 'done');
  const [first, second] = answer.suggestions;
  assert.equal(first.title, 'Ambil ayam di Mitra Unggas Jaya');
  assert.ok(first.calculation.tool === 'compare_suppliers');
  assert.equal(first.calculation.result.offers[0].name, 'Mitra Unggas Jaya');
  assert.equal(first.calculation.proposal, undefined);
  assert.ok(second.calculation.proposal?.kind === 'orders');
  assert.equal(second.calculation.proposal.total, 497_500);
});

test('leaves out what the app cannot calculate or show', async () => {
  const answer = await ask(
    server({
      suggestions: [
        suggestion({ tool: 'send_order' }),
        suggestion({ args: { ingredientId: 'keju' } }),
        suggestion({ title: 12 }),
        null,
        suggestion({ title: 'Yang ini benar' }),
      ],
    }).fetcher
  );
  assert.deepEqual(answer.suggestions.map((s) => s.title), ['Yang ini benar']);
});

for (const [what, fetcher, status] of [
  ['no key is set', server({ reason: 'no_key' }, 503).fetcher, 'off'],
  ['the page has no server behind it', server('<!doctype html><title>x</title>').fetcher, 'off'],
  ['the address does not exist', server('Not found', 404).fetcher, 'off'],
  ['the hourly limit is used up', server({ reason: 'too_many_requests' }, 429).fetcher, 'limit'],
  ['Gemini fails', server({ reason: 'failed' }, 502).fetcher, 'failed'],
  ['there is no connection', (async () => { throw new TypeError('offline'); }) as typeof fetch, 'failed'],
  ['the server stays silent', ((_u: unknown, o?: RequestInit) =>
    new Promise((_ok, no) => o!.signal!.addEventListener('abort', () => no(new Error('aborted'))))) as typeof fetch, 'failed'],
] as [string, typeof fetch, string][]) {
  test(`says "${status}" when ${what}`, async () => {
    assert.deepEqual(await ask(fetcher), { status, suggestions: [] });
  });
}

test('sends little, yet the server sees the same stall', async () => {
  const waiting = { ...draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }), id: 'po-menunggu' };
  const sent = Array.from({ length: 200 }, (_, i) => ({
    ...draftOrder('jawa-barat', 'jb-tani-priangan', { 'cabai-rawit': 1 }, 'Terkirim ke Pemasok'),
    id: `po-${i}`,
    whatsappPreview: 'x'.repeat(2_000),
  }));
  const elsewhere = draftOrder('di-yogyakarta', 'diy-sleman-unggas', { 'dada-ayam': 3 });
  const s = state({
    orders: [...sent, elsewhere, waiting],
    menuPrices: { 'jb-geprek-dadak': 19_000 },
    ingredients: ingredients.map((ing) => ({ ...ing, tomorrowPredictedPortions: 140 })),
  });
  const { fetcher, requests } = server({ suggestions: [] });
  await ask(fetcher, s);
  assert.ok(JSON.stringify(requests[0]).length < 40_000);

  const seenByServer = loadBusiness(sanitizeState(requests[0].state)!);
  assert.deepEqual(businessOverview(seenByServer), businessOverview(loadBusiness(s)));
  assert.equal(businessOverview(seenByServer).stock.portionsNeeded, 140);
  const planned = (business: Business) => runTool(business, 'plan_purchase', { budget: 900_000 }).result;
  assert.deepEqual(planned(seenByServer), planned(loadBusiness(s)), 'supplier prices and drafts included');
});

test('Gemini is only asked again when a number has changed', () => {
  const basis = basisOf(state());
  assert.equal(basisOf(state({ orders: [draftOrder('di-yogyakarta', 'diy-sleman-unggas', { 'dada-ayam': 3 })] })), basis);
  assert.notEqual(basisOf(state({ menuPrices: { 'jb-geprek-dadak': 19_000 } })), basis);
  assert.notEqual(basisOf(state({ ingredients: ingredients.map((i) => ({ ...i, tomorrowPredictedPortions: 140 })) })), basis);
  assert.notEqual(basisOf(state({ orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 3 })] })), basis);
});

function counted(statuses: GeminiAnswer['status'][]) {
  let asked = 0;
  const ask = rememberAnswers(async () => {
    asked++;
    return { status: statuses[Math.min(asked, statuses.length) - 1], suggestions: [] };
  });
  return { ask, count: () => asked };
}
const cheaper = state({ menuPrices: { 'jb-geprek-dadak': 17_000 } });

test('Gemini is asked once for the same numbers, also when two screens ask at the same time', async () => {
  const { ask, count } = counted(['done']);
  await Promise.all([ask(state()), ask(state())]);
  await ask(state());
  assert.equal(count(), 1);
  await ask(cheaper);
  await ask(state());
  assert.equal(count(), 2);
});

test('after a failure Gemini may be asked again', async () => {
  const { ask, count } = counted(['failed', 'limit', 'done']);
  assert.equal((await ask(state())).status, 'failed');
  assert.equal((await ask(state())).status, 'limit');
  assert.equal((await ask(state())).status, 'done');
  assert.equal((await ask(state())).status, 'done');
  assert.equal(count(), 3);
});

test('without a key Gemini is not asked again, whatever changes', async () => {
  const { ask, count } = counted(['off']);
  assert.equal((await ask(state())).status, 'off');
  assert.equal((await ask(cheaper)).status, 'off');
  assert.equal(count(), 1);
});
