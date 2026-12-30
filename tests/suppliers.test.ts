import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSuppliers } from '../src/ai/suppliers.js';
import { stall } from './helpers.js';

test('suppliers are ranked by what the order really costs, delivery included', () => {
  const { qty, offers } = compareSuppliers(stall(), 'dada-ayam');
  assert.equal(qty, 14.5);
  assert.deepEqual(
    offers.map((o) => [o.supplierId, o.total]),
    [
      ['jb-unggas-jaya', 718_250],
      ['jb-tani-priangan', 750_250],
      ['jb-beras-cianjur', 758_750],
      ['jb-agen-lama', 779_000],
    ]
  );
});

test('for a small amount cheap delivery beats a cheap kilo price', () => {
  const { offers } = compareSuppliers(stall(), 'bawang-putih', 0.5);
  assert.equal(offers[0].supplierId, 'jb-beras-cianjur');
  const cheapestPerKilo = offers.find((o) => o.supplierId === 'jb-tani-priangan')!;
  assert.ok(offers[0].unitPrice > cheapestPerKilo.unitPrice);
});

test('each offer says how much more it costs than the cheapest', () => {
  const { offers } = compareSuppliers(stall(), 'dada-ayam');
  assert.deepEqual(offers.map((o) => o.extraCost), [0, 32_000, 40_500, 60_750]);
});

test('a supplier with limited stock never ranks first, however cheap', () => {
  const business = stall();
  business.ingredients[0].supplierQuotes['jb-agen-lama'] = 1_000;
  const { offers } = compareSuppliers(business, 'dada-ayam');
  assert.equal(offers[0].supplierId, 'jb-unggas-jaya');
  assert.equal(offers.at(-1)!.supplierId, 'jb-agen-lama');
  assert.equal(offers.at(-1)!.availability, 'Terbatas');
});

test('with enough stock the comparison uses one day of cooking', () => {
  const business = stall('jawa-barat', { ingredient: { 'telur-ayam': { currentStock: 15 } } });
  // 30 portions of the only dish with egg, 0.06 kg each.
  assert.equal(compareSuppliers(business, 'telur-ayam').qty, 1.8);
});
