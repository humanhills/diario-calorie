import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchFoods } from '../src/lib/search.js';
import { mapProduct, searchOFF, fetchBarcode } from '../src/lib/off.js';
import { BASE_FOODS } from '../src/data/foods.js';

const none = { favorites: [], usage: {} };
const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
const fakeFetch = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body });

test('search matches word prefixes and synonyms, accent-insensitive', () => {
  assert.ok(searchFoods('yogurt gr', BASE_FOODS, none)[0].id.startsWith('yogurt-greco'));
  assert.equal(searchFoods('caffe', BASE_FOODS, none)[0].id, 'caffe');
  assert.equal(searchFoods('spaghetti', BASE_FOODS, none)[0].id, 'pasta-semola');
  assert.deepEqual(searchFoods('zzzz', BASE_FOODS, none), []);
});
test('favorites first, then usage', () => {
  assert.equal(searchFoods('yogurt', BASE_FOODS, { favorites: ['yogurt-greco-0'], usage: {} })[0].id, 'yogurt-greco-0');
  assert.equal(searchFoods('yogurt', BASE_FOODS, { favorites: [], usage: { 'yogurt-magro': 9 } })[0].id, 'yogurt-magro');
});
test('empty query lists favorites then most used', () => {
  const r = searchFoods('', BASE_FOODS, { favorites: ['mela'], usage: { pera: 3, uovo: 5 } });
  assert.deepEqual(r.map((f) => f.id), ['mela', 'uovo', 'pera']);
});
test('mapProduct converts kJ and skips products without energy or name', () => {
  assert.equal(mapProduct({ code: '1', product_name: 'X', nutriments: { energy_100g: 418.4 } }).kcal, 100);
  assert.equal(mapProduct({ code: '2', product_name: 'Y', nutriments: {} }), null);
  assert.equal(mapProduct({ code: '3', product_name: '', nutriments: { 'energy-kcal_100g': 50 } }), null);
  const f = mapProduct(fixture('off-search.json').products[0]);
  assert.deepEqual([f.id, f.name, f.kcal, f.protein, f.portion.grams, f.source, f.barcode], ['off-8000000000011', 'Yogurt greco colato 2% · Marca A', 73, 9.2, 150, 'web', '8000000000011']);
});
test('searchOFF maps results through an injected fetch', async () => {
  const r = await searchOFF('yogurt greco', { fetch: fakeFetch(fixture('off-search.json')) });
  assert.deepEqual(r.map((f) => f.name), ['Yogurt greco colato 2% · Marca A', 'Yogurt greco al miele']);
  assert.equal(r[1].kcal, 128);
});
test('searchOFF reports offline', async () => {
  await assert.rejects(searchOFF('x', { fetch: () => Promise.reject(new TypeError('fail')) }), /offline/);
  await assert.rejects(searchOFF('x', { fetch: fakeFetch({}, false) }), /offline/);
});
test('fetchBarcode', async () => {
  assert.equal((await fetchBarcode('8000000000042', { fetch: fakeFetch(fixture('off-product.json')) })).name, 'Fette biscottate integrali · Marca C');
  assert.equal(await fetchBarcode('1', { fetch: fakeFetch({ status: 0 }) }), null);
});

test('fetchBarcode: unknown product answered with HTTP 404 is "not found", not offline', async () => {
  const fetch404 = async () => ({ ok: false, status: 404, json: async () => ({ status: 0, status_verbose: 'product not found' }) });
  assert.equal(await fetchBarcode('8000000000000', { fetch: fetch404 }), null);
  const fetch500 = async () => ({ ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(fetchBarcode('8000000000000', { fetch: fetch500 }), /offline/);
});

test('mapProduct reads salt_100g, else sodium x 2.5, else null', () => {
  const base = { code: '1', product_name: 'X', nutriments: { 'energy-kcal_100g': 100 } };
  assert.equal(mapProduct({ ...base, nutriments: { ...base.nutriments, salt_100g: 1.2 } }).salt, 1.2);
  assert.equal(mapProduct({ ...base, nutriments: { ...base.nutriments, sodium_100g: 0.4 } }).salt, 1);
  assert.equal(mapProduct(base).salt, null);
});
