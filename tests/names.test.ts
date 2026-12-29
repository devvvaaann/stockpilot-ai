import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findIngredient, findMenu, findSupplier, readNames } from '../src/ai/names.js';
import { stall } from './helpers.js';

const read = (text: string, province: Parameters<typeof stall>[0] = 'jawa-barat') => {
  const { ingredients, menus, suppliers } = readNames(stall(province), text);
  return {
    ingredients: ingredients.map((m) => m.id),
    menus: menus.map((m) => m.ids),
    suppliers: suppliers.map((m) => m.id),
  };
};

test('ingredients are recognised by everyday and regional names', () => {
  for (const [text, id] of [
    ['ayam', 'dada-ayam'], ['dada ayam', 'dada-ayam'], ['cabe', 'cabai-rawit'], ['cabai', 'cabai-rawit'],
    ['cengek', 'cabai-rawit'], ['lombok', 'cabai-rawit'], ['lado', 'cabai-rawit'], ['bareh', 'beras-pandan'],
    ['migor', 'minyak-goreng'], ['bawang', 'bawang-putih'], ['telor', 'telur-ayam'],
  ]) {
    assert.deepEqual(read(`stok ${text} berapa`).ingredients, [id], text);
  }
});

test('"telur ayam" is eggs, not eggs and chicken', () => {
  assert.deepEqual(read('telur ayam sisa 2 kg').ingredients, ['telur-ayam']);
});

test('several ingredients keep the order they were written in', () => {
  assert.deepEqual(read('cabai sisa 1 kg, ayam sisa 3 kg').ingredients, ['cabai-rawit', 'dada-ayam']);
});

test('"ayam geprek" is a dish, but chicken next to a dish stays chicken', () => {
  assert.deepEqual(read('ayam geprek jadi 20rb'), {
    ingredients: [], menus: [['jb-geprek-dadak', 'jb-geprek-telur']], suppliers: [],
  });
  const mixed = read('kalau ayam naik 20%, harga geprek dadak harus berapa');
  assert.deepEqual(mixed.ingredients, ['dada-ayam']);
  assert.deepEqual(mixed.menus, [['jb-geprek-dadak']]);
});

test('extra words narrow a dish down to one', () => {
  assert.deepEqual(read('geprek telur').menus, [['jb-geprek-telur']]);
  assert.deepEqual(read('ayam crispy').menus, [['jb-kulit-sambal']]);
  assert.deepEqual(read('telur dadar').menus, [['jb-geprek-telur']]);
});

test('in Padang "lado" alone is chili and "ayam lado" is a dish', () => {
  assert.deepEqual(read('harga lado naik', 'sumatera-barat').ingredients, ['cabai-rawit']);
  assert.deepEqual(read('harga lado naik', 'sumatera-barat').menus, []);
  assert.deepEqual(read('ayam lado jadi 25rb', 'sumatera-barat').ingredients, []);
  // Two dishes have both words in their name, so it reports both instead of guessing.
  assert.deepEqual(read('ayam lado jadi 25rb', 'sumatera-barat').menus, [['sb-ayam-lado', 'sb-telur-barendo']]);
});

test('suppliers are recognised by a distinctive part of the name', () => {
  assert.deepEqual(read('jangan dari unggas jaya').suppliers, ['jb-unggas-jaya']);
  assert.deepEqual(read('pesan di langganan saja').suppliers, ['jb-agen-lama']);
  assert.deepEqual(read('beli di bukittinggi', 'sumatera-barat').suppliers, ['sb-agam-horti']);
  assert.deepEqual(read('ayam segar untuk pangan besok').suppliers, []);
});

test('a tool argument may be an id or a name', () => {
  const business = stall();
  assert.equal(findIngredient(business, 'dada-ayam')?.id, 'dada-ayam');
  assert.equal(findIngredient(business, 'Dada Ayam Fillet')?.id, 'dada-ayam');
  assert.equal(findIngredient(business, 'cabe')?.id, 'cabai-rawit');
  assert.equal(findIngredient(business, 'keju'), undefined);
  assert.equal(findMenu(business, 'Ayam Geprek Telur Dadar Cikur')?.id, 'jb-geprek-telur');
  assert.equal(findMenu(business, 'jb-kulit-sambal')?.id, 'jb-kulit-sambal');
  assert.equal(findMenu(business, 'geprek'), undefined, 'two dishes match, so it must not guess');
  assert.equal(findSupplier(business, 'Mitra Unggas Jaya')?.id, 'jb-unggas-jaya');
  assert.equal(findSupplier(business, 'toko sebelah'), undefined);
});
