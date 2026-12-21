import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valuesFor, sumValues, normalize } from '../src/lib/nutrition.js';

const yog = { kcal: 54, carbs: 3, protein: 10, fat: 0 };
test('valuesFor scales per 100 g', () => {
  assert.deepEqual(valuesFor(yog, 170), { kcal: 92, carbs: 5.1, protein: 17, fat: 0 });
});
test('sumValues', () => {
  const s = sumValues([{ kcal: 92, carbs: 5.1, protein: 17, fat: 0 }, { kcal: 8, carbs: 1, protein: 1, fat: 1 }]);
  assert.equal(s.kcal, 100);
  assert.equal(s.carbs, 6.1);
});
test('normalize strips accents and case', () => {
  assert.equal(normalize("Caffè d'orzo"), 'caffe d orzo');
  assert.equal(normalize('  Più   PANE! '), 'piu pane');
});
