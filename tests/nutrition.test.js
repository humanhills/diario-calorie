import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valuesFor, sumValues, normalize } from '../src/lib/nutrition.js';

const yog = { kcal: 54, carbs: 3, protein: 10, fat: 0 };
test('valuesFor scales per 100 g', () => {
  assert.deepEqual(valuesFor(yog, 170), { kcal: 92, carbs: 5.1, protein: 17, fat: 0, salt: 0 });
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

test('valuesFor includes salt, rounded to 2 decimals', () => {
  assert.deepEqual(valuesFor({ kcal: 250, carbs: 50, protein: 8, fat: 1, salt: 1.27 }, 150), { kcal: 375, carbs: 75, protein: 12, fat: 1.5, salt: 1.91 });
});
test('valuesFor treats missing salt as 0', () => {
  assert.equal(valuesFor({ kcal: 100, carbs: 0, protein: 0, fat: 0 }, 100).salt, 0);
});
test('sumValues adds salt', () => {
  assert.equal(sumValues([{ kcal: 1, salt: 0.333 }, { kcal: 1, salt: 0.334 }]).salt, 0.67);
});
