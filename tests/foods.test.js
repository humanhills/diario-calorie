import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_FOODS, GROUPS, DIETS } from '../src/data/foods.js';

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

test('every base food has salt and a diet value', () => {
  for (const f of BASE_FOODS) {
    assert.ok(typeof f.salt === 'number' && f.salt >= 0 && f.salt <= 100, f.id);
    assert.ok(['vegano', 'vegetariano', null].includes(f.diet), f.id);
  }
  assert.deepEqual(DIETS.map((d) => d.id), ['vegano', 'vegetariano']);
});
test('meat and fish are not vegetarian', () => {
  for (const f of BASE_FOODS.filter((x) => x.group === 'carne' || x.group === 'pesce')) assert.equal(f.diet, null, f.id);
  const by = Object.fromEntries(BASE_FOODS.map((f) => [f.id, f]));
  for (const id of ['lasagne', 'ragu', 'toast', 'hamburger-panino', 'sushi']) assert.equal(by[id].diet, null, id);
});
test('dairy and eggs are vegetarian, legumes and vegetables vegan', () => {
  const by = Object.fromEntries(BASE_FOODS.map((f) => [f.id, f]));
  assert.equal(by['yogurt-greco-0'].diet, 'vegetariano');
  assert.equal(by.uovo.diet, 'vegetariano');
  assert.equal(by.tofu.diet, 'vegano');
  assert.equal(by['bevanda-soia'].diet, 'vegano');
  for (const f of BASE_FOODS.filter((x) => x.group === 'verdura' || x.group === 'frutta' || x.group === 'legumi')) assert.equal(f.diet, 'vegano', f.id);
});
test('new plant-protein foods exist with the proteine role', () => {
  const ids = ['tempeh', 'seitan', 'tofu-affumicato', 'soia-gialla', 'granulare-soia', 'lupini', 'mopur', 'burger-vegetale', 'polpette-vegetali', 'falafel'];
  for (const id of ids) {
    const f = BASE_FOODS.find((x) => x.id === id);
    assert.ok(f, id); assert.ok(f.roles.includes('proteine'), id); assert.equal(f.diet, 'vegano', id);
  }
  for (const id of ['yogurt-soia', 'lievito-alimentare', 'tahina', 'semi-chia', 'semi-lino', 'semi-zucca', 'bevanda-riso', 'bevanda-mandorla', 'panna-soia', 'formaggio-vegetale'])
    assert.ok(BASE_FOODS.find((x) => x.id === id), id);
});
test('salty foods carry realistic salt', () => {
  const by = Object.fromEntries(BASE_FOODS.map((f) => [f.id, f]));
  assert.ok(by['prosciutto-crudo'].salt > 4);
  assert.ok(by['pane-comune'].salt > 0.8);
  assert.ok(by.parmigiano.salt > 1);
  assert.ok(by.mela.salt < 0.05);
});
