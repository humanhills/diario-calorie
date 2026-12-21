// "Piano": likes picker, the week, swaps and the weekly variations.
import { store, commit, navigate, rerender, toast, openSheet, sheetLayout } from './app.js';
import { h, icon, ruler, topbar, mealIcon, put } from './components.js';
import { entryTime } from './add.js';
import { GROUPS } from '../data/foods.js';
import { buildWeek, checkLikes, dayTotals, swapItem, proposeVariations, applyVariations, resolveWeek, mealVariants, applyMealVariant } from '../lib/planner.js';
import { computeNeeds, dayLimits } from '../lib/needs.js';
import { valuesFor } from '../lib/nutrition.js';
import { addEntry, newId } from '../lib/store.js';
import { dayKey, addDays, daysBetween, keyToDate, fmtInt, fmtNum, fmtDec, weekdayLetter, fmtDayShort, MEALS, MEAL_LABEL } from '../lib/format.js';

const DISCLAIMER = 'Questo piano è un esempio costruito con regole generali e non sostituisce un nutrizionista, soprattutto in caso di patologie, gravidanza o terapie.';
const PLAN_ROLES = ['carbo', 'carbo-colazione', 'proteine', 'latticino', 'verdura', 'frutta', 'condimento', 'frutta-secca', 'topping'];
const ui = { selected: null, proposal: null };

export function render(root, params) {
  if (params === 'cibi' || (!store.state.plan && params !== 'variazioni')) {
    if (params === 'cibi' || store.state.likes.length) return renderLikes(root);
    return renderEmpty(root);
  }
  if (params === 'variazioni') return renderVariations(root);
  return renderPlan(root);
}

// ---------- helpers ----------
export function planTargets() {
  const n = computeNeeds(store.state.profile, dayKey());
  return { ...dayLimits(n), target: n.target, protein: n.protein };
}
const MEAL_FOR = { colazione: 'la colazione', pranzo: 'il pranzo', spuntini: 'gli spuntini', cena: 'la cena' };
const DIET_TAG = { vegano: 'Vegano', vegetariano: 'Vegetariano' };
const isPlanFood = (f) => f.roles?.some((r) => PLAN_ROLES.includes(r));
export function likedFoods() {
  return store.state.likes.map((id) => store.food(id)).filter((f) => f && isPlanFood(f));
}
// Liked foods plus any food the current plan still uses.
function planFoodsMap(week = store.state.plan) {
  const m = new Map(likedFoods().map((f) => [f.id, f]));
  for (const d of week?.days || []) for (const meal of MEALS) for (const it of d.meals[meal]) {
    if (!m.has(it.foodId)) { const f = store.food(it.foodId); if (f) m.set(f.id, f); }
  }
  return m;
}
const shortName = (name) => name.replace(/,\s*(crud[oa]|secch[ie]|sgocciolat[oa]|al naturale)$/i, '');
const rangeText = (start) => {
  const a = keyToDate(start);
  const b = keyToDate(addDays(start, 6));
  const mon = (d) => d.toLocaleDateString('it-IT', { month: 'long' });
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${mon(b)}` : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`;
};

// Called after a profile change: re-solve the days from today with the new targets.
export function refreshPlanTargets() {
  const plan = store.state.plan;
  if (!plan) return;
  const w = resolveWeek(plan, planTargets(), planFoodsMap(plan), dayKey());
  commit((s) => { s.plan = w; });
}

// ---------- empty state ----------
function renderEmpty(root) {
  put(root, 
    topbar('Piano', { left: true }),
    h('div', { class: 'panel pad stack', style: { marginTop: '8px', padding: '22px 18px' } },
      h('h2', { style: { fontSize: '20px', fontWeight: '700' } }, 'Crea il tuo piano settimanale'),
      h('p', { class: 'lede' }, 'Scegli i cibi che ti piacciono: preparo 7 giorni di pasti con le dosi giuste per le tue calorie e le tue proteine.'),
      h('button', { class: 'btn', type: 'button', onclick: () => navigate('piano', 'cibi') }, 'Scegli i cibi')),
    h('p', { class: 'note', style: { marginTop: '16px' } }, DISCLAIMER));
}

// ---------- likes picker ----------
const NEEDS = {
  proteine: { n: 3, text: (k) => (k === 1 ? '1 fonte di proteine' : `${k} fonti di proteine`), count: (fs) => fs.filter((f) => f.roles.includes('proteine') || (f.roles.includes('latticino') && f.protein >= 8)).length },
  carbo: { n: 2, text: (k) => (k === 1 ? '1 carboidrato' : `${k} carboidrati`), count: (fs) => fs.filter((f) => f.roles.includes('carbo') || f.roles.includes('carbo-colazione')).length },
  verdura: { n: 3, text: (k) => (k === 1 ? '1 verdura' : `${k} verdure`), count: (fs) => fs.filter((f) => f.roles.includes('verdura')).length },
  frutta: { n: 2, text: (k) => (k === 1 ? '1 frutto' : `${k} frutti`), count: (fs) => fs.filter((f) => f.roles.includes('frutta')).length },
};

const LIKE_DIETS = [
  { value: 'tutti', label: 'Tutti' },
  { value: 'vegetariani', label: 'Vegetariani' },
  { value: 'vegani', label: 'Vegani' },
];
let likesDiet = 'tutti';

function renderLikes(root) {
  const chosen = new Set(store.state.likes);
  const foods = store.allFoods().filter(isPlanFood);
  const status = h('p', { class: 'small', style: { display: 'flex', gap: '6px', alignItems: 'flex-start', lineHeight: '1.45', marginBottom: '10px' }, 'aria-live': 'polite' });
  const go = h('button', { class: 'btn', type: 'button' });
  const editing = !!store.state.plan;

  put(root, 
    topbar('Cosa ti piace?', { back: () => (editing ? navigate('piano') : history.back()) }),
    h('p', { class: 'small muted', style: { lineHeight: '1.45' } }, 'Tocca i cibi che mangi volentieri. Il piano userà solo questi.'));
  const groupsEl = h('div');
  const dietChips = LIKE_DIETS.map((d) => h('button', { class: 'chip', type: 'button', 'data-diet': d.value, 'aria-pressed': String(likesDiet === d.value), onclick: () => {
    likesDiet = d.value;
    for (const c of dietChips) c.setAttribute('aria-pressed', String(c.dataset.diet === likesDiet));
    fillGroups();
  } }, d.label));
  put(root, h('div', { class: 'chips', role: 'group', 'aria-label': 'Mostra', style: { marginTop: '12px' } }, dietChips), groupsEl);
  fillGroups();
  function fillGroups() {
    groupsEl.replaceChildren();
    const shown = foods.filter((f) => likesDiet === 'tutti' || f.diet === 'vegano' || (likesDiet === 'vegetariani' && f.diet === 'vegetariano'));
    for (const g of GROUPS) {
      const list = shown.filter((f) => f.group === g.id).sort((a, b) => a.name.localeCompare(b.name, 'it'));
      if (!list.length) continue;
      put(groupsEl, h('p', { class: 'grp' }, g.label), h('div', { class: 'chips' }, list.map((f) => {
        const c = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(chosen.has(f.id)) }, shortName(f.name));
        c.addEventListener('click', () => {
          if (chosen.has(f.id)) chosen.delete(f.id); else chosen.add(f.id);
          c.setAttribute('aria-pressed', String(chosen.has(f.id)));
          update();
        });
        return c;
      })));
    }
  }
  put(root, h('p', { class: 'note', style: { marginTop: '18px' } }, DISCLAIMER));
  put(root, h('div', { class: 'actions', style: { flexDirection: 'column', background: 'linear-gradient(transparent, var(--bg) 22%)', paddingTop: '22px', bottom: 'calc(var(--tabbar-h) + var(--safe-b))', paddingBottom: '12px' } }, status, go));
  root.style.paddingBottom = 'calc(var(--tabbar-h) + var(--safe-b) + 150px)';

  function update() {
    const liked = [...chosen].map((id) => store.food(id)).filter(Boolean);
    const check = checkLikes(liked);
    if (check.ok) {
      status.replaceChildren(icon('check', 'ok-text'), h('span', { class: 'ok-text', style: { fontWeight: '600' } }, 'Hai scelto abbastanza cibi per ogni gruppo'));
    } else {
      const parts = check.missing.map((k) => NEEDS[k].text(NEEDS[k].n - NEEDS[k].count(liked)));
      status.replaceChildren(h('span', null, 'Per creare il piano scegli ancora: ', h('b', null, parts.join(', ')), '.'));
    }
    go.disabled = !check.ok;
    go.textContent = `${editing ? 'Aggiorna il piano' : 'Crea il piano'} · ${chosen.size} cibi`;
  }
  go.addEventListener('click', () => {
    const likes = [...chosen];
    commit((s) => { s.likes = likes; });
    const old = store.state.plan;
    const { week, problems } = buildWeek(planTargets(), likedFoods(), dayKey(), Math.random);
    if (old) week.number = old.number;
    commit((s) => { s.plan = week; s.planProblems = problems; });
    ui.selected = dayKey();
    navigate('piano');
  });
  update();
}

// ---------- the week ----------
function renderPlan(root) {
  const plan = store.state.plan;
  const today = dayKey();
  const last = addDays(plan.start, 6);
  const foods = planFoodsMap(plan);
  const t = planTargets();
  if (!plan.days.some((d) => d.date === ui.selected)) ui.selected = plan.days.some((d) => d.date === today) ? today : plan.days[0].date;
  const day = plan.days.find((d) => d.date === ui.selected);

  put(root, 
    topbar('Piano', { left: true, right: h('button', { class: 'link small', type: 'button', onclick: () => { ui.proposal = null; navigate('piano', 'variazioni'); } }, 'Nuova settimana') }),
    h('p', { class: 'small muted', style: { marginTop: '-4px' } }, `Settimana ${plan.number} · ${rangeText(plan.start)}`));

  if (today > last) {
    put(root, h('div', { class: 'banner' }, h('div', { class: 'grow' }, h('b', null, 'La settimana è finita. '), 'Ti propongo qualche cambio per la prossima.'),
      h('button', { class: 'mini solid', type: 'button', onclick: () => { ui.proposal = null; navigate('piano', 'variazioni'); } }, 'Vedi')));
  }
  for (const p of store.state.planProblems || []) put(root, h('div', { class: 'banner warn' }, h('div', { class: 'grow' }, p, ' ', h('a', { class: 'link', href: '#/piano/cibi' }, 'Modifica cibi'))));

  put(root, h('div', { class: 'week num', role: 'group', 'aria-label': 'Giorni della settimana' }, plan.days.map((d) => h('button', {
    type: 'button', class: d.date === today ? 'today' : null, 'aria-pressed': String(d.date === ui.selected), 'aria-label': fmtDayShort(d.date),
    onclick: () => { ui.selected = d.date; rerender(); },
  }, weekdayLetter(d.date), h('b', null, String(keyToDate(d.date).getDate()))))));

  const tot = dayTotals(day, foods);
  const mealK = Object.fromEntries(MEALS.map((m) => [m, dayTotals({ meals: { [m]: day.meals[m] } }, foods).kcal]));
  const pOk = tot.protein >= t.protein;
  const cap = (label, v, max, fmt) => h('span', { class: v > max ? 'over' : null }, `${label} ${fmt(v)}/${fmt(max)}`);
  put(root, h('div', { class: 'panel dsum' },
    h('div', { class: 't num' },
      h('span', null, h('b', null, fmtInt(tot.kcal)), ` di ${fmtInt(t.target)} kcal`),
      h('span', { class: 'pok', style: pOk ? null : { color: 'var(--over)' } }, pOk ? icon('check') : null, `Proteine ${fmtInt(tot.protein)} / ${fmtInt(t.protein)} g`)),
    ruler(MEALS.map((m) => ({ meal: m, kcal: mealK[m] })), t.target, { thin: true }),
    h('div', { class: 'caps xs num' },
      cap('Carb.', tot.carbs, t.carbsMax, fmtInt),
      cap('Grassi', tot.fat, t.fatMax, fmtInt),
      cap('Sale', tot.salt, t.saltMax, (x) => (Number.isInteger(x) ? String(x) : fmtDec(x))))));

  const meals = h('div', { class: 'stag' });
  for (const meal of MEALS) {
    const items = day.meals[meal];
    const panel = h('section', { class: 'card pmeal', 'aria-label': MEAL_LABEL[meal] },
      h('div', { class: 'meal-h' }, mealIcon(meal), h('span', { class: 'ttl' }, MEAL_LABEL[meal]), h('span', { class: 'k num' }, `${fmtInt(mealK[meal])} kcal`)));
    const list = h('div', { class: 'items' });
    items.forEach((it, index) => {
      const f = foods.get(it.foodId);
      list.append(h('button', { class: 'item', type: 'button', 'aria-label': `Sostituisci ${f ? f.name : 'alimento'}`, onclick: () => openSwap(day.date, meal, index) },
        h('span', { class: 'nm' }, f ? f.name : 'Alimento eliminato'), h('span', { class: 'k num' }, `${fmtNum(it.grams)} g`)));
    });
    const eaten = !!day.eaten?.[meal];
    const future = day.date > today;
    const eat = eaten
      ? h('button', { class: 'eat done', type: 'button', disabled: true }, icon('check'), 'Nel diario')
      : h('button', { class: 'eat', type: 'button', onclick: () => markEaten(day.date, meal) }, icon(future ? 'plus' : 'check'), future ? 'Aggiungi a oggi' : 'L\u2019ho mangiato');
    const vars = h('button', { class: 'var', type: 'button', onclick: () => openVariants(day.date, meal) }, icon('shuffle'), 'Varianti');
    panel.append(list, h('div', { class: 'pacts' }, eat, vars));
    meals.append(panel);
  }
  put(root, meals);

  put(root, 
    h('p', { class: 'center', style: { marginTop: '18px' } }, h('a', { class: 'link', href: '#/piano/cibi' }, 'Modifica cibi')),
    h('p', { class: 'note', style: { marginTop: '14px' } }, DISCLAIMER));
}

// Copies a planned meal into the diary: on its own day, or today for a future day.
function markEaten(date, meal) {
  const plan = store.state.plan;
  const day = plan.days.find((d) => d.date === date);
  const foods = planFoodsMap(plan);
  const today = dayKey();
  const into = date > today ? today : date;
  commit((s) => {
    for (const it of day.meals[meal]) {
      const f = foods.get(it.foodId);
      if (!f) continue;
      addEntry(s, { id: newId('e'), foodId: f.id, name: f.name, grams: it.grams, ...valuesFor(f, it.grams), meal, at: entryTime(into, meal) });
    }
    const d = s.plan.days.find((x) => x.date === date);
    d.eaten = { ...(d.eaten || {}), [meal]: true };
  });
  toast(into === today && date !== today ? `${MEAL_LABEL[meal]} aggiunta a oggi` : `${MEAL_LABEL[meal]} nel diario`);
  rerender();
}

// ---------- meal variants ----------
function itemsLine(items, foods, bold) {
  const out = [];
  items.forEach((it, i) => {
    if (i) out.push(' \u00b7 ');
    const n = shortName(foods.get(it.foodId)?.name || '\u2014');
    out.push(bold ? h('b', null, n) : n, ` ${fmtNum(it.grams)} g`);
  });
  return out;
}

function variantName(items, foods) {
  const main = ['proteine', 'carbo', 'carbo-colazione', 'latticino', 'frutta']
    .map((r) => items.find((it) => it.role === r)).filter(Boolean);
  const names = [...new Set(main.map((it) => shortName(foods.get(it.foodId)?.name || '')))].filter(Boolean).slice(0, 2);
  if (!names.length) return 'Variante';
  const s = names.map((n, i) => (i ? n.toLowerCase() : n)).join(' e ');
  return s;
}

function dietOf(items, foods) {
  const ds = items.map((it) => foods.get(it.foodId)?.diet);
  if (ds.every((d) => d === 'vegano')) return 'vegano';
  if (ds.every((d) => d === 'vegano' || d === 'vegetariano')) return 'vegetariano';
  return null;
}

function openVariants(date, meal) {
  openSheet((sheet, close) => {
    const { head, body, foot } = sheetLayout(sheet, close, '');
    const h2 = head.querySelector('h2');
    h2.replaceChildren('Varianti per ', h('em', null, MEAL_FOR[meal]));
    const wd = keyToDate(date).toLocaleDateString('it-IT', { weekday: 'long' });
    const wrap = h('div', { class: 'grow' });
    h2.replaceWith(wrap);
    wrap.append(h2, h('p', { class: 'sheet-sub' }, `${wd.charAt(0).toUpperCase()}${wd.slice(1)}: la giornata resta tra 95 e 100%`));
    const more = h('button', { class: 'btn ghost', type: 'button' }, icon('shuffle'), 'Altre varianti');
    foot.append(more);
    more.addEventListener('click', draw);

    function draw() {
      const plan = store.state.plan;
      const day = plan.days.find((d) => d.date === date);
      const foods = planFoodsMap(plan);
      const t = planTargets();
      const eaten = !!day.eaten?.[meal];
      const cur = sumItems(day.meals[meal], foods);
      const list = mealVariants(plan, date, meal, [...foods.values()], t, Math.random, 3);
      const cards = [h('div', { class: 'variant current' },
        h('div', { class: 'vh' }, h('b', null, 'Attuale'), h('span', { class: 'xs muted num' }, `${fmtInt(cur.kcal)} kcal \u00b7 ${fmtInt(cur.protein)} g prot.`)),
        h('div', { class: 'vi' }, itemsLine(day.meals[meal], foods, false)))];
      if (eaten) cards.push(h('p', { class: 'note', style: { margin: '4px 2px 10px' } }, 'Questo pasto è già nel diario: le varianti si possono guardare ma non usare.'));
      for (const v of list) {
        const diet = dietOf(v.items, foods);
        const use = h('button', { class: 'use', type: 'button', disabled: eaten }, 'Usa questa');
        use.addEventListener('click', () => {
          commit((s) => { s.plan = applyMealVariant(s.plan, date, meal, v.items); });
          toast(`${MEAL_LABEL[meal]} cambiata`);
          close();
          rerender();
        });
        cards.push(h('div', { class: 'variant' },
          h('div', { class: 'vh' }, h('b', null, variantName(v.items, foods)), diet ? h('span', { class: 'vg' }, icon('leaf'), DIET_TAG[diet]) : null),
          h('div', { class: 'vi' }, itemsLine(v.items, foods, true)),
          h('div', { class: 'vf' }, h('span', { class: 'stats num' }, h('span', null, `${fmtInt(v.kcal)} kcal`), h('span', { class: 'p' }, `${fmtInt(v.protein)} g prot.`), h('span', { class: 'muted' }, `${v.dayPct}%`)), use)));
      }
      if (!list.length) {
        cards.push(h('p', { class: 'note', style: { margin: '8px 2px' } }, 'Con i cibi che ti piacciono non trovo altre combinazioni che restino nelle tue calorie e nei tuoi limiti. ',
          h('a', { class: 'link', href: '#/piano/cibi', onclick: close }, 'Aggiungi altri cibi')));
      }
      body.replaceChildren(...cards);
      body.scrollTop = 0;
    }
    draw();
  }, { label: `Varianti per ${MEAL_FOR[meal]}` });
}

function sumItems(items, foods) {
  let kcal = 0;
  let protein = 0;
  for (const it of items) {
    const f = foods.get(it.foodId);
    if (!f) continue;
    const v = valuesFor(f, it.grams);
    kcal += v.kcal;
    protein += v.protein;
  }
  return { kcal, protein };
}

function openSwap(date, meal, index) {
  const plan = store.state.plan;
  const foods = planFoodsMap(plan);
  const t = planTargets();
  const day = plan.days.find((d) => d.date === date);
  const item = day.meals[meal][index];
  const current = foods.get(item.foodId);
  const cands = likedFoods().filter((f) => f.id !== item.foodId && f.roles.includes(item.role));
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, current ? `Al posto di ${shortName(current.name)}` : 'Sostituisci');
    foot.remove();
    if (!cands.length) {
      body.append(h('p', { class: 'lede' }, 'Tra i cibi che ti piacciono non ce ne sono altri dello stesso tipo. ', h('a', { class: 'link', href: '#/piano/cibi' }, 'Aggiungine')));
      return;
    }
    body.append(h('p', { class: 'note', style: { margin: '0 2px 12px' } }, 'Le dosi della giornata si ricalcolano per restare nelle tue calorie e proteine.'));
    body.append(h('div', { class: 'panel list' }, cands.map((f) => {
      const w = swapItem(plan, date, meal, index, f.id, t, foods);
      const g = w.days.find((d) => d.date === date).meals[meal][index].grams;
      const r = h('div', { class: 'r', role: 'button', tabindex: '0' },
        h('div', { class: 'n' }, f.name, h('small', null, `${fmtInt(f.kcal)} kcal · ${fmtNum(f.protein)} g proteine per 100 g`)),
        h('div', { class: 'kc num' }, `${fmtNum(g)} g`));
      const pick = () => {
        commit((s) => { s.plan = w; });
        toast(`Sostituito con ${shortName(f.name)}`);
        close();
        rerender();
      };
      r.addEventListener('click', pick);
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      return r;
    })));
  }, { label: 'Sostituisci alimento' });
}

// ---------- variations ----------
function renderVariations(root) {
  const plan = store.state.plan;
  if (!plan) return navigate('piano');
  const t = planTargets();
  const liked = likedFoods();
  ui.proposal ||= proposeVariations(plan, liked, t, Math.random);
  const { next, variations } = ui.proposal;
  const foods = planFoodsMap(next);
  const name = (id) => shortName(foods.get(id)?.name || store.food(id)?.name || '—');

  const avgLine = h('p', { class: 'small', style: { display: 'flex', justifyContent: 'space-between', margin: '14px 2px', gap: '8px' } });
  const apply = h('button', { class: 'btn', type: 'button' });
  const list = h('div', { class: 'panel list vars', style: { marginTop: '12px' } });
  put(root, 
    topbar(`Settimana ${next.number}`, { back: () => navigate('piano') }),
    h('p', { class: 'small', style: { lineHeight: '1.45' } },
      h('b', null, variations.length === 1 ? '1 cambio per variare. ' : `${variations.length} cambi per variare. `),
      h('span', { class: 'muted' }, 'Le dosi sono già ricalcolate: calorie e proteine restano nei tuoi limiti.')),
    list, avgLine,
    h('div', { class: 'row-2', style: { marginTop: '8px' } },
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { ui.proposal = proposeVariations(plan, liked, t, Math.random); rerender(); } }, 'Altre proposte'),
      apply),
    h('p', { class: 'note', style: { marginTop: '16px' } }, DISCLAIMER));

  if (!variations.length) list.replaceWith(h('p', { class: 'note', style: { margin: '16px 2px' } }, 'Con i cibi che hai scelto non trovo cambi da proporre: la prossima settimana sarà uguale. Aggiungi qualche cibo in “Modifica cibi” per avere più varietà.'));
  for (const v of variations) {
    const cb = h('span', { class: 'check', role: 'checkbox', 'aria-checked': String(v.accepted) }, icon('check'));
    const label = fmtDayShort(v.date).split(' ')[0];
    const r = h('div', { class: 'r', role: 'button', tabindex: '0' }, cb,
      h('div', { class: 'n' }, h('small', null, `${label} · ${MEAL_LABEL[v.meal]}`), name(v.fromFoodId), icon('swap', 'ar'), name(v.toFoodId), ' ', h('span', { class: 'num muted' }, `${fmtNum(v.grams)} g`)));
    const toggle = () => { v.accepted = !v.accepted; cb.setAttribute('aria-checked', String(v.accepted)); refresh(); };
    r.addEventListener('click', toggle);
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    list.append(r);
  }

  function result() {
    return applyVariations(next, variations, t, foods);
  }
  function refresh() {
    const w = result();
    const tots = w.days.map((d) => dayTotals(d, foods));
    const avgK = tots.reduce((s, x) => s + x.kcal, 0) / 7;
    const avgP = tots.reduce((s, x) => s + x.protein, 0) / 7;
    avgLine.replaceChildren(h('span', { class: 'muted' }, 'Media della settimana'), h('b', { class: 'num' }, `${fmtInt(avgK)} kcal · ${fmtInt(avgP)} g proteine`));
    const n = variations.filter((v) => v.accepted).length;
    apply.textContent = n === 1 ? 'Applica 1 cambio' : n ? `Applica ${n} cambi` : 'Tieni la settimana uguale';
  }
  apply.addEventListener('click', () => {
    let w = result();
    // A new week never starts in the past: if the user comes back late, it starts today.
    const today = dayKey();
    if (w.start < today) {
      const shift = daysBetween(w.start, today);
      w = { ...w, start: today, days: w.days.map((d) => ({ ...d, date: addDays(d.date, shift), eaten: {} })) };
    }
    commit((s) => {
      s.planHistory = [...(s.planHistory || []), s.plan].slice(-12);
      s.plan = w;
      s.planProblems = [];
    });
    ui.proposal = null;
    ui.selected = null;
    toast(`Settimana ${w.number} pronta`);
    navigate('piano');
  });
  refresh();
}
