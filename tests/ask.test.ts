import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ask, type AskEvent } from '../src/ai/ask.js';
import { loadBusiness, sanitizeState, type AiState, type Business } from '../src/ai/business.js';
import type { ChatTurn } from '../src/ai/chat.js';
import { planBasis } from '../src/ai/proposals.js';
import { runTool } from '../src/ai/tools.js';
import { draftOrder, stall } from './helpers.js';

const { ingredients } = stall();
const state = (changes: Partial<AiState> = {}): AiState => ({
  provinceId: 'jawa-barat',
  ingredients,
  orders: [],
  menuPrices: {},
  ...changes,
});
const question: ChatTurn[] = [{ role: 'user', text: 'stok aman?' }];

/** A server that sends these pieces and then closes, or stays silent. */
function server(pieces: (string | Uint8Array)[], init: ResponseInit = {}) {
  const requests: any[] = [];
  const fetcher = async (_url: unknown, options?: RequestInit) => {
    requests.push(JSON.parse(String(options?.body)));
    const body = new ReadableStream({
      start(controller) {
        for (const p of pieces) controller.enqueue(typeof p === 'string' ? new TextEncoder().encode(p) : p);
        controller.close();
      },
    });
    return new Response(body, init);
  };
  return { fetcher: fetcher as typeof fetch, requests };
}
async function collect(fetcher: typeof fetch, turns = question, s = state(), signal = new AbortController().signal) {
  const events: AskEvent[] = [];
  for await (const event of ask(s, turns, signal, { fetcher, patienceMs: 60, answerMs: 60 })) events.push(event);
  return events;
}
const line = (event: object) => `${JSON.stringify(event)}\n`;
const text = { type: 'text', text: 'Cukup 32 porsi — cabai habis duluan.' };
const done = { type: 'done', engine: 'gemini', unverified: [] };

test('passes on what the server sends, however it is cut up', async () => {
  const bytes = new TextEncoder().encode(line(text) + line(done));
  const { fetcher } = server(Array.from(bytes, (b) => Uint8Array.of(b)));
  assert.deepEqual(await collect(fetcher), [text, done]);
});

test('the last line counts even without a line break', async () => {
  const { fetcher } = server([line(text) + JSON.stringify(done)]);
  assert.deepEqual(await collect(fetcher), [text, done]);
});

for (const [what, fetcher] of [
  ['there is no connection', (async () => { throw new TypeError('offline'); }) as typeof fetch],
  ['no key is set', server(['{"reason":"no_key"}'], { status: 503 }).fetcher],
  ['the page has no server', server(['<!doctype html><title>x</title>']).fetcher],
  ['the answer fails', server([line({ type: 'failed' })]).fetcher],
  ['the server stays silent', ((_u: unknown, o?: RequestInit) =>
    new Promise((_ok, no) => o!.signal!.addEventListener('abort', () => no(new Error('aborted'))))) as typeof fetch],
] as [string, typeof fetch][]) {
  test(`the app answers by itself when ${what}`, async () => {
    const events = await collect(fetcher);
    assert.deepEqual(events.at(-1), { type: 'done', engine: 'local', unverified: [] });
    assert.ok(!events.some((e) => e.type === 'restart'));
    assert.match(JSON.stringify(events), /32 dari 110 porsi/);
  });
}

test('an answer that breaks off halfway starts again', async () => {
  const { fetcher } = server([line({ type: 'step', id: 'a', label: 'x', status: 'done' }), line(text)]);
  const events = await collect(fetcher);
  assert.deepEqual(events.slice(0, 3).map((e) => e.type), ['step', 'text', 'restart']);
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'local', unverified: [] });
});

test('an answer that hangs because the connection was lost is given by the app', async () => {
  const fetcher = (async (_u: unknown, o?: RequestInit) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(line({ type: 'step', id: 'a', label: 'x', status: 'done' })));
          o!.signal!.addEventListener('abort', () => controller.error(new Error('aborted')));
        },
      })
    )) as typeof fetch;
  const events = await collect(fetcher);
  assert.deepEqual(events.slice(0, 2).map((e) => e.type), ['step', 'restart']);
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'local', unverified: [] });
});

test('nothing more comes after the owner presses stop', async () => {
  const stop = new AbortController();
  const fetcher = ((_u: unknown, o?: RequestInit) =>
    new Promise((_ok, no) => {
      o!.signal!.addEventListener('abort', () => no(new Error('aborted')));
      stop.abort();
    })) as typeof fetch;
  assert.deepEqual(await collect(fetcher, question, state(), stop.signal), []);
});

test('sends little, yet the server sees the same stall', async () => {
  const waiting = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 });
  const sent = Array.from({ length: 200 }, (_, i) => ({
    ...draftOrder('jawa-barat', 'jb-tani-priangan', { 'cabai-rawit': 1 }, 'Terkirim ke Pemasok'),
    id: `po-${i}`,
    whatsappPreview: 'x'.repeat(2_000),
  }));
  const elsewhere = draftOrder('di-yogyakarta', 'diy-sleman-unggas', { 'dada-ayam': 3 });
  const s = state({ orders: [...sent, elsewhere, waiting], menuPrices: { 'jb-geprek-dadak': 19_000 } });
  const long = Array.from({ length: 41 }, (_, i) => ({
    role: i % 2 ? ('assistant' as const) : ('user' as const),
    text: `${i} ${'x'.repeat(5_000)}`,
  }));
  const { fetcher, requests } = server([line(text), line(done)]);
  await collect(fetcher, long, s);
  assert.ok(JSON.stringify(requests[0]).length < 60_000);
  assert.match(requests[0].turns.at(-1).text, /^40 /);

  const seenByServer = loadBusiness(sanitizeState(requests[0].state)!);
  const overview = (business: Business) => runTool(business, 'get_business_overview', {}).result;
  assert.deepEqual(overview(seenByServer), overview(loadBusiness(s)));
  assert.equal(planBasis(seenByServer), planBasis(loadBusiness(s)));
});
