import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_FOODS, GROUPS } from '../src/data/foods.js';

test('about 150 foods with unique ids', () => {
  assert.ok(BASE_FOODS.length >= 140, String(BASE_FOODS.length));
  assert.equal(new Set(BASE_FOODS.map((f) => f.id)).size, BASE_FOODS.length);
});
test('every food is complete', () => {
  for (const f of BASE_FOODS) {
    assert.ok(f.name && GROUPS.some((g) => g.id === f.group), f.id);
    assert.equal(f.source, 'base');
    assert.ok(Array.isArray(f.roles) && Array.isArray(f.synonyms), f.id);
    for (const k of ['kcal', 'carbs', 'protein', 'fat']) assert.ok(Number.isFinite(f[k]) && f[k] >= 0, f.id + ' ' + k);
    if (f.roles.length) assert.ok(f.min > 0 && f.max >= f.min && f.step > 0, f.id);
    if (f.portion) assert.ok(f.portion.label && f.portion.grams > 0, f.id);
  }
});
test('energy roughly matches macros (except alcoholic drinks)', () => {
  for (const f of BASE_FOODS) {
    if (f.alcohol || f.kcal <= 40) continue;
    const est = f.carbs * 4 + f.protein * 4 + f.fat * 9;
    assert.ok(Math.abs(est - f.kcal) / f.kcal < 0.2, `${f.id}: ${f.kcal} vs ${est}`);
  }
});
test('every plan role has at least 3 foods', () => {
  for (const r of ['carbo', 'carbo-colazione', 'proteine', 'latticino', 'verdura', 'frutta', 'condimento', 'frutta-secca'])
    assert.ok(BASE_FOODS.filter((f) => f.roles.includes(r)).length >= 3, r);
});
test('foods used in the design exist', () => {
  for (const id of ['pasta-semola', 'passata-pomodoro', 'lattuga', 'olio-evo', 'mela', 'yogurt-greco-0', 'uovo', 'petto-pollo', 'tonno-naturale', 'salmone', 'fiocchi-avena', 'banana', 'merluzzo', 'lenticchie-secche', 'mandorle', 'parmigiano', 'pomodorini', 'zucchine', 'pane-integrale', 'patate', 'riso', 'tacchino', 'ceci-secchi'])
    assert.ok(BASE_FOODS.find((f) => f.id === id), id);
});
test('group "altro" exists for web foods', () => {
  assert.ok(GROUPS.find((g) => g.id === 'altro'));
});
