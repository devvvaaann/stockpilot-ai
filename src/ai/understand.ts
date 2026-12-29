import type { Business } from './business.js';
import { readNames, type Names } from './names.js';
import { readAmounts, type Amount, type AmountKind } from './numbers.js';
import type { PriceChange, WhatIf } from './profit.js';
import type { PlanOptions } from './purchasePlan.js';

/** What the owner wants, as far as the built-in rules can tell. */
export type Request =
  | { kind: 'brief' | 'help' | 'thanks' | 'confirm' | 'orders' | 'unknown' }
  | { kind: 'prices'; ingredientIds?: string[] }
  | { kind: 'stock'; ingredientIds?: string[]; portions?: number }
  | { kind: 'stock_update'; changes: { ingredientId: string; newStock: number }[] }
  | { kind: 'plan'; options: PlanOptions; withoutQty?: string[] }
  | { kind: 'suppliers'; ingredientIds: string[]; qty?: number }
  | { kind: 'what_if'; whatIf: WhatIf }
  | {
      kind: 'price_advice';
      menuIds?: string[];
      targetMarginPct?: number;
      ingredientPrices?: WhatIf['ingredientPrices'];
    }
  | { kind: 'price_change'; changes: { menuId: string; newPrice: number }[] }
  | { kind: 'which_menu'; menuIds: string[]; newPrice: number }
  | { kind: 'profit'; menuIds?: string[] };

const SHORTHAND: Record<string, string> = {
  kalo: 'kalau', klo: 'kalau', klu: 'kalau', gmn: 'gimana', gmana: 'gimana', brp: 'berapa',
  yg: 'yang', utk: 'untuk', bsk: 'besok', hrg: 'harga', stock: 'stok', stoknya: 'stok',
  supplier: 'pemasok', suplier: 'pemasok', distributor: 'pemasok', agen: 'pemasok',
  aja: 'saja', doang: 'saja', pesen: 'pesan', pesenin: 'pesankan', pesanin: 'pesankan',
  beliin: 'belikan', bikinin: 'bikinkan', buatin: 'buatkan', makasih: 'terima kasih',
  mksh: 'terima kasih', trims: 'terima kasih', nuhun: 'terima kasih', suwun: 'terima kasih',
  thanks: 'terima kasih',
};

const HYPOTHETICAL = /\b(kalau|jika|bila|misal\w*|seandainya|andai\w*|umpama\w*)\b/;
const QUESTION = /\?|\b(berapa|kapan|apa|apakah|mana|gimana|bagaimana|kenapa|mengapa|cukup|aman)\b/;
const SHOPPING =
  /\b(belanja\w*|beli\w*|pesan|pesankan|order\w*|po|modal|budget|bujet|anggaran|dana|duit|uang|restok|kulak\w*|butuh|kebutuhan)\b/;
const STOCK = /\b(stok|sisa|tinggal|habis|kosong|cukup|aman|persediaan|gudang)\b/;
const PROFIT = /\b(untung\w*|keuntungan|laba|rugi|bep|balik modal|impas|margin|hpp|omzet|cuan)\b/;
const MONEY = /\b(modal|budget|bujet|anggaran|dana|duit|uang)\b/;
const CHANGE = /\b(naik\w*|turun\w*|jadi|menjadi|dijual|jual|sepi|ramai|rame)\b/;
const DOWN = /\b(turun\w*|sepi|berkurang|diskon|potong\w*)\b/;
const ASKS_SELLING_PRICE = /\b(harga jual|harga menu|(di)?jual(nya)? berapa)\b/;

interface Said {
  text: string;
  names: Names;
  amounts: Amount[];
  words: number;
}

function listen(business: Business, line: string): Said {
  const text = line.toLowerCase().replace(/[a-z]+/g, (word) => SHORTHAND[word] ?? word);
  return {
    text,
    names: readNames(business, text),
    amounts: readAmounts(text),
    words: text.split(/\s+/).filter(Boolean).length,
  };
}

/** Drops empty fields, so a request only holds what was actually said. */
function filled<T extends object>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))
  ) as T;
}

const only = (said: Said, ...kinds: AmountKind[]) => said.amounts.filter((a) => kinds.includes(a.kind));
const valueOf = (said: Said, kind: AmountKind) => only(said, kind)[0]?.value;
const ids = (mentions: { id: string }[]) => mentions.map((m) => m.id);
const menuIdsOf = (said: Said) => [...new Set(said.names.menus.flatMap((m) => m.ids))];

/**
 * Connects amounts to the things they are about, in either word order:
 * "ayam 10 kg", "10 kg ayam", and for prices also "ayam dan cabai naik 10%".
 */
function connect<T extends { index: number }>(
  subjects: T[],
  amounts: Amount[],
  shared = false
): { subject: T; amount: Amount; before: number }[] {
  const free = [...subjects].sort((a, b) => a.index - b.index);
  const pairs: { subject: T; amount: Amount; before: number }[] = [];
  let from = 0;
  for (const amount of amounts) {
    const earlier = free.filter((s) => s.index >= from && s.index < amount.index);
    const later = free.filter((s) => s.index > amount.index).slice(0, 1);
    const matched = earlier.length ? (shared ? earlier : earlier.slice(-1)) : later;
    for (const subject of matched) {
      pairs.push({ subject, amount, before: from });
      free.splice(free.indexOf(subject), 1);
    }
    from = amount.index + amount.text.length;
  }
  return pairs;
}

/** "naik 20%", "turun 5rb" or "jadi 55rb", read from the words in front of the amount. */
function readChange(said: Said, amount: Amount, from: number, current: number): PriceChange {
  const lead = said.text.slice(from, amount.index);
  const sign = DOWN.test(lead) ? -1 : 1;
  if (amount.kind === 'percent') return { changePct: sign * amount.value };
  const isStep = /\b(naik\w*|turun\w*)\b/.test(lead) && !/\b(jadi|menjadi|ke|sampai)\b/.test(lead);
  return { newPrice: isStep ? current + sign * amount.value : amount.value };
}

type Subject =
  | { index: number; type: 'ingredient'; id: string }
  | { index: number; type: 'menu'; ids: string[] }
  | { index: number; type: 'volume' }
  | { index: number; type: 'fixedCost' };

function readWhatIf(business: Business, said: Said): WhatIf {
  const { province, ingredients } = business;
  const volume = said.text.search(/\b(pembeli|pelanggan|porsi|penjualan|jualan|ramai|rame|sepi)\b/);
  const fixedCost = said.text.search(/\b(sewa|biaya tetap|gaji|listrik|karyawan)\b/);
  const subjects: Subject[] = [
    ...said.names.ingredients.map((m) => ({ ...m, type: 'ingredient' as const })),
    ...said.names.menus.map((m) => ({ ...m, type: 'menu' as const })),
  ];
  if (volume >= 0) subjects.push({ index: volume, type: 'volume' });
  if (fixedCost >= 0) subjects.push({ index: fixedCost, type: 'fixedCost' });

  const whatIf: Required<Pick<WhatIf, 'ingredientPrices' | 'menuPrices'>> & WhatIf = {
    ingredientPrices: [],
    menuPrices: [],
    portions: valueOf(said, 'portions'),
  };
  for (const { subject, amount, before } of connect(subjects, only(said, 'percent', 'rupiah'), true)) {
    if (subject.type === 'ingredient') {
      const { marketPrice } = ingredients.find((i) => i.id === subject.id)!;
      whatIf.ingredientPrices.push({ ingredientId: subject.id, ...readChange(said, amount, before, marketPrice) });
    } else if (subject.type === 'menu') {
      for (const menuId of subject.ids) {
        const { sellingPrice } = province.menus.find((m) => m.id === menuId)!;
        whatIf.menuPrices.push({ menuId, ...readChange(said, amount, before, sellingPrice) });
      }
    } else if (subject.type === 'volume') {
      whatIf.volumeChangePct = readChange(said, amount, before, 0).changePct;
    } else {
      const { newPrice, changePct } = readChange(said, amount, before, province.dailyFixedCost);
      whatIf.fixedCost = newPrice ?? Math.round(province.dailyFixedCost * (1 + changePct! / 100));
    }
  }
  return filled(whatIf);
}

function readPlanOptions(said: Said): { options: PlanOptions; withoutQty: string[] } {
  const { ingredients, suppliers } = said.names;
  const pairs = connect(ingredients, only(said, 'qty'));
  const avoided = suppliers.filter((s) =>
    /\b(jangan|selain|kecuali|tanpa|bukan)\b[^,.]*$/.test(said.text.slice(0, s.index))
  );
  const chosen = suppliers.filter((s) => !avoided.includes(s));
  return {
    options: filled<PlanOptions>({
      budget: valueOf(said, 'rupiah'),
      portions: valueOf(said, 'portions'),
      ingredientIds: pairs.length ? [] : ids(ingredients),
      items: ingredients.flatMap((ing) => {
        const pair = pairs.find((p) => p.subject === ing);
        return pair ? [{ ingredientId: ing.id, qty: pair.amount.value }] : [];
      }),
      supplierId: chosen.length === 1 ? chosen[0].id : undefined,
      excludeSupplierIds: ids(avoided),
      maxSuppliers: /\b(satu|1) (pemasok|tempat|toko)\b/.test(said.text) ? 1 : undefined,
      includeSafetyStock: /\btanpa (stok )?cadangan\b/.test(said.text) ? false : undefined,
    }),
    withoutQty: pairs.length
      ? ids(ingredients.filter((ing) => !pairs.some((p) => p.subject === ing)))
      : [],
  };
}

function readStockNote(business: Business, said: Said): { ingredientId: string; newStock: number }[] {
  const pairs = connect(said.names.ingredients, only(said, 'qty', 'number'));
  const arrived = /\b(datang|masuk|tambah\w*|nambah|baru beli|sudah beli)\b/.test(said.text);
  const used = /\b(kepakai|terpakai|dipakai|keluar|dibuang|busuk)\b/.test(said.text);
  return said.names.ingredients.flatMap(({ id, index }) => {
    const { currentStock } = business.ingredients.find((i) => i.id === id)!;
    const value = pairs.find((p) => p.subject.id === id)?.amount.value;
    if (value !== undefined) {
      const newStock = arrived ? currentStock + value : used ? Math.max(0, currentStock - value) : value;
      return [{ ingredientId: id, newStock: Number(newStock.toFixed(1)) }];
    }
    const isEmpty = /^[^,.]*\b(habis|kosong)\b/.test(said.text.slice(index));
    return isEmpty ? [{ ingredientId: id, newStock: 0 }] : [];
  });
}

/** A request that makes sense on its own, without the lines before it. */
function standalone(business: Business, said: Said): Request | null {
  const { text, names, amounts, words } = said;
  const has = (pattern: RegExp) => pattern.test(text);
  const hypothetical = has(HYPOTHETICAL);
  const question = has(QUESTION);
  const named = names.ingredients.length + names.menus.length > 0;
  const small = words <= 6 && !named && !amounts.length;
  const price = valueOf(said, 'rupiah');
  const menuIds = menuIdsOf(said);

  if (has(/\b(bisa (apa|bantu)|bantuan|help|cara pakai|fitur)\b/)) return { kind: 'help' };
  if (small && has(/terima kasih/)) return { kind: 'thanks' };
  if (small && has(/^(ya|iya|oke|ok|sip|setuju|lanjut\w*|boleh|kirim|siap|gas)\b/)) return { kind: 'confirm' };

  if (
    has(/\b(pesanan|po|order|draf)\b/) &&
    has(/\b(status|belum|menunggu|terkirim|dikirim|daftar|lihat|cek)\b/) &&
    !has(/\b(buat\w*|bikin\w*|siapkan|pesankan)\b/)
  ) {
    return { kind: 'orders' };
  }

  if (names.ingredients.length && !question && !hypothetical) {
    const isNote = has(/\b(stok|sisa|tinggal|habis|kosong|datang|masuk|baru beli|sudah beli|kepakai|terpakai|dipakai|dibuang|busuk)\b/);
    const changes = isNote ? readStockNote(business, said) : [];
    if (changes.length) return { kind: 'stock_update', changes };
  }

  if (has(/\b(naik\w*|turun\w*|berubah)\b/) && question && !amounts.length && !hypothetical && !names.menus.length && !has(ASKS_SELLING_PRICE)) {
    return filled<Request>({ kind: 'prices', ingredientIds: ids(names.ingredients) });
  }

  const whatIf = has(CHANGE) ? readWhatIf(business, said) : {};
  const marginWanted = has(/\b(margin|untung\w*|laba)\b/) && !Object.keys(whatIf).length;
  if (
    has(ASKS_SELLING_PRICE) && price === undefined ||
    (names.menus.length && has(/\bharga\b/) && has(/\bberapa\b/) && price === undefined) ||
    (marginWanted && valueOf(said, 'percent') !== undefined)
  ) {
    return filled<Request>({
      kind: 'price_advice',
      menuIds,
      targetMarginPct: marginWanted ? valueOf(said, 'percent') : undefined,
      ingredientPrices: whatIf.ingredientPrices,
    });
  }

  if (menuIds.length && price !== undefined && !hypothetical && !question) {
    return names.menus.length === 1 && menuIds.length > 1
      ? { kind: 'which_menu', menuIds, newPrice: price }
      : { kind: 'price_change', changes: whatIf.menuPrices?.map(({ menuId, newPrice }) => ({ menuId, newPrice: newPrice! })) ?? [] };
  }
  if (Object.keys(whatIf).length && !has(MONEY)) return { kind: 'what_if', whatIf };

  if (names.ingredients.length && has(/\b(pemasok|di ?mana|termurah|paling murah|bandingkan|harga)\b/) && !hypothetical) {
    return filled<Request>({ kind: 'suppliers', ingredientIds: ids(names.ingredients), qty: valueOf(said, 'qty') });
  }
  if (has(PROFIT) && !(has(MONEY) && price !== undefined)) {
    return filled<Request>({ kind: 'profit', menuIds });
  }
  if (has(SHOPPING)) {
    const { options, withoutQty } = readPlanOptions(said);
    return filled<Request>({ kind: 'plan', options, withoutQty });
  }
  if (has(STOCK)) {
    return filled<Request>({ kind: 'stock', ingredientIds: ids(names.ingredients), portions: valueOf(said, 'portions') });
  }
  const portions = valueOf(said, 'portions');
  if (portions && (hypothetical || has(/\b(besok|acara|katering|hajatan)\b/))) {
    return { kind: 'what_if', whatIf: { portions } };
  }
  if (has(/\b(ringkas\w*|rangkum\w*|laporan|kondisi|keadaan|prioritas|harus apa|(lakukan|kerjakan)|halo|hai|selamat pagi)\b/)) {
    return { kind: 'brief' };
  }
  return null;
}

/** A short line like "kalau 300rb?" or "yang dadak" that changes the previous request. */
function followUp(business: Business, said: Said, before: Request): Request | null {
  const { text, names } = said;
  const ingredientIds = ids(names.ingredients);
  const menuIds = menuIdsOf(said);
  const percent = valueOf(said, 'percent');
  const price = valueOf(said, 'rupiah');

  switch (before.kind) {
    case 'plan': {
      const { options, withoutQty } = readPlanOptions(said);
      if (!Object.keys(options).length) return null;
      const kept = { ...before.options };
      if (options.ingredientIds) delete kept.items;
      if (options.items) delete kept.ingredientIds;
      return filled<Request>({ kind: 'plan', options: { ...kept, ...options }, withoutQty });
    }
    case 'stock': {
      const portions = valueOf(said, 'portions') ?? before.portions;
      if (!ingredientIds.length && portions === before.portions) return null;
      return filled<Request>({ kind: 'stock', ingredientIds, portions });
    }
    case 'suppliers': {
      const qty = valueOf(said, 'qty');
      if (!ingredientIds.length && qty === undefined) return null;
      return filled<Request>({
        kind: 'suppliers',
        ingredientIds: ingredientIds.length ? ingredientIds : before.ingredientIds,
        qty: qty ?? before.qty,
      });
    }
    case 'prices':
      return ingredientIds.length ? { kind: 'prices', ingredientIds } : null;
    case 'profit':
      return menuIds.length ? { kind: 'profit', menuIds } : null;
    case 'price_advice':
      if (!menuIds.length && percent === undefined) return null;
      return filled<Request>({
        ...before,
        menuIds: menuIds.length ? menuIds : before.menuIds,
        targetMarginPct: percent ?? before.targetMarginPct,
      });
    case 'what_if': {
      const [old] = before.whatIf.ingredientPrices ?? [];
      const [oldMenu] = before.whatIf.menuPrices ?? [];
      if (!old && !oldMenu) return null;
      const { ingredientId, ...oldChange } = old ?? { ingredientId: '', ...oldMenu };
      const down = DOWN.test(text) || (!/\bnaik/.test(text) && (oldChange.changePct ?? 0) < 0);
      const change: PriceChange =
        percent !== undefined
          ? { changePct: down ? -percent : percent }
          : price !== undefined
            ? { newPrice: price }
            : filled({ newPrice: oldChange.newPrice, changePct: oldChange.changePct });
      if (menuIds.length) {
        return { kind: 'what_if', whatIf: { menuPrices: menuIds.map((menuId) => ({ menuId, ...change })) } };
      }
      if (ingredientIds.length || (old && (percent ?? price) !== undefined)) {
        const targets = ingredientIds.length ? ingredientIds : [ingredientId];
        return { kind: 'what_if', whatIf: { ingredientPrices: targets.map((id) => ({ ingredientId: id, ...change })) } };
      }
      return oldMenu && (percent ?? price) !== undefined
        ? { kind: 'what_if', whatIf: { menuPrices: [{ menuId: oldMenu.menuId, ...change }] } }
        : null;
    }
    case 'which_menu': {
      const everything = /\b(semua\w*|dua ?-? ?duanya|keduanya)\b/.test(text);
      const candidates = business.province.menus.filter((m) => before.menuIds.includes(m.id));
      const spoken: string[] = text.match(/[a-z]+/g) ?? [];
      const scores = candidates.map(
        (menu) => (menu.name.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => spoken.includes(w)).length
      );
      const best = Math.max(...scores);
      const picked = everything ? candidates : best ? candidates.filter((_, i) => scores[i] === best) : [];
      if (!picked.length) return null;
      if (picked.length > 1 && !everything) return before;
      return {
        kind: 'price_change',
        changes: picked.map((menu) => ({ menuId: menu.id, newPrice: price ?? before.newPrice })),
      };
    }
    default:
      return null;
  }
}

/** Works out what a line asks for, using the previous request for short follow-ups. */
export function understand(business: Business, line: string, before: Request | null): Request {
  const said = listen(business, line);
  const request = standalone(business, said) ?? (before && followUp(business, said, before));
  if (request) return request;
  if (said.names.ingredients.length) return { kind: 'stock', ingredientIds: ids(said.names.ingredients) };
  if (said.names.menus.length) return { kind: 'profit', menuIds: menuIdsOf(said) };
  if (/\bpemasok\b/.test(said.text) || said.names.suppliers.length) {
    return { kind: 'plan', options: readPlanOptions(said).options };
  }
  return { kind: 'unknown' };
}
