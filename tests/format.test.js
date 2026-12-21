process.env.TZ = 'Europe/Rome';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { parseNumber, fmtInt, fmtDec, dayKey, addDays, fmtDayLong, fmtDayShort, fmtDateShort, mealForHour } = await import('../src/lib/format.js');

test('parseNumber reads Italian decimals', () => {
  assert.equal(parseNumber('84,3'), 84.3);
  assert.equal(parseNumber('80.5'), 80.5);
  assert.equal(parseNumber(' 170 '), 170);
  assert.equal(parseNumber('2.190'), 2190);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('')));
});
test('fmtInt / fmtDec use Italian separators', () => {
  assert.equal(fmtInt(2190), '2.190');
  assert.equal(fmtInt(913), '913');
  assert.equal(fmtDec(5.1), '5,1');
  assert.equal(fmtDec(0), '0,0');
});
test('dayKey uses local time near midnight', () => {
  assert.equal(dayKey(new Date('2026-12-20T23:30:00Z')), '2026-12-21');
});
test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
});
test('fmtDayLong / fmtDayShort', () => {
  assert.equal(fmtDayLong('2026-12-21'), 'lunedì 21 dicembre');
  assert.equal(fmtDayShort('2026-12-20'), 'Dom 20 dic');
});
test('mealForHour boundaries', () => {
  assert.equal(mealForHour(10), 'colazione');
  assert.equal(mealForHour(11), 'pranzo');
  assert.equal(mealForHour(15), 'spuntini');
  assert.equal(mealForHour(18), 'cena');
});

test('fmtDateShort: day, short month and year', () => {
  assert.equal(fmtDateShort('2026-12-21'), '21 dic 2026');
  assert.equal(fmtDateShort('2027-02-05'), '5 feb 2027');
});
