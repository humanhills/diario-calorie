import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance, parseItalianNumber } from '../src/lib/voice-parse.js';
import { BASE_FOODS } from '../src/data/foods.js';

const ids = (r) => r.items.map((i) => [i.food.id, i.grams, i.how]);

test('design sentence', () => {
  const r = parseUtterance("A pranzo ho mangiato ottanta grammi di pasta al pomodoro, un'insalata con un cucchiaio d'olio, una mela e due crostini", BASE_FOODS, 13);
  assert.equal(r.meal, 'pranzo');
  assert.deepEqual(ids(r), [
    ['pasta-semola', 80, 'detto'], ['passata-pomodoro', 100, 'porzione'], ['lattuga', 80, 'porzione'],
    ['olio-evo', 10, 'detto'], ['mela', 150, 'detto']]);
  assert.deepEqual(r.unknown, ['due crostini']);
});
test('counts and plurals', () => {
  const r = parseUtterance('due uova e tre mele', BASE_FOODS, 9);
  assert.equal(r.meal, 'colazione');
  assert.deepEqual(r.items.map((i) => [i.food.id, i.grams]), [['uovo', 120], ['mela', 450]]);
});
test('etti and digits', () => {
  assert.equal(parseUtterance('un etto e mezzo di petto di pollo', BASE_FOODS, 20).items[0].grams, 150);
  assert.equal(parseUtterance('200 g di yogurt greco', BASE_FOODS, 20).items[0].food.id, 'yogurt-greco-0');
  assert.equal(parseUtterance('200 g di yogurt greco', BASE_FOODS, 20).items[0].grams, 200);
  assert.equal(parseUtterance('mezzo chilo di fragole', BASE_FOODS, 20).items[0].grams, 500);
});
test('units', () => {
  const r = parseUtterance('un bicchiere di latte, due fette di pane integrale e un cucchiaino di miele', BASE_FOODS, 8);
  assert.deepEqual(r.items.map((i) => [i.food.id, i.grams]), [['latte-ps', 200], ['pane-integrale', 60], ['miele', 5]]);
});
test('no quantity uses the typical portion', () => {
  const r = parseUtterance('salmone e zucchine', BASE_FOODS, 20);
  assert.deepEqual(ids(r), [['salmone', 150, 'porzione'], ['zucchine', 200, 'porzione']]);
});
test('merenda maps to spuntini, cena overrides the hour', () => {
  assert.equal(parseUtterance('a merenda una banana', BASE_FOODS, 9).meal, 'spuntini');
  assert.equal(parseUtterance('stasera a cena una pizza', BASE_FOODS, 9).meal, 'cena');
});
test('Italian number words', () => {
  assert.equal(parseItalianNumber('ottanta'), 80);
  assert.equal(parseItalianNumber('centocinquanta'), 150);
  assert.equal(parseItalianNumber('ventotto'), 28);
  assert.equal(parseItalianNumber('duecentocinquanta'), 250);
  assert.equal(parseItalianNumber('mela'), null);
});
test('empty text', () => {
  const r = parseUtterance('  ', BASE_FOODS, 9);
  assert.deepEqual(r.items, []);
  assert.deepEqual(r.unknown, []);
});

test('mealSaid tells whether the sentence named the meal', () => {
  assert.equal(parseUtterance('a cena una pizza', BASE_FOODS, 9).mealSaid, true);
  assert.equal(parseUtterance('una mela', BASE_FOODS, 9).mealSaid, false);
});
