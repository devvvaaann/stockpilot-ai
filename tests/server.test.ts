import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { PROVINCE_CONFIGS } from '../src/data/provinces.js';
import { createApp, type AppOptions } from '../server/app.js';
import { hourlyLimit } from '../server/suggestions.js';
import { call, fakeGemini, type Reply } from './fakeGemini.js';
import { draftOrder } from './helpers.js';

const cleanup: (() => void)[] = [];
after(() => cleanup.forEach((close) => close()));

async function start(options: AppOptions = {}) {
  const server = await new Promise<Server>((ready) => {
    const s = createApp({ gemini: () => null, ...options }).listen(0, '127.0.0.1', () => ready(s));
  });
  cleanup.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return (path: string, body?: unknown, signal?: AbortSignal) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      signal,
      ...(body === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
}
async function withGemini(replies: Reply[], options: AppOptions = {}) {
  const google = await fakeGemini(replies);
  cleanup.push(google.close);
  return { request: await start({ gemini: () => google.ai, ...options }), google };
}

const state = () => ({
  provinceId: 'jawa-barat',
  ingredients: structuredClone(PROVINCE_CONFIGS['jawa-barat'].ingredients),
  orders: [],
  menuPrices: {},
});
const PATH = '/api/ai/suggestions';
const show = (...suggestions: object[]): Reply => ({ steps: [call('show_suggestions', { suggestions })] });

/* ---- The assistant ---- */

test('gives back what Gemini suggests, with the calculation to draw', async () => {
  const { request } = await withGemini([
    { steps: [call('plan_purchase', { budget: 500_000 })] },
    show({ title: 'Belanja Rp497.500 dulu', reason: 'Cukup untuk 89 porsi.', calculation: 1 }),
  ]);
  const res = await request(PATH, { state: state() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    suggestions: [
      { title: 'Belanja Rp497.500 dulu', reason: 'Cukup untuk 89 porsi.', tool: 'plan_purchase', args: { budget: 500_000 } },
    ],
  });
});

test('works with the owner\'s own numbers, not the starting ones', async () => {
  const { request, google } = await withGemini([show()]);
  const body = { state: state() };
  body.state.ingredients[0].currentStock = 1.4;
  await request(PATH, body);
  assert.match(JSON.stringify(google.requests[0].body.input[0]), /\\"portionsCovered\\":10,/);
});

test('without a key it says so', async () => {
  const request = await start();
  const res = await request(PATH, { state: state() });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { reason: 'no_key' });
  assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok', geminiConfigured: false });
});

test('a failure at Google is passed on instead of hanging', async () => {
  const { request } = await withGemini([{ httpError: 429 }]);
  const res = await request(PATH, { state: state() });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { reason: 'failed' });
});

test('refuses nonsense before spending anything on Gemini', async () => {
  const { request, google } = await withGemini([show()]);
  for (const body of [{}, { state: 'halo' }, { state: null }, { state: { provinceId: 'atlantis' } }]) {
    assert.equal((await request(PATH, body)).status, 400, JSON.stringify(body));
  }
  assert.equal(google.requests.length, 0);
});

test('one visitor cannot use up the key', async () => {
  const { request, google } = await withGemini([show()], { requestsPerHour: 2 });
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await request(PATH, { state: state() })).status);
  assert.deepEqual(statuses, [200, 200, 429]);
  assert.equal(google.requests.length, 2);
});

test('the older analysis button counts too, and goes on without Gemini', async () => {
  const { request, google } = await withGemini([{}], { requestsPerHour: 1 });
  const engines = [];
  for (let i = 0; i < 2; i++) {
    const run = await (await request('/api/agent/run', { provinceId: 'jawa-barat' })).json();
    engines.push(run.alert.engineSource);
  }
  assert.deepEqual(engines, ['Gemini AI Agent', 'Smart Local Engine']);
  assert.equal(google.requests.length, 1);
  assert.equal((await request(PATH, { state: state() })).status, 429);
});

test('the hourly limit opens again after an hour, per visitor', () => {
  let now = 0;
  const allow = hourlyLimit(1, () => now);
  assert.deepEqual([allow('a'), allow('a'), allow('b')], [true, false, true]);
  now = 3_600_001;
  assert.equal(allow('a'), true);
});

test('stops asking Gemini when the owner leaves', async () => {
  const { request, google } = await withGemini([{ hang: true }]);
  const leaving = new AbortController();
  setTimeout(() => leaving.abort(), 80);
  await assert.rejects(request(PATH, { state: state() }, leaving.signal).then((r) => r.text()));
  await new Promise((later) => setTimeout(later, 700));
  assert.equal(google.requests.length, 1, 'no retry after the owner left');
});

/* ---- What the app already used ---- */

test('the existing routes still work', async () => {
  const request = await start();
  const place = await (await request('/api/location/detect', { lat: -7.8, lng: 110.36 })).json();
  assert.equal(place.provinceId, 'di-yogyakarta');
  assert.equal((await request('/api/location/detect', { lat: 'x' })).status, 400);

  const run = await (await request('/api/agent/run', { provinceId: 'jawa-barat', scenario: 'chili_spike_30' })).json();
  assert.equal(run.alert.engineSource, 'Smart Local Engine');
  assert.equal(run.poDraft.items[0].ingredientId, 'cabai-rawit');

  const po = draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 2 });
  const sent = await (await request('/api/po/dispatch', { po })).json();
  assert.equal(sent.status, 'Terkirim ke Pemasok');
  assert.match(sent.whatsappPreview, /PO-UJI-1001/);
});
