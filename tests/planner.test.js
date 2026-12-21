import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeek, checkLikes, dayTotals, proposeVariations, applyVariations, swapItem, resolveWeek, MEAL_SHARE, mealVariants, applyMealVariant, PROBLEM_LIMITS } from '../src/lib/planner.js';
import { dayLimits } from '../src/lib/needs.js';
import { BASE_FOODS } from '../src/data/foods.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const byId = new Map(BASE_FOODS.map((f) => [f.id, f]));
const DESIGN_LIKES = ['petto-pollo', 'tacchino', 'merluzzo', 'salmone', 'tonno-naturale', 'uovo', 'yogurt-greco-0', 'parmigiano', 'ceci-secchi', 'lenticchie-secche',
  'pasta-semola', 'riso', 'pane-integrale', 'fiocchi-avena', 'patate', 'zucchine', 'pomodorini', 'lattuga', 'mela', 'banana', 'olio-evo', 'mandorle', 'latte-ps', 'fette-biscottate'];
const liked = DESIGN_LIKES.map((id) => byId.get(id));
const targets = { target: 2190, protein: 117 };
const items = (week) => week.days.flatMap((d) => Object.entries(d.meals).flatMap(([meal, list]) => list.map((it) => ({ ...it, meal, date: d.date }))));

function assertWithinLimits(week, t, label) {
  for (const d of week.days) {
    const tot = dayTotals(d, byId);
    assert.ok(tot.kcal <= t.target && tot.kcal >= 0.95 * t.target, `${label} ${d.date} kcal ${tot.kcal}`);
    assert.ok(tot.protein >= t.protein, `${label} ${d.date} protein ${tot.protein}`);
  }
}

test('meal shares', () => {
  assert.deepEqual(MEAL_SHARE, { colazione: 0.2, pranzo: 0.35, spuntini: 0.1, cena: 0.35 });
});
test('checkLikes', () => {
  assert.deepEqual(checkLikes(liked), { ok: true, missing: [] });
  assert.deepEqual(checkLikes(liked.filter((f) => !f.roles.includes('verdura'))).missing, ['verdura']);
  assert.deepEqual(checkLikes([byId.get('mela')]).missing, ['proteine', 'carbo', 'verdura', 'frutta']);
});
test('every day within 95–100% of target and protein reached', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { week, problems } = buildWeek(targets, liked, '2026-12-22', rng(seed));
    assert.equal(week.days.length, 7);
    assert.equal(week.days[0].date, '2026-12-22');
    assert.equal(week.days[6].date, '2026-12-28');
    assert.equal(week.number, 1);
    assertWithinLimits(week, targets, `seed ${seed}`);
    assert.deepEqual(problems, []);
  }
});
test('only liked foods are used', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(1));
  for (const it of items(week)) assert.ok(DESIGN_LIKES.includes(it.foodId), it.foodId);
});
test('variety rules', () => {
  for (const seed of [1, 2, 3]) {
    const { week } = buildWeek(targets, liked, '2026-12-22', rng(seed));
    const mains = items(week).filter((it) => it.role === 'proteine' && (it.meal === 'pranzo' || it.meal === 'cena'));
    assert.equal(mains.length, 14);
    for (const d of week.days) {
      const p = d.meals.pranzo.find((i) => i.role === 'proteine')?.foodId;
      const c = d.meals.cena.find((i) => i.role === 'proteine')?.foodId;
      assert.notEqual(p, c, d.date);
    }
    const counts = {};
    for (const m of mains) counts[m.foodId] = (counts[m.foodId] || 0) + 1;
    for (const [id, n] of Object.entries(counts)) assert.ok(n <= 2, `${id} ${n}`);
    assert.ok(mains.filter((m) => byId.get(m.foodId).group === 'legumi').length >= 2);
    assert.ok(mains.filter((m) => byId.get(m.foodId).group === 'pesce').length >= 2);
  }
});
test('portions respect limits and steps', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(2));
  for (const it of items(week)) {
    const f = byId.get(it.foodId);
    assert.ok(it.grams >= f.min && it.grams <= f.max, `${it.foodId} ${it.grams}`);
    assert.equal(it.grams % f.step, 0, `${it.foodId} ${it.grams}`);
  }
});
test('meal templates', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(3));
  const d = week.days[0];
  assert.deepEqual(d.meals.colazione.map((i) => i.role), ['latticino', 'carbo-colazione', 'frutta']);
  assert.deepEqual(d.meals.pranzo.map((i) => i.role).slice(0, 4), ['carbo', 'proteine', 'verdura', 'condimento']);
  assert.deepEqual(d.meals.cena.map((i) => i.role), ['proteine', 'verdura', 'carbo', 'condimento']);
  assert.equal(d.meals.spuntini[0].role, 'frutta');
  assert.deepEqual(d.eaten, {});
});
test('variations keep limits and start next week', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(7));
  const { next, variations } = proposeVariations(week, liked, targets, rng(8));
  assert.equal(next.days[0].date, '2026-12-29');
  assert.equal(next.number, 2);
  assert.ok(variations.length >= 4);
  for (const v of variations) {
    assert.notEqual(v.fromFoodId, v.toFoodId);
    assert.equal(byId.get(v.toFoodId).roles.includes(v.role), true);
  }
  assertWithinLimits(next, targets, 'next');
});
test('rejecting a variation restores the old food', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(7));
  const { next, variations } = proposeVariations(week, liked, targets, rng(8));
  const v = { ...variations[0], accepted: false };
  const applied = applyVariations(next, [v, ...variations.slice(1)], targets, byId);
  const day = applied.days.find((d) => d.date === v.date);
  assert.equal(day.meals[v.meal][v.index].foodId, v.fromFoodId);
  assertWithinLimits(applied, targets, 'applied');
});
test('swapItem replaces and re-solves', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(4));
  const d = week.days[2];
  const idx = d.meals.cena.findIndex((i) => i.role === 'proteine');
  const other = DESIGN_LIKES.find((id) => byId.get(id).roles.includes('proteine') && id !== d.meals.cena[idx].foodId && id !== d.meals.pranzo.find((i) => i.role === 'proteine').foodId);
  const w2 = swapItem(week, d.date, 'cena', idx, other, targets, byId);
  assert.equal(w2.days[2].meals.cena[idx].foodId, other);
  assert.notEqual(week.days[2].meals.cena[idx].foodId, other, 'original untouched');
  assertWithinLimits(w2, targets, 'swap');
});
test('low-calorie target', () => {
  const t = { target: 1200, protein: 90 };
  for (const seed of [1, 2, 3]) assertWithinLimits(buildWeek(t, liked, '2026-12-22', rng(seed)).week, t, `low ${seed}`);
});
test('impossible protein is reported', () => {
  const few = ['pasta-semola', 'riso', 'zucchine', 'pomodorini', 'lattuga', 'mela', 'banana', 'olio-evo'].map((id) => byId.get(id));
  const { problems } = buildWeek(targets, few, '2026-12-22', rng(1));
  assert.ok(problems.includes('Con i cibi scelti non riesco a raggiungere le proteine: aggiungi carne, pesce, uova o legumi.'));
});

test('resolveWeek re-solves the days from a date with new targets, earlier days unchanged', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', rng(11));
  const newTargets = { target: 1900, protein: 110 };
  const likedMap = new Map(liked.map((f) => [f.id, f]));
  const w = resolveWeek(week, newTargets, likedMap, '2026-12-25');
  assert.deepEqual(w.days.slice(0, 3), week.days.slice(0, 3));
  assertWithinLimits({ days: w.days.slice(3) }, newTargets, 'resolved');
  assert.notEqual(w, week);
});

// ---------- v2: fat, carbs and salt caps; meal variants ----------
const withCaps = (target, protein) => ({ target, protein, ...dayLimits({ target, protein }) });
function capViolations(week, t) {
  const bad = [];
  for (const d of week.days) {
    const x = dayTotals(d, byId);
    if (x.kcal > t.target || x.kcal < 0.95 * t.target) bad.push(`${d.date} kcal ${x.kcal}`);
    if (x.protein < t.protein) bad.push(`${d.date} protein ${x.protein}`);
    if (x.carbs > t.carbsMax) bad.push(`${d.date} carbs ${x.carbs}/${t.carbsMax}`);
    if (x.fat > t.fatMax) bad.push(`${d.date} fat ${x.fat}/${t.fatMax}`);
    if (x.salt > t.saltMax) bad.push(`${d.date} salt ${x.salt}`);
  }
  return bad;
}
test('dayTotals includes salt', () => {
  const { week } = buildWeek(withCaps(1849, 120), liked, '2026-12-22', rng(1));
  assert.equal(typeof dayTotals(week.days[0], byId).salt, 'number');
});
test('weeks respect fat, carbs and salt caps on the design likes', () => {
  for (const [T, P] of [[1500, 98], [1849, 120], [2190, 117], [2600, 135], [3000, 150]]) {
    const t = withCaps(T, P);
    for (let seed = 1; seed <= 15; seed++) {
      const { week, problems } = buildWeek(t, liked, '2026-12-22', rng(seed));
      assert.deepEqual(capViolations(week, t), [], `T ${T} seed ${seed}`);
      assert.deepEqual(problems, [], `T ${T} seed ${seed}`);
    }
  }
});
test('salty favourites are swapped for less salty liked foods', () => {
  const ids = ['prosciutto-crudo', 'bresaola', 'tonno-naturale', 'petto-pollo', 'merluzzo', 'uovo', 'yogurt-greco-0', 'parmigiano', 'pasta-semola', 'pane-comune', 'riso',
    'fette-biscottate', 'fiocchi-avena', 'zucchine', 'lattuga', 'pomodorini', 'mela', 'banana', 'olio-evo', 'mandorle'];
  const L = ids.map((id) => byId.get(id));
  const t = withCaps(1849, 120);
  for (let seed = 1; seed <= 10; seed++) {
    const { week } = buildWeek(t, L, '2026-12-22', rng(seed));
    assert.deepEqual(capViolations(week, t), [], `seed ${seed}`);
  }
});
test('caps that cannot be met are reported and the week is still complete', () => {
  const ids = ['prosciutto-crudo', 'bresaola', 'salame', 'parmigiano', 'pane-comune', 'crackers', 'fette-biscottate', 'zucchine', 'lattuga', 'spinaci', 'mela', 'banana', 'olio-evo'];
  const L = ids.map((id) => byId.get(id));
  const { week, problems } = buildWeek(withCaps(1849, 120), L, '2026-12-22', rng(1));
  assert.equal(week.days.length, 7);
  assert.ok(problems.includes(PROBLEM_LIMITS), JSON.stringify(problems));
});
test('targets without caps behave as before', () => {
  const { week, problems } = buildWeek(targets, liked, '2026-12-22', rng(2));
  assertWithinLimits(week, targets, 'no caps');
  assert.deepEqual(problems, []);
});
test('mealVariants returns 3 distinct variants that keep the day within all rules', () => {
  const t = withCaps(1849, 120);
  for (const meal of ['pranzo', 'cena', 'colazione']) {
    const { week } = buildWeek(t, liked, '2026-12-22', rng(3));
    const day = week.days[2];
    const others = (d) => JSON.stringify(Object.fromEntries(Object.entries(d.meals).filter(([m]) => m !== meal)));
    const before = others(day);
    const vs = mealVariants(week, day.date, meal, liked, t, rng(5));
    assert.equal(vs.length, 3, meal);
    const sig = (list) => list.map((i) => i.foodId).sort().join();
    assert.equal(new Set([sig(day.meals[meal]), ...vs.map((v) => sig(v.items))]).size, 4, meal);
    for (const v of vs) {
      assert.ok(v.kcal > 0 && v.protein > 0 && v.dayKcal > 0 && v.dayPct >= 95 && v.dayPct <= 100, JSON.stringify(v));
      const w = applyMealVariant(week, day.date, meal, v.items);
      const d = w.days[2];
      const x = dayTotals(d, byId);
      assert.ok(x.kcal <= t.target && x.kcal >= 0.95 * t.target, `${meal} kcal ${x.kcal}`);
      assert.ok(x.protein >= t.protein, `${meal} protein ${x.protein}`);
      assert.ok(x.fat <= t.fatMax && x.carbs <= t.carbsMax && x.salt <= t.saltMax, `${meal} ${JSON.stringify(x)}`);
      assert.equal(others(d), before, meal);
      assert.equal(week.days[2].meals[meal], day.meals[meal]);
    }
  }
});
test('mealVariants with too few foods returns fewer variants and stops', () => {
  const t = withCaps(1849, 120);
  const few = ['petto-pollo', 'pasta-semola', 'zucchine', 'mela', 'olio-evo', 'yogurt-greco-0', 'fiocchi-avena'].map((id) => byId.get(id));
  const { week } = buildWeek(t, few, '2026-12-22', rng(1));
  const vs = mealVariants(week, week.days[0].date, 'pranzo', few, t, rng(2));
  assert.ok(vs.length < 3, String(vs.length));
});
