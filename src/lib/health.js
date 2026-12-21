// Blood pressure categories (ESC/ESH guidelines), validation, averages, lab search and weight change.
import { normalize } from './nutrition.js';

const CATEGORIES = [
  { id: 'ottimale', label: 'Ottimale', level: 'ok', sys: 0, dia: 0 },
  { id: 'normale', label: 'Normale', level: 'ok', sys: 120, dia: 80 },
  { id: 'normale-alta', label: 'Normale-alta', level: 'warn', sys: 130, dia: 85 },
  { id: 'grado1', label: 'Alta (grado 1)', level: 'bad', sys: 140, dia: 90 },
  { id: 'grado2', label: 'Alta (grado 2)', level: 'bad', sys: 160, dia: 100 },
  { id: 'grado3', label: 'Molto alta (grado 3)', level: 'bad', sys: 180, dia: 110 },
];

// The higher of the two categories wins.
export function bpCategory(sys, dia) {
  let idx = 0;
  CATEGORIES.forEach((c, i) => { if (sys >= c.sys || dia >= c.dia) idx = Math.max(idx, i); });
  const { id, label, level } = CATEGORIES[idx];
  return { id, label, level };
}

const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

export function validateBp({ sys, dia, pulse, at }, now = new Date()) {
  const errors = {};
  if (!inRange(sys, 70, 250)) errors.sys = 'La massima va da 70 a 250';
  if (!inRange(dia, 40, 150)) errors.dia = 'La minima va da 40 a 150';
  else if (Number.isFinite(sys) && dia >= sys) errors.dia = 'La minima deve essere più bassa della massima';
  if (pulse != null && pulse !== '' && !inRange(pulse, 30, 220)) errors.pulse = 'I battiti vanno da 30 a 220';
  const when = at ? new Date(at) : null;
  if (!when || Number.isNaN(when.getTime())) errors.at = 'Scegli data e ora';
  else if (when.getTime() > now.getTime()) errors.at = 'La data non può essere nel futuro';
  return { ok: Object.keys(errors).length === 0, errors };
}

// Average of the readings whose day is between fromKey and toKey (both included).
export function bpAverage(list, fromKey, toKey) {
  const sel = list.filter((p) => { const d = p.at.slice(0, 10); return d >= fromKey && d <= toKey; });
  if (!sel.length) return null;
  const avg = (k) => Math.round(sel.reduce((t, p) => t + p[k], 0) / sel.length);
  return { sys: avg('sys'), dia: avg('dia'), n: sel.length };
}

// Groups items by day, newest day first and newest item first within a day.
export function groupByDay(list, keyFn) {
  const map = new Map();
  const sorted = list.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  for (const it of sorted) {
    const k = keyFn(it);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, items]) => ({ day, items }));
}

export function searchLabs(labs, query) {
  const q = normalize(query);
  if (!q) return labs.slice();
  return labs.filter((l) => normalize(`${l.title || ''} ${l.text || ''} ${l.note || ''}`).includes(q));
}

export function weightChange(weights) {
  if (!weights.length) return null;
  const sorted = weights.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  return { latest, first, delta: Math.round((latest.kg - first.kg) * 10) / 10 };
}
