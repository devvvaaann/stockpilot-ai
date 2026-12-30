import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAmounts } from '../src/ai/numbers.js';

const only = (text: string) => readAmounts(text).map(({ kind, value }) => [kind, value]);

test('reads Rupiah the way owners type it', () => {
  assert.deepEqual(only('modal 500rb'), [['rupiah', 500_000]]);
  assert.deepEqual(only('modal 500 ribu'), [['rupiah', 500_000]]);
  assert.deepEqual(only('modal 1,5 juta'), [['rupiah', 1_500_000]]);
  assert.deepEqual(only('modal 1.5jt'), [['rupiah', 1_500_000]]);
  assert.deepEqual(only('Rp15.000'), [['rupiah', 15_000]]);
  assert.deepEqual(only('Rp 1.250.000 saja'), [['rupiah', 1_250_000]]);
  assert.deepEqual(only('jadi 22k'), [['rupiah', 22_000]]);
  assert.deepEqual(only('budget 750000'), [['rupiah', 750_000]]);
});

test('reads percent, weight, volume and portions', () => {
  assert.deepEqual(only('naik 30%'), [['percent', 30]]);
  assert.deepEqual(only('turun 12,5 persen'), [['percent', 12.5]]);
  assert.deepEqual(only('sisa 3,5 kg'), [['qty', 3.5]]);
  assert.deepEqual(only('tinggal 2 kilo'), [['qty', 2]]);
  assert.deepEqual(only('minyak 4 liter'), [['qty', 4]]);
  assert.deepEqual(only('besok 150 porsi'), [['portions', 150]]);
  assert.deepEqual(only('setengah kilo'), [['qty', 0.5]]);
});

test('a dot before three digits groups thousands, otherwise it is a decimal', () => {
  assert.deepEqual(only('1.500'), [['number', 1500]]);
  assert.deepEqual(only('1.5 kg'), [['qty', 1.5]]);
  assert.deepEqual(only('Rp25,000'), [['rupiah', 25_000]]);
});

test('keeps several amounts apart, in the order written', () => {
  assert.deepEqual(only('ayam naik 15% dan geprek jadi Rp20.000 untuk 120 porsi'), [
    ['percent', 15],
    ['rupiah', 20_000],
    ['portions', 120],
  ]);
});

test('text without numbers gives nothing', () => {
  assert.deepEqual(only('stok aman?'), []);
});
