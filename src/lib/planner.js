// Rule-based weekly meal planner.
// Each day has 4 meals built from templates of roles; grams are solved so the day
// stays between 95% and 100% of the calorie target and reaches the protein target.
import { valuesFor, sumValues } from './nutrition.js';
import { addDays } from './format.js';

export const MEAL_SHARE = { colazione: 0.2, pranzo: 0.35, spuntini: 0.1, cena: 0.35 };
const MEALS = ['colazione', 'pranzo', 'spuntini', 'cena'];
const FIXED = { verdura: 200, frutta: 150, condimento: 10, topping: 10, 'frutta-secca': 20, latticino: 150 };
const CARB_ROLES = new Set(['carbo', 'carbo-colazione']);
const PROT_ROLES = new Set(['proteine', 'latticino']);
const VARIABLE_ROLES = ['proteine', 'carbo', 'carbo-colazione', 'frutta', 'frutta-secca', 'latticino'];

export const PROBLEM_PROTEIN = 'Con i cibi scelti non riesco a raggiungere le proteine: aggiungi carne, pesce, uova o legumi.';
export const PROBLEM_KCAL = 'Con i cibi scelti non riesco a restare nelle calorie di alcuni giorni: aggiungi altri cibi.';
export const PROBLEM_LIMITS = 'Con i cibi scelti alcuni giorni superano grassi, carboidrati o sale: aggiungi altri cibi.';

// Caps on fat, carbs and salt; older callers pass no caps.
const capsOf = (t) => ({ carbsMax: t.carbsMax ?? Infinity, fatMax: t.fatMax ?? Infinity, saltMax: t.saltMax ?? Infinity });
const withinCaps = (x, c) => x.carbs <= c.carbsMax && x.fat <= c.fatMax && x.salt <= c.saltMax;

const has = (f, role) => f.roles?.includes(role);
const isProteinSource = (f) => has(f, 'proteine') || (has(f, 'latticino') && f.protein >= 8);

export function checkLikes(foods) {
  const missing = [];
  if (foods.filter(isProteinSource).length < 3) missing.push('proteine');
  if (foods.filter((f) => has(f, 'carbo') || has(f, 'carbo-colazione')).length < 2) missing.push('carbo');
  if (foods.filter((f) => has(f, 'verdura')).length < 3) missing.push('verdura');
  if (foods.filter((f) => has(f, 'frutta')).length < 2) missing.push('frutta');
  return { ok: missing.length === 0, missing };
}

// ---------- portions ----------
function snap(food, grams) {
  const step = food.step || 10;
  const min = food.min ?? step;
  const max = food.max ?? 1000;
  return Math.min(max, Math.max(min, Math.round(grams / step) * step));
}

export function dayTotals(day, foodsById) {
  const vals = [];
  for (const meal of MEALS) for (const it of day.meals[meal] || []) {
    const f = foodsById.get(it.foodId);
    if (f) vals.push(valuesFor(f, it.grams));
  }
  return sumValues(vals);
}

function mealTargets(targets, meal) {
  return { kcal: targets.target * 0.975 * MEAL_SHARE[meal], protein: targets.protein * MEAL_SHARE[meal] };
}

// Solve grams of one meal in place.
function solveMeal(items, meal, targets, foodsById, budget = mealTargets(targets, meal)) {
  const { kcal: K0, protein: P0 } = budget;
  let c = null;
  let p = null;
  for (const it of items) {
    if (c == null && CARB_ROLES.has(it.role)) c = it;
    else if (p == null && (PROT_ROLES.has(it.role) || (meal === 'spuntini' && it.role === 'frutta-secca'))) p = it;
  }
  let K = K0;
  let P = P0;
  for (const it of items) {
    if (it === c || it === p) continue;
    const f = foodsById.get(it.foodId);
    it.grams = snap(f, FIXED[it.role] ?? f.portion?.grams ?? 100);
    const v = valuesFor(f, it.grams);
    K -= v.kcal;
    P -= v.protein;
  }
  if (c && p) {
    const fc = foodsById.get(c.foodId);
    const fp = foodsById.get(p.foodId);
    const a1 = fc.kcal / 100, b1 = fp.kcal / 100, a2 = fc.protein / 100, b2 = fp.protein / 100;
    const det = a1 * b2 - b1 * a2;
    let gc = NaN, gp = NaN;
    if (Math.abs(det) > 1e-6) {
      gc = (K * b2 - b1 * P) / det;
      gp = (a1 * P - a2 * K) / det;
    }
    if (!(gp >= (fp.min ?? 0)) || !(gp <= (fp.max ?? Infinity))) {
      gp = Math.min(fp.max ?? 1000, Math.max(fp.min ?? 0, Number.isFinite(gp) ? gp : P / Math.max(b2, 0.01)));
    }
    gp = snap(fp, gp);
    gc = (K - b1 * gp) / Math.max(a1, 0.01);
    p.grams = gp;
    c.grams = snap(fc, gc);
  } else {
    const v = c || p;
    if (v) {
      const f = foodsById.get(v.foodId);
      v.grams = snap(f, (K / Math.max(f.kcal, 1)) * 100);
    }
  }
}

// Move one item by one step; returns true when it moved.
function nudge(it, dir, foodsById) {
  const f = foodsById.get(it.foodId);
  const g = it.grams + dir * f.step;
  if (g < f.min || g > f.max) return false;
  it.grams = g;
  return true;
}
const allItems = (day) => MEALS.flatMap((m) => (day.meals[m] || []).map((it) => ({ it, meal: m })));
const kcalOf = (it, foodsById) => valuesFor(foodsById.get(it.foodId), it.grams).kcal;

function correctDay(day, targets, foodsById, movable = MEALS) {
  const T = targets.target;
  const PT = targets.protein;
  const lo = 0.95 * T;
  const C = capsOf(targets);
  const tot = () => dayTotals(day, foodsById);
  const byRole = (roles, meals = movable) => allItems(day).filter(({ it, meal }) => roles.includes(it.role) && meals.includes(meal) && movable.includes(meal)).map((x) => x.it);
  // Grow one step only if the day stays within kcal and no cap is crossed or made worse.
  const capOk = (x, b, k, max) => x[k] <= max || x[k] <= b[k];
  const growFits = (it) => {
    const b = tot();
    if (!nudge(it, 1, foodsById)) return false;
    const x = tot();
    if (x.kcal <= T && capOk(x, b, 'carbs', C.carbsMax) && capOk(x, b, 'fat', C.fatMax) && capOk(x, b, 'salt', C.saltMax)) return true;
    nudge(it, -1, foodsById);
    return false;
  };
  const stepKcal = (it) => (foodsById.get(it.foodId).kcal * foodsById.get(it.foodId).step) / 100;
  const density = (it) => { const f = foodsById.get(it.foodId); return f.protein / Math.max(f.kcal, 1); };

  const shrinkOrder = () => [
    ...byRole(['carbo', 'carbo-colazione']).sort((a, b) => kcalOf(b, foodsById) - kcalOf(a, foodsById)),
    ...byRole(['condimento', 'topping', 'frutta-secca']),
    ...byRole(['frutta']),
  ];
  const shrinkOne = () => shrinkOrder().some((it) => nudge(it, -1, foodsById));

  // Shrink the least protein-dense item one step and grow denser items until protein is back.
  function exchangeOnce() {
    const prots = () => byRole(['proteine', 'latticino', 'topping']);
    const before = tot();
    for (const low of prots().sort((a, b) => density(a) - density(b))) {
      const snapshot = allItems(day).map(({ it }) => [it, it.grams]);
      if (!nudge(low, -1, foodsById)) continue;
      let guard = 0;
      while (tot().protein < Math.min(PT, before.protein) && guard++ < 30) {
        const up = prots().filter((x) => x !== low && density(x) > density(low)).sort((a, b) => density(b) - density(a));
        if (!up.some((x) => nudge(x, 1, foodsById))) break;
      }
      const after = tot();
      if (after.kcal < before.kcal && after.protein >= Math.min(PT, before.protein)) return true;
      for (const [it, g] of snapshot) it.grams = g;
    }
    return false;
  }

  let proteinStuck = false;
  for (let i = 0; i < 400; i++) {
    const t = tot();
    if (t.protein < PT && !proteinStuck) {
      const cands = byRole(['proteine', 'latticino', 'topping']).filter((it) => it.grams + foodsById.get(it.foodId).step <= foodsById.get(it.foodId).max)
        .sort((a, b) => density(b) - density(a));
      let grown = false;
      for (const c of cands) {
        const before = tot();
        nudge(c, 1, foodsById);
        let guard = 0;
        while (tot().kcal > T && guard++ < 20 && shrinkOne()) { /* make room with carbs and fats */ }
        if (tot().kcal > T) {
          // exchange: shrink a lower-density protein item while keeping the protein gained
          const low = byRole(['proteine', 'latticino', 'topping']).filter((x) => x !== c && density(x) < density(c)).sort((a, b) => density(a) - density(b));
          for (const x of low) {
            if (tot().kcal <= T) break;
            if (nudge(x, -1, foodsById) && tot().protein <= before.protein) nudge(x, 1, foodsById);
          }
        }
        if (tot().kcal > T || tot().protein <= before.protein) {
          nudge(c, -1, foodsById);
          continue;
        }
        grown = true;
        break;
      }
      if (!grown) proteinStuck = true;
      continue;
    }
    if (t.kcal > T) {
      if (shrinkOne()) continue;
      const prot = byRole(['proteine', 'latticino', 'topping']).sort((a, b) => density(a) - density(b));
      if (prot.some((it) => { const ok = nudge(it, -1, foodsById); if (ok && t.protein >= PT && tot().protein < PT) { nudge(it, 1, foodsById); return false; } return ok; })) continue;
      // exchange: less of a low-density protein food, more of a dense one
      if (exchangeOnce()) continue;
      break;
    }
    if (t.kcal < lo) {
      const grow = [
        ...byRole(['carbo'], ['pranzo', 'cena']),
        ...byRole(['carbo-colazione']),
        ...byRole(['condimento', 'frutta-secca', 'frutta', 'latticino', 'proteine']),
      ].filter((it) => t.kcal + stepKcal(it) <= T);
      if (!grow.some((it) => growFits(it)) && !grow.some((it) => nudge(it, 1, foodsById))) break;
      continue;
    }
    break;
  }
  capsPass();
  const t = tot();
  return { kcalOk: t.kcal <= T && t.kcal >= lo, proteinOk: t.protein >= PT, limitsOk: withinCaps(t, C) };

  // Bring carbs, fat and salt under their caps: shrink what is over, then refill kcal with foods that fit.
  function capsPass() {
    const contrib = (it, k) => valuesFor(foodsById.get(it.foodId), it.grams)[k];
    const refill = () => {
      const order = () => [
        ...byRole(['proteine', 'latticino']).sort((a, b) => density(b) - density(a)),
        ...byRole(['frutta', 'verdura']),
        ...byRole(['carbo', 'carbo-colazione']),
        ...byRole(['frutta-secca', 'topping', 'condimento']),
      ];
      for (let g = 0; g < 60 && tot().kcal < lo; g++) if (!order().some((it) => growFits(it))) break;
    };
    // Shrink one item for `key`; if protein drops under the goal, win it back with protein foods,
    // judging shrink + regrowth as one move against the totals before it.
    const shrinkKeepingProtein = (list, key) => list.some((it) => {
      const b = tot();
      if (!nudge(it, -1, foodsById)) return false;
      if (b.protein < PT || tot().protein >= PT) return true;
      const grown = [];
      const prots = byRole(['proteine', 'latticino']).filter((x) => x !== it).sort((a, b2) => density(b2) - density(a));
      for (let g = 0; g < 6 && tot().protein < PT; g++) {
        const x = prots.find((p) => {
          if (!nudge(p, 1, foodsById)) return false;
          const n = tot();
          const ok = n.kcal <= T && n[key] < b[key] && ['carbs', 'fat', 'salt'].every((k) => k === key || capOk(n, b, k, C[k + 'Max']));
          if (!ok) nudge(p, -1, foodsById);
          return ok;
        });
        if (!x) break;
        grown.push(x);
      }
      if (tot().protein >= PT) return true;
      for (const x of grown) nudge(x, -1, foodsById);
      nudge(it, 1, foodsById);
      return false;
    });
    for (let i = 0; i < 120; i++) {
      const x = tot();
      let moved = false;
      if (x.carbs > C.carbsMax) moved = shrinkKeepingProtein([
        ...byRole(['carbo', 'carbo-colazione', 'frutta']).sort((a, b) => contrib(b, 'carbs') - contrib(a, 'carbs')),
        // legumes and milk bring more carbs than protein
        ...byRole(['proteine', 'latticino']).filter((it) => contrib(it, 'carbs') > contrib(it, 'protein')).sort((a, b) => contrib(b, 'carbs') - contrib(a, 'carbs')),
      ], 'carbs');
      else if (x.fat > C.fatMax) moved = shrinkKeepingProtein(byRole(['condimento', 'frutta-secca', 'topping', 'latticino', 'proteine']).sort((a, b) => contrib(b, 'fat') - contrib(a, 'fat')), 'fat');
      else if (x.salt > C.saltMax) moved = shrinkKeepingProtein(byRole(['carbo', 'carbo-colazione', 'proteine', 'latticino', 'topping', 'condimento', 'frutta-secca']).filter((it) => contrib(it, 'salt') > 0.05).sort((a, b) => contrib(b, 'salt') - contrib(a, 'salt')), 'salt');
      else if (x.protein < PT) {
        moved = byRole(['proteine', 'latticino']).sort((a, b) => density(b) - density(a)).some((it) => growFits(it));
        if (!moved) {
          // make room (fats, fruit, then carbs) and keep it only if protein can grow into it
          const rooms = [
            byRole(['condimento', 'frutta-secca', 'topping']).sort((a, b) => contrib(b, 'fat') - contrib(a, 'fat')),
            byRole(['frutta']).sort((a, b) => contrib(b, 'kcal') - contrib(a, 'kcal')),
            byRole(['carbo', 'carbo-colazione']).sort((a, b) => contrib(b, 'kcal') - contrib(a, 'kcal')),
          ];
          for (const room of rooms) {
            for (const it of room) {
              if (!nudge(it, -1, foodsById)) continue;
              if (byRole(['proteine', 'latticino']).sort((a, b) => density(b) - density(a)).some((p) => growFits(p))) { moved = true; break; }
              nudge(it, 1, foodsById);
            }
            if (moved) break;
          }
        }
      } else if (x.kcal < lo) {
        const k0 = x.kcal;
        refill();
        moved = tot().kcal > k0;
      }
      if (!moved) break;
      if (tot().kcal < lo) refill();
    }
  }
}

// ---------- choosing foods ----------
function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rotation(list, n, rng) {
  if (!list.length) return Array(n).fill(null);
  const out = [];
  let pool = [];
  while (out.length < n) {
    if (!pool.length) pool = shuffle(list, rng);
    out.push(pool.shift());
  }
  return out;
}

// 14 main protein picks (pranzo/cena of 7 days) with variety rules.
function scheduleProteins(foods, rng) {
  const mains = foods.filter((f) => has(f, 'proteine'));
  if (!mains.length) return Array(14).fill(null);
  const cap = Math.max(2, Math.ceil(14 / mains.length));
  const counts = new Map(mains.map((f) => [f.id, 0]));
  const picks = [];
  const take = (f) => { picks.push(f); counts.set(f.id, counts.get(f.id) + 1); };
  const legumes = shuffle(mains.filter((f) => f.group === 'legumi'), rng);
  const fish = shuffle(mains.filter((f) => f.group === 'pesce'), rng);
  for (let i = 0; i < 2 && legumes.length; i++) take(legumes[i % legumes.length]);
  for (let i = 0; i < 2 && fish.length; i++) take(fish[i % fish.length]);
  while (picks.length < 14) {
    const avail = mains.filter((f) => counts.get(f.id) < cap);
    const min = Math.min(...avail.map((f) => counts.get(f.id)));
    const least = shuffle(avail.filter((f) => counts.get(f.id) === min), rng);
    take(least[0]);
  }
  // order into days with no same food at lunch and dinner
  for (let attempt = 0; attempt < 200; attempt++) {
    const order = shuffle(picks, rng);
    let ok = true;
    for (let d = 0; d < 7; d++) {
      const a = order[2 * d], b = order[2 * d + 1];
      if ((mains.length > 1 && a.id === b.id) || (legumes.length && mains.length > legumes.length && a.group === 'legumi' && b.group === 'legumi')) { ok = false; break; }
    }
    if (ok) return order;
  }
  return picks;
}

function pickDifferent(list, avoidId, rng) {
  const other = list.filter((f) => f.id !== avoidId);
  const src = other.length ? other : list;
  return src.length ? src[Math.floor(rng() * src.length)] : null;
}

function buildDayMeals(choice) {
  const mk = (role, food) => (food ? { foodId: food.id, role, grams: 0 } : null);
  const meals = {
    colazione: [mk('latticino', choice.latticino), mk('carbo-colazione', choice.carboColazione), mk('frutta', choice.fruit1)],
    pranzo: [mk('carbo', choice.carboPranzo), mk('proteine', choice.protPranzo), mk('verdura', choice.veg1), mk('condimento', choice.oil), mk('topping', choice.topping)],
    spuntini: [mk('frutta', choice.fruit2), mk(choice.snack && has(choice.snack, 'latticino') ? 'latticino' : 'frutta-secca', choice.snack)],
    cena: [mk('proteine', choice.protCena), mk('verdura', choice.veg2), mk('carbo', choice.carboCena), mk('condimento', choice.oil)],
  };
  for (const m of MEALS) meals[m] = meals[m].filter(Boolean);
  return meals;
}

function resolve(day, targets, foodsById) {
  for (const m of MEALS) solveMeal(day.meals[m], m, targets, foodsById);
  return correctDay(day, targets, foodsById);
}

function solveDay(day, targets, foodsById) {
  let r = resolve(day, targets, foodsById);
  r = swapForCaps(day, targets, foodsById, r);
  const liked = [...foodsById.values()];
  const dens = (f) => f.protein / Math.max(f.kcal, 1);
  const tooHeavy = () => !r.proteinOk || (!r.kcalOk && dayTotals(day, foodsById).kcal > targets.target);

  // Repair 1: the most protein-dense liked dairy at breakfast and as snack.
  if (tooHeavy()) {
    const best = liked.filter((f) => has(f, 'latticino')).sort((a, b) => dens(b) - dens(a))[0];
    let changed = false;
    if (best) for (const m of ['colazione', 'spuntini']) for (const it of day.meals[m]) {
      if ((it.role === 'latticino' || it.role === 'frutta-secca') && it.foodId !== best.id) { it.foodId = best.id; it.role = 'latticino'; changed = true; }
    }
    if (changed) r = resolve(day, targets, foodsById);
  }
  // Repair 2: swap the least dense main protein for a denser liked one.
  for (let k = 0; k < 2 && tooHeavy(); k++) {
    const mains = ['pranzo', 'cena'].flatMap((m) => day.meals[m].filter((it) => it.role === 'proteine'));
    const used = new Set(mains.map((it) => it.foodId));
    const low = mains.sort((a, b) => dens(foodsById.get(a.foodId)) - dens(foodsById.get(b.foodId)))[0];
    const better = liked.filter((f) => has(f, 'proteine') && !used.has(f.id)).sort((a, b) => dens(b) - dens(a))[0];
    if (!low || !better || dens(better) <= dens(foodsById.get(low.foodId))) break;
    low.foodId = better.id;
    r = resolve(day, targets, foodsById);
  }
  // Repair 3: not enough food for a high target: add sides.
  const extras = [
    () => { const pane = liked.filter((f) => has(f, 'carbo') && /pane/.test(f.id)); const cur = day.meals.pranzo.find((i) => i.role === 'carbo')?.foodId; const f = pane.find((x) => x.id !== cur) || liked.find((x) => has(x, 'carbo') && x.id !== cur); return f && ['pranzo', { foodId: f.id, role: 'carbo', grams: f.min }]; },
    () => { const f = liked.find((x) => has(x, 'frutta-secca')); return f && ['spuntini', { foodId: f.id, role: 'frutta-secca', grams: f.min }]; },
    () => { const f = liked.find((x) => has(x, 'carbo-colazione')); return f && ['spuntini', { foodId: f.id, role: 'carbo-colazione', grams: f.min }]; },
    () => { const f = liked.find((x) => has(x, 'frutta-secca')); return f && ['colazione', { foodId: f.id, role: 'frutta-secca', grams: f.min }]; },
    () => { const cur = day.meals.cena.find((i) => i.role === 'carbo')?.foodId; const f = liked.find((x) => has(x, 'carbo') && /pane/.test(x.id) && x.id !== cur) || liked.find((x) => has(x, 'carbo') && x.id !== cur); return f && ['cena', { foodId: f.id, role: 'carbo', grams: f.min }]; },
  ];
  for (const make of extras) {
    if (r.kcalOk || dayTotals(day, foodsById).kcal > targets.target) break;
    const add = make();
    if (!add) continue;
    const [meal, item] = add;
    if (day.meals[meal].some((i) => i.foodId === item.foodId)) continue;
    day.meals[meal].push(item);
    r = correctDay(day, targets, foodsById);
  }
  if (!r.limitsOk) r = swapForCaps(day, targets, foodsById, r);
  return r;
}

// Swap the food that brings the most salt (or fat) for a liked food of the same role with much less of it.
function swapForCaps(day, targets, foodsById, r, movable = MEALS) {
  const C = capsOf(targets);
  const liked = [...foodsById.values()];
  const keep = () => JSON.parse(JSON.stringify(day.meals));
  for (let k = 0; k < 4 && !r.limitsOk; k++) {
    const t = dayTotals(day, foodsById);
    const key = t.salt > C.saltMax ? 'salt' : t.fat > C.fatMax ? 'fat' : null;
    if (!key) break;
    const used = new Set(allItems(day).map(({ it }) => it.foodId));
    const cands = allItems(day).filter(({ it, meal }) => movable.includes(meal) && it.role !== 'condimento')
      .map(({ it, meal }) => ({ meal, idx: day.meals[meal].indexOf(it), v: valuesFor(foodsById.get(it.foodId), it.grams)[key] }))
      .sort((a, b) => b.v - a.v);
    let swapped = false;
    for (const { meal, idx } of cands) {
      const it = day.meals[meal][idx];
      const f = foodsById.get(it.foodId);
      const alt = liked.filter((x) => has(x, it.role) && x.id !== f.id && (x[key] || 0) < (f[key] || 0) / 2)
        .sort((a, b) => (used.has(a.id) - used.has(b.id)) || ((a[key] || 0) - (b[key] || 0)))[0];
      if (!alt) continue;
      // try the swap; undo it if the day loses the protein it had
      const saved = keep();
      it.foodId = alt.id;
      for (const m of movable) solveMeal(day.meals[m], m, targets, foodsById);
      const r2 = correctDay(day, targets, foodsById, movable);
      if (r.proteinOk && !r2.proteinOk) { day.meals = saved; continue; }
      r = r2;
      swapped = true;
      break;
    }
    if (!swapped) break;
  }
  return r;
}

export function buildWeek(targets, likedFoods, startKey, rng = Math.random, previous = null) {
  const foodsById = new Map(likedFoods.map((f) => [f.id, f]));
  const byRole = (r) => likedFoods.filter((f) => has(f, r));
  const proteins = scheduleProteins(likedFoods, rng);
  const carbs = byRole('carbo');
  const carbColaz = byRole('carbo-colazione').length ? byRole('carbo-colazione') : [];
  const latt = byRole('latticino');
  const veg = byRole('verdura');
  const fruit = byRole('frutta');
  const snacks = [...latt, ...byRole('frutta-secca')];
  const oil = byRole('condimento').find((f) => f.id === 'olio-evo') || byRole('condimento')[0] || null;
  const topping = byRole('topping')[0] || null;

  const vegRot = rotation(veg, 14, rng);
  const fruitRot = rotation(fruit, 14, rng);
  const lattRot = rotation(latt, 7, rng);
  const ccRot = rotation(carbColaz, 7, rng);
  const snackRot = rotation(snacks, 7, rng);
  const carbRot = rotation(carbs, 7, rng);

  const problems = new Set();
  const days = [];
  for (let d = 0; d < 7; d++) {
    const carboPranzo = carbRot[d];
    const carboCena = pickDifferent(carbs, carboPranzo?.id, rng);
    const day = {
      date: addDays(startKey, d),
      meals: buildDayMeals({
        latticino: lattRot[d], carboColazione: ccRot[d], fruit1: fruitRot[2 * d],
        carboPranzo, protPranzo: proteins[2 * d], veg1: vegRot[2 * d], oil, topping: d % 2 === 0 ? topping : null,
        fruit2: fruitRot[2 * d + 1] && fruitRot[2 * d + 1].id === fruitRot[2 * d]?.id && fruit.length > 1 ? fruit.find((f) => f.id !== fruitRot[2 * d].id) : fruitRot[2 * d + 1],
        snack: snackRot[d],
        protCena: proteins[2 * d + 1], veg2: vegRot[2 * d + 1] && vegRot[2 * d + 1].id === vegRot[2 * d]?.id && veg.length > 1 ? veg.find((f) => f.id !== vegRot[2 * d].id) : vegRot[2 * d + 1], carboCena,
      }),
      eaten: {},
    };
    const r = solveDay(day, targets, foodsById);
    if (!r.proteinOk) problems.add(PROBLEM_PROTEIN);
    if (!r.kcalOk) problems.add(PROBLEM_KCAL);
    if (!r.limitsOk) problems.add(PROBLEM_LIMITS);
    days.push(day);
  }
  return { week: { start: startKey, number: previous ? previous.number + 1 : 1, days }, problems: [...problems] };
}

// ---------- editing ----------
const clone = (x) => JSON.parse(JSON.stringify(x));

export function swapItem(week, date, meal, index, newFoodId, targets, foodsById) {
  const w = clone(week);
  const day = w.days.find((d) => d.date === date);
  if (!day) return w;
  day.meals[meal][index].foodId = newFoodId;
  solveDay(day, targets, foodsById);
  return w;
}

// Re-solve grams for the days from `fromDate` on (e.g. after a profile change).
export function resolveWeek(week, targets, foodsById, fromDate) {
  const w = clone(week);
  for (const d of w.days) if (d.date >= fromDate) solveDay(d, targets, foodsById);
  return w;
}

export function proposeVariations(week, likedFoods, targets, rng = Math.random) {
  const foodsById = new Map(likedFoods.map((f) => [f.id, f]));
  const next = clone(week);
  next.number = week.number + 1;
  next.start = addDays(week.start, 7);
  next.days.forEach((d, i) => { d.date = addDays(week.start, 7 + i); d.eaten = {}; });

  const usage = new Map();
  for (const d of week.days) for (const m of MEALS) for (const it of d.meals[m]) usage.set(it.foodId, (usage.get(it.foodId) || 0) + 1);

  // candidate slots: prefer pranzo/cena main protein and carbs, then breakfast and snacks
  const slots = [];
  next.days.forEach((d, di) => {
    for (const m of MEALS) d.meals[m].forEach((it, idx) => {
      if (VARIABLE_ROLES.includes(it.role)) slots.push({ di, meal: m, idx, role: it.role, weight: (m === 'pranzo' || m === 'cena') ? 2 : 1 });
    });
  });
  const ordered = shuffle(slots, rng).sort((a, b) => b.weight - a.weight);
  const wanted = 6;
  const usedDays = new Map();
  const variations = [];
  for (const s of ordered) {
    if (variations.length >= wanted) break;
    if ((usedDays.get(s.di) || 0) >= 1 && variations.length < 7) continue; // spread over the week
    const day = next.days[s.di];
    const item = day.meals[s.meal][s.idx];
    const otherMain = s.role === 'proteine' ? MEALS.flatMap((m) => day.meals[m]).filter((it) => it.role === 'proteine' && it !== item).map((it) => it.foodId) : [];
    const cands = likedFoods.filter((f) => has(f, s.role) && f.id !== item.foodId && !otherMain.includes(f.id) && (s.role !== 'latticino' || true));
    if (!cands.length) continue;
    const min = Math.min(...cands.map((f) => usage.get(f.id) || 0));
    const least = shuffle(cands.filter((f) => (usage.get(f.id) || 0) === min), rng);
    const to = least[0];
    const from = item.foodId;
    item.foodId = to.id;
    usage.set(to.id, (usage.get(to.id) || 0) + 1);
    usedDays.set(s.di, (usedDays.get(s.di) || 0) + 1);
    variations.push({ id: `v${variations.length + 1}`, date: day.date, meal: s.meal, index: s.idx, role: s.role, fromFoodId: from, toFoodId: to.id, grams: 0, accepted: true });
  }
  for (const d of next.days) solveDay(d, targets, foodsById);
  for (const v of variations) {
    const d = next.days.find((x) => x.date === v.date);
    v.grams = d.meals[v.meal][v.index].grams;
  }
  return { next, variations };
}

export function applyVariations(next, variations, targets, foodsById) {
  const w = clone(next);
  const touched = new Set();
  for (const v of variations) {
    if (v.accepted) continue;
    const d = w.days.find((x) => x.date === v.date);
    if (!d) continue;
    d.meals[v.meal][v.index].foodId = v.fromFoodId;
    touched.add(d);
  }
  for (const d of touched) solveDay(d, targets, foodsById);
  return w;
}

// ---------- meal variants ----------
// Up to n other versions of one meal: different liked foods of the same roles, with grams
// solved so the whole day keeps 95–100% kcal, the protein goal (when the day reached it) and the caps.
// Only this meal's items change; the other meals keep their grams.
export function mealVariants(week, date, meal, likedFoods, targets, rng = Math.random, n = 3) {
  const day = week.days.find((d) => d.date === date);
  if (!day || !day.meals[meal]?.length) return [];
  const foodsById = new Map(likedFoods.map((f) => [f.id, f]));
  for (const d of week.days) for (const m of MEALS) for (const it of d.meals[m] || []) if (!foodsById.has(it.foodId)) return [];
  const T = targets.target;
  const PT = targets.protein;
  const C = capsOf(targets);
  const sig = (items) => items.map((i) => i.foodId).sort().join();
  const seen = new Set([sig(day.meals[meal])]);
  const start = dayTotals(day, foodsById);
  const needProtein = start.protein >= PT;
  const otherMeals = MEALS.filter((m) => m !== meal);
  const otherMain = otherMeals.flatMap((m) => day.meals[m]).filter((it) => it.role === 'proteine').map((it) => it.foodId);
  const byRole = (role) => likedFoods.filter((f) => has(f, role));
  const out = [];

  for (let attempt = 0; attempt < 40 && out.length < n; attempt++) {
    const d = clone(day);
    const items = d.meals[meal];
    // draw a different liked food for each item (keeping the role), at least one must change
    let changed = 0;
    for (const it of items) {
      const pool = byRole(it.role).filter((f) => !(it.role === 'proteine' && otherMain.includes(f.id)) && !items.some((o) => o !== it && o.foodId === f.id));
      if (!pool.length) continue;
      const pick = pool[Math.floor(rng() * pool.length)];
      if (pick.id !== it.foodId) changed++;
      it.foodId = pick.id;
    }
    if (!changed || seen.has(sig(items))) continue;
    // budget for this meal = what the day can still take after the other meals
    const rest = sumValues(otherMeals.flatMap((m) => d.meals[m].map((it) => valuesFor(foodsById.get(it.foodId), it.grams))));
    solveMeal(items, meal, targets, foodsById, { kcal: 0.975 * T - rest.kcal, protein: Math.max(0, PT - rest.protein) });
    correctDay(d, targets, foodsById, [meal]);
    const t = dayTotals(d, foodsById);
    if (t.kcal > T || t.kcal < 0.95 * T) continue;
    if (needProtein && t.protein < PT) continue;
    if (!withinCaps(t, C)) continue;
    const s = sig(items);
    if (seen.has(s)) continue;
    seen.add(s);
    const v = sumValues(items.map((it) => valuesFor(foodsById.get(it.foodId), it.grams)));
    out.push({ items, kcal: v.kcal, protein: v.protein, dayKcal: t.kcal, dayPct: Math.round((t.kcal / T) * 100) });
  }
  return out;
}

export function applyMealVariant(week, date, meal, items) {
  const w = clone(week);
  const day = w.days.find((d) => d.date === date);
  if (day) day.meals[meal] = clone(items);
  return w;
}
