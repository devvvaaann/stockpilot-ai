import assert from 'node:assert/strict';
import { test } from 'node:test';
import { portionCoverage } from '../src/ai/coverage.js';
import { draftOrder, stall } from './helpers.js';

test('the ingredient that runs out first decides how many portions can be sold', () => {
  const coverage = portionCoverage(stall());
  // 4.5 kg of chicken at 0.14 kg per portion is 32 portions, the lowest of all six.
  assert.equal(coverage.target, 110);
  assert.equal(coverage.covered, 32);
  assert.equal(coverage.items[0].ingredientId, 'dada-ayam');
  assert.equal(coverage.shortPortions, 78);
});

test('ingredients are listed in the order they run out', () => {
  const { items } = portionCoverage(stall());
  assert.deepEqual(
    items.map((i) => [i.ingredientId, i.coversPortions]),
    [
      ['dada-ayam', 32],
      ['cabai-rawit', 51],
      ['telur-ayam', 75],
      ['beras-pandan', 93],
      ['bawang-putih', 110],
      ['minyak-goreng', 133],
    ]
  );
});

test('coverage never claims more portions than tomorrow needs', () => {
  const plenty = { currentStock: 25 };
  const business = stall('jawa-barat', {
    ingredient: {
      'dada-ayam': plenty, 'cabai-rawit': plenty, 'beras-pandan': plenty,
      'minyak-goreng': plenty, 'bawang-putih': plenty, 'telur-ayam': plenty,
    },
  });
  const coverage = portionCoverage(business);
  assert.equal(coverage.covered, 110);
  assert.equal(coverage.shortPortions, 0);
  assert.equal(coverage.items.every((i) => i.shortQty === 0), true);
});

test('an empty shelf covers nothing', () => {
  const business = stall('jawa-barat', { ingredient: { 'telur-ayam': { currentStock: 0 } } });
  assert.equal(portionCoverage(business).covered, 0);
});

test('waiting drafts count only when asked for', () => {
  const business = stall('jawa-barat', {
    orders: [draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 })],
  });
  assert.equal(portionCoverage(business).covered, 32);
  assert.equal(portionCoverage(business, { withDrafts: true }).covered, 51);
});

test('sent and dismissed orders are not counted as waiting', () => {
  const business = stall('jawa-barat', {
    orders: [
      draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }, 'Terkirim ke Pemasok'),
      draftOrder('jawa-barat', 'jb-unggas-jaya', { 'dada-ayam': 14.5 }, 'Diabaikan'),
    ],
  });
  assert.equal(portionCoverage(business, { withDrafts: true }).covered, 32);
});

test('a busier day can be asked about', () => {
  const coverage = portionCoverage(stall(), { portions: 200 });
  assert.equal(coverage.target, 200);
  assert.equal(coverage.shortPortions, 168);
  const oil = coverage.items.find((i) => i.ingredientId === 'minyak-goreng')!;
  assert.equal(oil.shortQty, 4);
});
