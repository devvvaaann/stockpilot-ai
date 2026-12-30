import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectNumbers, findUnverified } from '../src/ai/verify.js';

const known = collectNumbers([
  { total: 1_284_350, lines: [{ qty: 14.5, unitPrice: 48_500 }], marginPct: 20.6 },
  { covered: 32, target: 110, saving: -12_400 },
]);
const unverified = (answer: string) => findUnverified(answer, known);

test('amounts that come from the tools pass', () => {
  assert.deepEqual(unverified('Totalnya Rp1.284.350 untuk 14,5 kg ayam.'), []);
  assert.deepEqual(unverified('Stok cukup 32 porsi dari 110 porsi, margin 20,6%.'), []);
});

test('a made-up amount is caught', () => {
  assert.deepEqual(unverified('Totalnya Rp1.300.000.'), ['Rp1.300.000']);
  assert.deepEqual(unverified('Beli 15 kg ayam, margin naik jadi 25%.'), ['15 kg', '25%']);
  assert.deepEqual(unverified('Besok cukup 40 porsi.'), ['40 porsi']);
});

test('honest rounding passes, as far as the written digits allow', () => {
  assert.deepEqual(unverified('sekitar Rp1,3 juta'), []);
  assert.deepEqual(unverified('sekitar Rp1,28 juta'), []);
  assert.deepEqual(unverified('sekitar Rp1,2 juta'), ['Rp1,2 juta']);
  assert.deepEqual(unverified('sekitar 1.284 ribu'), []);
  assert.deepEqual(unverified('margin 21%'), []);
  assert.deepEqual(unverified('margin 22%'), ['22%']);
});

test('a loss may be written without the minus sign', () => {
  assert.deepEqual(unverified('lebih mahal Rp12.400'), []);
});

test('plain counts, dates and clock times are not amounts', () => {
  assert.deepEqual(unverified('Ada 3 pemasok. Kirim besok jam 05.30, 2 pesanan.'), []);
});

test('numbers inside text results count as known', () => {
  const fromText = collectNumbers(['Dada Ayam Fillet: Rp49.500 jadi Rp59.400 per kg']);
  assert.deepEqual(findUnverified('Ayam jadi Rp59.400', fromText), []);
});

test('each made-up amount is listed once', () => {
  assert.deepEqual(unverified('Rp5.000 lalu Rp5.000 lagi'), ['Rp5.000']);
});
