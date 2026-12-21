// "Oggi": the day's total, the ruler, macros and the meals.
import { store, navigate, toast, commit, rerender } from './app.js';
import { backupDue, downloadBackup } from './profile.js';
import { h, icon, ruler, MEAL_COLOR, put } from './components.js';
import { openAddSheet, openGramsSheet, openManualSheet, entryFood } from './add.js';
import { computeNeeds } from '../lib/needs.js';
import { sumValues } from '../lib/nutrition.js';
import { dayKey, addDays, fmtInt, fmtNum, fmtDayLong, MEALS, MEAL_LABEL, mealForHour } from '../lib/format.js';

export function render(root, params) {
  const today = dayKey();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params || '') && params < today ? params : today;
  renderToday(root, day);
}

export function dayTitle(day) {
  const today = dayKey();
  if (day === today) return 'Oggi';
  const s = fmtDayLong(day);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function renderToday(root, day) {
  const today = dayKey();
  const entries = store.state.days[day] || [];
  const needs = computeNeeds(store.state.profile, today);
  const target = needs.target;
  const tot = sumValues(entries);
  const byMeal = Object.fromEntries(MEALS.map((m) => [m, entries.filter((e) => e.meal === m)]));
  const mealKcal = Object.fromEntries(MEALS.map((m) => [m, sumValues(byMeal[m]).kcal]));
  const over = tot.kcal - target;

  const prev = addDays(day, -1);
  const next = addDays(day, 1);
  const nav = h('div', { class: 'daynav' },
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Giorno precedente', onclick: () => navigate('oggi', prev) }, icon('left')),
    h('div', { class: 'd' }, h('b', null, dayTitle(day)),
      day === today ? h('span', null, fmtDayLong(day)) : h('a', { class: 'link', href: '#/oggi', style: { fontSize: '12.5px' } }, 'Torna a oggi')),
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Giorno successivo', disabled: day >= today, onclick: () => navigate('oggi', next >= today ? null : next) }, icon('right')));

  const left = over > 0
    ? h('div', { class: 'left over' }, h('b', { class: 'num' }, fmtInt(over)), h('span', null, 'kcal in più'))
    : h('div', { class: 'left' }, h('b', { class: 'num' }, fmtInt(-over)), h('span', null, 'rimaste'));
  const proteinOk = tot.protein >= needs.protein;
  const total = h('section', { class: 'panel total', 'aria-label': 'Totale del giorno' },
    h('div', { class: 'row' },
      h('div', { class: 'eaten num' }, fmtInt(tot.kcal), h('small', null, `di ${fmtInt(target)} kcal`)),
      left),
    ruler(MEALS.map((m) => ({ meal: m, kcal: mealKcal[m] })), target, { label: `${fmtInt(tot.kcal)} calorie su ${fmtInt(target)}` }),
    h('div', { class: 'legend' }, MEALS.map((m) => h('span', null, h('i', { style: { background: MEAL_COLOR[m] } }), MEAL_LABEL[m]))),
    h('div', { class: 'macros num' },
      h('div', null, 'Carboidrati', h('b', null, `${fmtInt(tot.carbs)} g`)),
      h('div', null, 'Proteine', h('b', { class: proteinOk ? 'ok-text' : null }, `${fmtInt(tot.protein)} `, h('span', { class: 'of' }, `/ ${fmtInt(needs.protein)} g`))),
      h('div', null, 'Grassi', h('b', null, `${fmtInt(tot.fat)} g`))));

  const meals = MEALS.map((m) => {
    const list = byMeal[m];
    const panel = h('section', { class: 'panel meal', 'aria-label': MEAL_LABEL[m] },
      h('h3', null, h('span', null, h('i', { class: 'dot', style: { background: MEAL_COLOR[m] } }), MEAL_LABEL[m]), h('span', { class: 'k num' }, list.length ? `${fmtInt(mealKcal[m])} kcal` : '')));
    if (!list.length) {
      panel.append(h('button', { class: 'empty-meal', type: 'button', onclick: () => openAddSheet({ day, meal: m }) },
        h('span', null, 'Niente per ora'), h('span', { class: 'link' }, 'Aggiungi')));
    }
    for (const e of list) {
      panel.append(h('button', { class: 'item', type: 'button', onclick: () => editEntry(day, e) },
        h('span', { class: 'nm' }, e.name, e.grams ? h('small', { class: 'num' }, `${fmtNum(e.grams)} g`) : null),
        h('span', { class: 'k num' }, fmtInt(e.kcal))));
    }
    return panel;
  });

  const defaultMeal = mealForHour(new Date().getHours());
  const actions = h('div', { class: 'actions' },
    h('button', { class: 'voicebtn', type: 'button', onclick: () => openVoice(day) }, icon('mic'), 'Dimmi cosa hai mangiato'),
    h('button', { class: 'fab', type: 'button', 'aria-label': 'Aggiungi un alimento', onclick: () => openAddSheet({ day, meal: defaultMeal }) }, icon('plus')));

  put(root, nav, backupBanner(today), total, ...meals, actions);
}

function editEntry(day, e) {
  const food = entryFood(e);
  if (food) openGramsSheet({ food, day, meal: e.meal, entry: e });
  else openManualSheet({ day, meal: e.meal, entry: e });
}

function openVoice(day) {
  import('./voice.js')
    .then((m) => m.openVoice({ day }))
    .catch(() => toast('La voce non è ancora disponibile.'));
}

function backupBanner(today) {
  if (!backupDue()) return null;
  const box = h('div', { class: 'banner', role: 'note', style: { margin: '0 0 12px' } },
    h('div', { class: 'grow' }, h('b', null, 'Fai un backup. '), 'I tuoi dati sono solo su questo telefono.',
      h('div', { style: { marginTop: '8px' } }, h('button', { class: 'mini solid', type: 'button', onclick: () => { downloadBackup(); rerender(); } }, 'Scarica backup'))),
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Ricordamelo tra una settimana', onclick: () => {
      commit((s) => { s.backupSnooze = addDays(today, 7); });
      box.remove();
    } }, icon('close')));
  return box;
}
