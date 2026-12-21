// "Storico": the last 30 days as rulers, with the 7-day average.
import { store, navigate } from './app.js';
import { h, ruler, topbar } from './components.js';
import { computeNeeds } from '../lib/needs.js';
import { sumValues } from '../lib/nutrition.js';
import { dayKey, addDays, fmtInt, fmtDayShort, MEALS } from '../lib/format.js';

export function render(root) {
  renderHistory(root);
}

export function renderHistory(root) {
  const s = store.state;
  const today = dayKey();
  const target = computeNeeds(s.profile, today).target;
  const kcalOf = (key) => sumValues(s.days[key] || []).kcal;

  root.append(topbar('Storico', { left: true }));

  // Average of the last 7 complete days (yesterday and the 6 before), counting only days with entries.
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, -(i + 1))).filter((k) => (s.days[k] || []).length);
  if (last7.length >= 2) {
    const avg = Math.round(last7.reduce((sum, k) => sum + kcalOf(k), 0) / last7.length);
    const diff = avg - target;
    root.append(h('section', { class: 'panel avg' },
      h('div', { class: 'small muted' }, last7.length === 7 ? 'Media degli ultimi 7 giorni' : `Media degli ultimi 7 giorni (${last7.length} con dati)`),
      h('div', { class: 'big num' }, fmtInt(avg), h('small', null, 'kcal al giorno')),
      h('div', { class: `small num ${diff > 0 ? 'over-text' : 'ok-text'}`, style: { fontWeight: '600', marginTop: '4px' } },
        diff > 0 ? `${fmtInt(diff)} kcal sopra il tuo obiettivo` : diff === 0 ? 'Esattamente il tuo obiettivo' : `${fmtInt(-diff)} kcal sotto il tuo obiettivo`)));
  } else {
    root.append(h('p', { class: 'note', style: { margin: '4px 2px 0' } }, 'Dopo qualche giorno di diario qui vedrai anche la media della settimana.'));
  }

  const first = s.firstUse && s.firstUse < today ? s.firstUse : today;
  const keys = [];
  for (let i = 0; i < 30; i++) {
    const k = addDays(today, -i);
    if (k < first && !(s.days[k] || []).length) break;
    keys.push(k);
  }
  root.append(h('div', { class: 'panel days num' }, keys.map((k) => {
    const entries = s.days[k] || [];
    const segs = MEALS.map((m) => ({ meal: m, kcal: sumValues(entries.filter((e) => e.meal === m)).kcal }));
    const total = segs.reduce((x, y) => x + y.kcal, 0);
    const over = total - target;
    const track = Math.max(1.2 * target, total);
    const label = k === today ? 'Oggi · in corso' : fmtDayShort(k);
    return h('button', { class: 'day', type: 'button', onclick: () => navigate('oggi', k === today ? null : k), 'aria-label': `${label}: ${entries.length ? `${fmtInt(total)} kcal` : 'niente registrato'}` },
      h('div', { class: 't' }, h('span', null, label),
        entries.length
          ? h('b', { class: over > 0 ? 'over-text' : null }, fmtInt(total), over > 0 ? h('small', null, `+${fmtInt(over)}`) : null)
          : h('span', null, 'niente registrato')),
      ruler(segs, target, { thin: true, targetMark: true, scale: track }));
  })));
}
