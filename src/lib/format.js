// Formatting and date helpers, Italian conventions, local time.

export function parseNumber(text) {
  if (typeof text === 'number') return text;
  const s = String(text ?? '').trim().replace(/\s+/g, '');
  if (!s) return NaN;
  let norm;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) norm = s.replace(/\./g, '');        // 2.190 → thousands
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) norm = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d*[.,]?\d+$/.test(s) || /^-?\d+[.,]$/.test(s)) norm = s.replace(',', '.');
  else return NaN;
  const n = Number(norm);
  return Number.isFinite(n) ? n : NaN;
}

const intFmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
export function fmtInt(n) {
  return intFmt.format(Math.round(n));
}
export function fmtDec(n, digits = 1) {
  return new Intl.NumberFormat('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always' }).format(n);
}
// Up to one decimal, no trailing ",0" (for grams such as 80,5 g or 170 g).
export function fmtNum(n) {
  return new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, useGrouping: 'always' }).format(n);
}

const pad = (n) => String(n).padStart(2, '0');
export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function daysBetween(a, b) {
  return Math.round((keyToDate(b) - keyToDate(a)) / 86400000);
}

const longFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const fullFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const WD = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const MO = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export function fmtDayLong(key) {
  return longFmt.format(keyToDate(key));
}
export function fmtDayShort(key) {
  const d = keyToDate(key);
  return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`;
}
// "21 dic 2026"
export function fmtDateShort(key) {
  const d = keyToDate(key);
  return `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`;
}
// "21 dic"
export function fmtDayMonth(key) {
  const d = keyToDate(key);
  return `${d.getDate()} ${MO[d.getMonth()]}`;
}
export function fmtDateFull(key) {
  return fullFmt.format(keyToDate(key));
}
export function weekdayLetter(key) {
  return ['D', 'L', 'M', 'M', 'G', 'V', 'S'][keyToDate(key).getDay()];
}

export const MEALS = ['colazione', 'pranzo', 'spuntini', 'cena'];
export const MEAL_LABEL = { colazione: 'Colazione', pranzo: 'Pranzo', spuntini: 'Spuntini', cena: 'Cena' };
export function mealForHour(hour) {
  if (hour < 11) return 'colazione';
  if (hour < 15) return 'pranzo';
  if (hour < 18) return 'spuntini';
  return 'cena';
}
