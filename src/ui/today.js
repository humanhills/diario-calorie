// "Oggi": green header with the calorie gauge and the add button, the four limit rings and the meals.
import { store, navigate, toast, commit, rerender } from './app.js';
import { backupDue, downloadBackup } from './profile.js';
import { h, icon, gauge, ring, put } from './components.js';
import { openAddChoice, openGramsSheet, openManualSheet, entryFood } from './add.js';
import { computeNeeds, dayLimits } from '../lib/needs.js';
import { sumValues } from '../lib/nutrition.js';
import { dayKey, addDays, fmtInt, fmtNum, fmtDayLong, MEALS, MEAL_LABEL } from '../lib/format.js';

// Icon and colours of each meal (spec: sun yellow, plate green, apple orange, moon purple).
export const MEAL_LOOK = {
  colazione: { icon: 'sun', bg: '#FDF4DC', fg: '#B47F06' },
  pranzo: { icon: 'plate', bg: 'var(--green-50)', fg: 'var(--green-d)' },
  spuntini: { icon: 'apple', bg: 'var(--orange-50)', fg: 'var(--orange-d)' },
  cena: { icon: 'moon', bg: '#EFE8FA', fg: '#6B3FB8' },
};

export function render(root, params) {
  const today = dayKey();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params || '') && params < today ? params : today;
  renderToday(root, day);
}

export function dayTitle(day) {
  const today = dayKey();
  if (day === today) return 'Oggi';
  if (day === addDays(today, -1)) return 'Ieri';
  const s = fmtDayLong(day);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function renderToday(root, day) {
  const today = dayKey();
  const entries = store.state.days[day] || [];
  const needs = computeNeeds(store.state.profile, today);
  const lim = dayLimits(needs);
  const tot = sumValues(entries);
  const byMeal = Object.fromEntries(MEALS.map((m) => [m, entries.filter((e) => e.meal === m)]));

  // The whole entrance sequence once a day, then the short one.
  const full = store.state.gaugeSeen !== today;
  if (full) store.update((s) => { s.gaugeSeen = today; });

  const prev = addDays(day, -1);
  const next = addDays(day, 1);
  const [wd, dd, mm] = fmtDayLong(day).split(' ');
  const short = `${wd.slice(0, 3)} ${dd} ${(mm || '').slice(0, 3)}`;
  const nav = h('div', { class: 'daynav' },
    h('button', { class: 'iconbtn', id: 'open-history', type: 'button', 'aria-label': 'Storico', onclick: () => navigate('storico') }, icon('cal')),
    h('div', { class: 'd' },
      h('button', { class: 'dayarrow', type: 'button', 'aria-label': 'Giorno precedente', onclick: () => navigate('oggi', prev) }, icon('left')),
      h('span', { class: 'dt' }, h('b', null, `${dayTitle(day)}${day === today || day === prev ? `, ${short}` : ''}`),
        day === today ? null : h('a', { class: 'back', href: '#/oggi' }, 'Torna a oggi')),
      h('button', { class: 'dayarrow', type: 'button', 'aria-label': 'Giorno successivo', disabled: day >= today, onclick: () => navigate('oggi', next >= today ? null : next) }, icon('right'))),
    h('button', { class: 'iconbtn', id: 'open-profile', type: 'button', 'aria-label': 'Profilo', onclick: () => navigate('profilo') }, icon('user')));

  const hero = h('section', { class: 'hero', 'aria-label': 'Calorie del giorno' },
    nav,
    gauge({ eaten: tot.kcal, target: needs.target, full }),
    h('button', { class: 'addbtn', id: 'add-food', type: 'button', onclick: () => openAddChoice({ day }) },
      h('span', { class: 'pl' }, icon('plus')), 'AGGIUNGI CIBO'));

  const d0 = full ? 1.5 : 0.1;
  const rings = h('section', { class: `card rings${full ? ' full' : ''}`, 'aria-label': 'Carboidrati, proteine, grassi e sale' },
    ring({ value: tot.carbs, max: lim.carbsMax, kind: 'cap', color: 'var(--carb)', label: 'Carboidrati', delay: d0 }),
    ring({ value: tot.protein, max: lim.protein, kind: 'goal', color: 'var(--prot)', label: 'Proteine', delay: d0 + 0.08 }),
    ring({ value: tot.fat, max: lim.fatMax, kind: 'cap', color: 'var(--fat)', label: 'Grassi', delay: d0 + 0.16 }),
    ring({ value: tot.salt || 0, max: lim.saltMax, kind: 'cap', color: 'var(--salt)', label: 'Sale', delay: d0 + 0.24 }));

  const meals = h('div', { class: 'meals stag' }, MEALS.map((m) => {
    const list = byMeal[m];
    const look = MEAL_LOOK[m];
    const gico = h('span', { class: 'gico' }, icon(look.icon));
    gico.style.background = look.bg;
    gico.style.color = look.fg;
    const card = h('section', { class: 'card mcard', 'aria-label': MEAL_LABEL[m] },
      h('div', { class: 'meal-h' }, gico, h('span', { class: 'ttl' }, MEAL_LABEL[m]),
        h('span', { class: `k num${list.length ? '' : ' muted'}` }, fmtInt(sumValues(list).kcal)),
        h('button', { class: 'sq', type: 'button', 'aria-label': `Aggiungi a ${MEAL_LABEL[m]}`, onclick: () => openAddChoice({ day, meal: m }) }, icon('plus'))));
    if (!list.length) card.append(h('p', { class: 'empty' }, 'Niente per ora'));
    else {
      card.append(h('div', { class: 'items' }, list.map((e) => h('button', { class: 'item', type: 'button', onclick: () => editEntry(day, e) },
        h('span', { class: 'nm' }, e.name),
        h('span', { class: 'k num' }, e.grams ? `${fmtNum(e.grams)} g · ${fmtInt(e.kcal)}` : fmtInt(e.kcal))))));
    }
    return card;
  }));

  const actions = h('div', { class: 'actions' },
    h('button', { class: 'voicebtn', type: 'button', onclick: () => openVoice(day) }, icon('mic'), 'Dimmi cosa hai mangiato'));

  root.classList.add('has-hero');
  put(root, hero, rings, backupBanner(today), meals, actions);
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
