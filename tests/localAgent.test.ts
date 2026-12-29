import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatEvent, ChatTurn } from '../src/ai/chat.js';
import { answerLocally } from '../src/ai/localAgent.js';
import { planPurchase } from '../src/ai/purchasePlan.js';
import { runTool } from '../src/ai/tools.js';
import { understand, type Request } from '../src/ai/understand.js';
import { collectNumbers, findUnverified } from '../src/ai/verify.js';
import { rupiah } from '../src/ai/wording.js';
import { draftOrder, PROVINCES, stall } from './helpers.js';

const read = (text: string, province: Parameters<typeof stall>[0] = 'jawa-barat', before: Request | null = null) =>
  understand(stall(province), text, before);

/** A conversation: every user line in order, understood one after the other. */
const talk = (...lines: string[]) =>
  lines.reduce<Request | null>((before, line) => understand(stall(), line, before), null)!;

function ask(business: ReturnType<typeof stall>, ...lines: string[]) {
  const turns: ChatTurn[] = lines.map((text) => ({ role: 'user', text }));
  const events: ChatEvent[] = [...answerLocally(business, turns)];
  return {
    events,
    text: events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join(''),
    cards: events.flatMap((e) => (e.type === 'proposal' ? [e.proposal] : [])),
    steps: events.flatMap((e) => (e.type === 'step' ? [e.label] : [])),
  };
}

/* ---- Understanding ---- */

const kinds: [Request['kind'], string[]][] = [
  ['brief', ['hari ini harus apa?', 'halo', 'kondisi warung gimana', 'ringkasan dong', 'apa yang harus saya lakukan pagi ini']],
  ['help', ['kamu bisa apa?', 'bantuan']],
  ['thanks', ['makasih ya', 'oke terima kasih']],
  ['stock', ['stok aman?', 'cukup buat berapa porsi?', 'ayam sisa berapa?', 'bahan apa yang habis duluan', 'cabai masih cukup?']],
  ['stock_update', ['ayam sisa 3 kg', 'stok cabai tinggal 1,2 kg', 'telur habis', 'sisa 3 kg ayam dan 1 kg cabe']],
  ['plan', [
    'besok belanja apa?', 'modal 500rb beli apa dulu?', 'bikin rencana belanja', 'buatkan PO', 'pesan ayam 10 kg',
    'beli cabe 5 kilo dari tani priangan', 'tolong pesankan 10 kg ayam sama 2 kg cabai', 'modal 300 ribu cukup buat berapa porsi',
  ]],
  ['suppliers', ['pemasok ayam paling murah siapa', 'beli cabai di mana yang murah', 'bandingkan supplier beras', 'harga ayam berapa']],
  ['prices', ['harga bahan apa yang naik?', 'cabai naik berapa hari ini']],
  ['what_if', [
    'kalau ayam naik 20% gimana', 'kalo cabai jadi 100rb', 'misal geprek dadak dijual 20rb', 'kalau pembeli turun 20%',
    'kalau sewa naik jadi 400rb', 'kalau besok 150 porsi',
  ]],
  ['price_advice', [
    'geprek sebaiknya dijual berapa', 'harga jual perlu naik?', 'saya mau margin 30% di geprek dadak',
    'kalau ayam naik 20% geprek dadak harus dijual berapa',
  ]],
  ['price_change', ['naikkan harga geprek dadak jadi 19rb', 'krispi jadi 17.000']],
  ['which_menu', ['geprek jadi 20rb']],
  ['profit', ['untung saya berapa sehari', 'BEP berapa', 'balik modal di berapa porsi', 'hpp geprek telur berapa']],
  ['orders', ['pesanan apa yang belum dikirim', 'lihat daftar pesanan', 'status PO']],
  ['confirm', ['ya setuju', 'oke kirim', 'lanjut']],
  ['unknown', ['siapa presiden amerika', 'asdfgh', 'cuaca besok gimana']],
];
for (const [kind, lines] of kinds) {
  test(`understands "${lines[0]}" and the like as ${kind}`, () => {
    for (const line of lines) assert.equal(read(line).kind, kind, line);
  });
}

test('reads budget, portions, ingredients and supplier limits of a shopping question', () => {
  assert.deepEqual(read('modal 500rb beli apa dulu?'), { kind: 'plan', options: { budget: 500_000 } });
  assert.deepEqual(read('belanja untuk 150 porsi, modal 1,5 juta'), { kind: 'plan', options: { budget: 1_500_000, portions: 150 } });
  assert.deepEqual(read('belanja cabai aja'), { kind: 'plan', options: { ingredientIds: ['cabai-rawit'] } });
  assert.deepEqual(read('rencana belanja dari satu pemasok saja'), { kind: 'plan', options: { maxSuppliers: 1 } });
  assert.deepEqual(read('belanja besok jangan dari unggas jaya'), { kind: 'plan', options: { excludeSupplierIds: ['jb-unggas-jaya'] } });
  assert.deepEqual(read('belanja semua dari langganan'), { kind: 'plan', options: { supplierId: 'jb-agen-lama' } });
});

test('reads exact amounts in either word order', () => {
  const items = [{ ingredientId: 'dada-ayam', qty: 10 }, { ingredientId: 'cabai-rawit', qty: 2 }];
  assert.deepEqual(read('pesan ayam 10 kg, cabai 2 kg'), { kind: 'plan', options: { items } });
  assert.deepEqual(read('pesan 10 kg ayam dan 2 kg cabai'), { kind: 'plan', options: { items } });
});

test('reads stock notes, with "habis" as zero', () => {
  assert.deepEqual(read('ayam sisa 3 kg, telur habis'), {
    kind: 'stock_update',
    changes: [{ ingredientId: 'dada-ayam', newStock: 3 }, { ingredientId: 'telur-ayam', newStock: 0 }],
  });
});

test('reads the direction and the size of a price change', () => {
  const chicken = (change: object) => ({ kind: 'what_if', whatIf: { ingredientPrices: [{ ingredientId: 'dada-ayam', ...change }] } });
  assert.deepEqual(read('kalau ayam naik 20%'), chicken({ changePct: 20 }));
  assert.deepEqual(read('kalau ayam turun 10 persen'), chicken({ changePct: -10 }));
  assert.deepEqual(read('kalau ayam jadi 55rb'), chicken({ newPrice: 55_000 }));
  assert.deepEqual(read('kalau ayam naik jadi 55rb'), chicken({ newPrice: 55_000 }));
  assert.deepEqual(read('kalau ayam naik 5rb'), chicken({ newPrice: 54_500 }));
});

test('one amount can belong to two ingredients, two amounts do not get mixed up', () => {
  const both = (a: number, b: number) => ({
    kind: 'what_if',
    whatIf: { ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: a }, { ingredientId: 'cabai-rawit', changePct: b }] },
  });
  assert.deepEqual(read('kalau ayam dan cabai naik 10%'), both(10, 10));
  assert.deepEqual(read('kalau ayam naik 10% dan cabai turun 20%'), both(10, -20));
});

test('fewer customers and a higher rent are read as such', () => {
  assert.deepEqual(read('kalau pembeli turun 20%'), { kind: 'what_if', whatIf: { volumeChangePct: -20 } });
  assert.deepEqual(read('kalau sewa jadi 400rb'), { kind: 'what_if', whatIf: { fixedCost: 400_000 } });
});

test('short follow-ups change the previous question', () => {
  assert.deepEqual(talk('modal 500rb beli apa', 'kalau 300rb?'), { kind: 'plan', options: { budget: 300_000 } });
  assert.deepEqual(talk('modal 500rb beli apa', 'satu pemasok aja'), { kind: 'plan', options: { budget: 500_000, maxSuppliers: 1 } });
  assert.deepEqual(talk('kalau ayam naik 20%', 'kalau 30%?'), {
    kind: 'what_if', whatIf: { ingredientPrices: [{ ingredientId: 'dada-ayam', changePct: 30 }] },
  });
  assert.deepEqual(talk('kalau ayam naik 20%', 'kalau cabai?'), {
    kind: 'what_if', whatIf: { ingredientPrices: [{ ingredientId: 'cabai-rawit', changePct: 20 }] },
  });
  assert.deepEqual(talk('pemasok ayam termurah', 'kalau cabai?'), { kind: 'suppliers', ingredientIds: ['cabai-rawit'] });
  assert.deepEqual(talk('ayam sisa berapa', 'telur?'), { kind: 'stock', ingredientIds: ['telur-ayam'] });
});

test('asks which dish is meant and understands the answer', () => {
  assert.deepEqual(talk('geprek jadi 20rb', 'yang dadak'), {
    kind: 'price_change', changes: [{ menuId: 'jb-geprek-dadak', newPrice: 20_000 }],
  });
  assert.deepEqual(talk('geprek jadi 20rb', 'dua-duanya'), {
    kind: 'price_change',
    changes: [{ menuId: 'jb-geprek-dadak', newPrice: 20_000 }, { menuId: 'jb-geprek-telur', newPrice: 20_000 }],
  });
});

/* ---- Answering ---- */

test('the daily brief says how far the stock goes and that it is below break-even', () => {
  const { text, cards, steps } = ask(stall(), 'hari ini harus apa?');
  assert.match(text, /32 dari 110 porsi/);
  assert.match(text, /Dada Ayam Fillet/);
  assert.match(text, /88 porsi/);
  assert.equal(cards[0]?.kind, 'orders');
  assert.ok(steps.length >= 2);
});

test('a budget answer names the portions reached and gives a card within the budget', () => {
  const { text, cards } = ask(stall(), 'modal 500rb beli apa dulu?');
  const [card] = cards;
  assert.ok(card.kind === 'orders' && card.total <= 500_000);
  assert.match(text, new RegExp(`${card.coveredAfter} dari 110 porsi`));
});

test('a budget that stops short of break-even tells the loss and the least that avoids it', () => {
  const { text, steps } = ask(stall(), 'modal 400rb beli apa dulu?');
  // 78 portions earn 78 x 3.882,86 - 340.000.
  assert.match(text, /78 porsi itu terjual semua, hari itu rugi Rp37\.137/);
  const { breakEven } = planPurchase(stall(), { budget: 400_000 });
  assert.match(text, new RegExp(`balik modal di 88 porsi, belanjanya minimal ${rupiah(breakEven!.total).replace('.', '\\.')}`));
  assert.equal(steps.length, 1);
});

test('a budget between break-even and all portions tells the profit, without a warning', () => {
  const { text } = ask(stall(), 'modal 600rb beli apa dulu?');
  assert.match(text, /terjual semua, hari itu untung Rp\d/);
  assert.doesNotMatch(text, /minimal/);
});

test('an answer to read in a busy kitchen stays short', () => {
  const orders = [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })];
  for (const line of ['modal 400rb beli apa dulu?', 'hari ini harus apa?', 'kalau ayam naik 20%', 'belanja untuk 110 porsi']) {
    const { text } = ask(stall('jawa-barat', { orders }), line);
    assert.ok(text.split(/\s+/).length <= 80, `${line}: ${text.split(/\s+/).length} words\n${text}`);
  }
});

test('a budget answer says that it replaces the draft that no longer fits', () => {
  const business = stall('jawa-barat', { orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })] });
  const { text, cards } = ask(business, 'modal 500rb beli apa dulu?');
  assert.match(text, /Rp718\.250/);
  assert.match(text, /diganti/);
  assert.ok(cards[0].kind === 'orders' && cards[0].replaces.length === 1);
});

test('an exact order mentions what is already in a waiting draft', () => {
  const business = stall('jawa-barat', { orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })] });
  const { text } = ask(business, 'pesan ayam 5 kg');
  assert.match(text, /draf yang menunggu sudah ada Dada Ayam Fillet 14,5 kg/);
  assert.doesNotMatch(text, /dikurangi/);
});

test('fewer customers: names the break-even point to stay above', () => {
  assert.match(ask(stall(), 'kalau pembeli turun 20%').text, /balik modal tetap di 88 porsi/i);
});

test('too little money: says how much is needed and shows no card', () => {
  const { text, cards } = ask(stall(), 'modal 5rb beli apa');
  assert.deepEqual(cards, []);
  assert.match(text, /minimal Rp\d/i);
});

test('a price rise that causes a loss is called a loss, with the limit and a way out', () => {
  const { text } = ask(stall(), 'kalau ayam naik 20% gimana');
  assert.match(text, /rugi Rp60\.890/);
  assert.match(text, /Rp55\.300/);
  assert.match(text, /Rp19\.500/);
});

test('an unnamed amount is reported instead of silently dropped', () => {
  const { text, cards } = ask(stall(), 'pesan ayam 10 kg sama cabai');
  assert.ok(cards[0].kind === 'orders' && cards[0].orders.length === 1);
  assert.match(text, /Cabai Rawit Merah.*belum/);
});

test('saying yes does not send anything: the owner has to use the button', () => {
  const { text, cards } = ask(stall(), 'modal 500rb beli apa', 'ya setuju');
  assert.deepEqual(cards, []);
  assert.match(text, /tombol/);
});

test('admits it when a question is outside its reach', () => {
  const { text, steps } = ask(stall(), 'siapa presiden amerika');
  assert.match(text, /belum paham/i);
  assert.deepEqual(steps, []);
});

test('without eggs it names the dish that stops, not the whole stall', () => {
  const noEggs = stall('jawa-barat', { ingredient: { 'telur-ayam': { currentStock: 0 } } });
  const { text } = ask(noEggs, 'hari ini harus apa?');
  assert.match(text, /32 dari 110 porsi/);
  assert.match(text, /Telur Ayam Negeri habis, jadi Ayam Geprek Telur Dadar Cikur belum bisa dijual/);
});

test('without the main ingredient it says that nothing can be sold, and why that costs money', () => {
  const noChicken = stall('jawa-barat', { ingredient: { 'dada-ayam': { currentStock: 0 } } });
  const { text } = ask(noChicken, 'hari ini harus apa?');
  assert.match(text, /Dada Ayam Fillet habis, jadi belum bisa jualan/);
  assert.match(text, /rugi Rp340\.000 karena biaya tetap jalan terus/);
  assert.doesNotMatch(text, /semuanya laku/);
});

test('a day that earns something without shopping is compared with a full day', () => {
  const nearlyFull = stall('jawa-barat', {
    ingredient: Object.fromEntries(stall().ingredients.map((i) => [i.id, { currentStock: i.id === 'dada-ayam' ? 14 : i.maxCapacity }])),
  });
  const { text } = ask(nearlyFull, 'hari ini harus apa?');
  // 14 kg of chicken is 100 portions, and those earn 100 x 3.882,86 - 340.000.
  assert.match(text, /besok untung Rp48\.286, padahal bisa untung Rp87\.115/);
});

test('stock that is only enough thanks to waiting drafts is not called enough', () => {
  const card = ask(stall(), 'belanja untuk 110 porsi').cards[0];
  assert.ok(card.kind === 'orders');
  const drafts = card.orders.map((o) =>
    draftOrder('jawa-barat', o.supplierId, Object.fromEntries(o.lines.map((l) => [l.ingredientId, l.qty])))
  );
  const { text, cards } = ask(stall('jawa-barat', { orders: drafts }), 'siapkan belanja untuk 110 porsi');
  assert.deepEqual(cards, []);
  assert.match(text, /Tidak perlu belanja lagi/);
  assert.match(text, /draf yang menunggu persetujuan/);
  assert.match(text, /Setujui drafnya di tab Pesanan/);
});

test('when only one ingredient was asked about, only that one is called enough', () => {
  const { text } = ask(stall(), 'telur perlu beli berapa untuk 40 porsi tanpa cadangan');
  assert.match(text, /Telur Ayam Negeri sudah cukup untuk 40 porsi\./);
});

test('eggs are counted in portions of the dish that uses them', () => {
  assert.match(ask(stall(), 'telur sisa berapa?').text, /Telur Ayam Negeri 3 kg, cukup 50 porsi Ayam Geprek Telur Dadar Cikur, perlu 30/);
});

test('a stock note above the storeroom size is questioned', () => {
  const { text, cards } = ask(stall(), 'ayam sisa 90 kg');
  assert.deepEqual(cards, []);
  assert.match(text, /25 kg/);
});

test('every answer ends properly and says the local engine gave it', () => {
  const { events } = ask(stall(), 'stok aman?');
  assert.deepEqual(events.at(-1), { type: 'done', engine: 'local', unverified: [] });
});

test('every amount in every answer comes from a tool or from the owner', () => {
  const orders = (id: (typeof PROVINCES)[number]) => {
    const [a, b] = stall(id).province.suppliers;
    return [draftOrder(id, a.id, { 'dada-ayam': 6 }), draftOrder(id, b.id, { 'cabai-rawit': 2 }, 'Terkirim ke Pemasok')];
  };
  for (const id of PROVINCES) {
    for (const business of [stall(id), stall(id, { orders: orders(id) })]) {
      const everything = ['get_business_overview', 'check_stock', 'list_orders', 'recommend_menu_price'].map(
        (tool) => runTool(business, tool, {}).result
      );
      for (const line of kinds.flatMap(([, lines]) => lines)) {
        // Help quotes example questions, amounts included. Those are not claims.
        if (['help', 'unknown'].includes(understand(business, line, null).kind)) continue;
        const seen: unknown[] = [...everything, line];
        const events = [...answerLocally(business, [{ role: 'user', text: line }], (result) => seen.push(result))];
        const text = events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('');
        assert.ok(text.trim().length > 10, `${id}: ${line}`);
        assert.deepEqual(findUnverified(text, collectNumbers(seen)), [], `${id}: ${line}\n${text}`);
        assert.doesNotMatch(text, /undefined|NaN|null|\[object/, `${id}: ${line}\n${text}`);
      }
    }
  }
});
