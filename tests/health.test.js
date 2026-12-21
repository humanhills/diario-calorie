import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bpCategory, validateBp, bpAverage, groupByDay, searchLabs, weightChange } from '../src/lib/health.js';

test('bpCategory boundaries; the higher category wins', () => {
  const c = (s, d) => bpCategory(s, d).id;
  assert.equal(c(119, 79), 'ottimale'); assert.equal(c(120, 79), 'normale'); assert.equal(c(118, 84), 'normale');
  assert.equal(c(130, 70), 'normale-alta'); assert.equal(c(125, 85), 'normale-alta');
  assert.equal(c(140, 80), 'grado1'); assert.equal(c(128, 90), 'grado1');
  assert.equal(c(160, 95), 'grado2'); assert.equal(c(150, 110), 'grado3'); assert.equal(c(180, 70), 'grado3');
  assert.equal(bpCategory(134, 86).label, 'Normale-alta'); assert.equal(bpCategory(134, 86).level, 'warn');
  assert.equal(bpCategory(119, 79).level, 'ok'); assert.equal(bpCategory(145, 80).level, 'bad');
  assert.equal(bpCategory(185, 80).label, 'Molto alta (grado 3)');
});
test('validateBp', () => {
  const now = new Date('2026-12-22T09:00');
  assert.ok(validateBp({ sys: 128, dia: 82, at: '2026-12-22T08:15' }, now).ok);
  assert.ok(validateBp({ sys: 128, dia: 82, pulse: 68, at: '2026-12-22T08:15' }, now).ok);
  assert.ok(validateBp({ sys: 80, dia: 90, at: '2026-12-22T08:15' }, now).errors.dia);
  assert.ok(validateBp({ sys: 260, dia: 90, at: '2026-12-22T08:15' }, now).errors.sys);
  assert.ok(validateBp({ sys: null, dia: 90, at: '2026-12-22T08:15' }, now).errors.sys);
  assert.ok(validateBp({ sys: 120, dia: 80, pulse: 10, at: '2026-12-22T08:15' }, now).errors.pulse);
  assert.equal(validateBp({ sys: 120, dia: 80, at: '2026-12-22T10:00' }, now).errors.at, 'La data non può essere nel futuro');
  assert.equal(validateBp({ sys: 120, dia: 130, at: '2026-12-22T08:00' }, now).errors.dia, 'La minima deve essere più bassa della massima');
});
test('bpAverage over a range', () => {
  const l = [{ at: '2026-12-21T08:00', sys: 120, dia: 80 }, { at: '2026-12-22T08:00', sys: 130, dia: 84 }, { at: '2026-12-01T08:00', sys: 200, dia: 100 }];
  assert.deepEqual(bpAverage(l, '2026-12-16', '2026-12-22'), { sys: 125, dia: 82, n: 2 });
  assert.equal(bpAverage([], '2026-12-16', '2026-12-22'), null);
});
test('groupByDay groups newest first', () => {
  const l = [{ at: '2026-12-21T08:00' }, { at: '2026-12-22T21:00' }, { at: '2026-12-22T08:00' }];
  const g = groupByDay(l, (x) => x.at.slice(0, 10));
  assert.deepEqual(g.map((x) => [x.day, x.items.length]), [['2026-12-22', 2], ['2026-12-21', 1]]);
  assert.equal(g[0].items[0].at, '2026-12-22T21:00');
});
test('searchLabs ignores case and accents', () => {
  const labs = [{ id: 'a', title: 'Esami del sangue', text: 'COLESTEROLO TOTALE 196' }, { id: 'b', title: 'Urine', text: 'pH 6' }];
  assert.deepEqual(searchLabs(labs, 'colesterolo').map((l) => l.id), ['a']);
  assert.deepEqual(searchLabs(labs, 'urìne').map((l) => l.id), ['b']);
  assert.deepEqual(searchLabs(labs, '').map((l) => l.id), ['a', 'b']);
});
test('weightChange', () => {
  assert.deepEqual(weightChange([{ date: '2026-11-10', kg: 84 }, { date: '2026-12-22', kg: 81.6 }]), { latest: { date: '2026-12-22', kg: 81.6 }, first: { date: '2026-11-10', kg: 84 }, delta: -2.4 });
  assert.equal(weightChange([]), null);
});
