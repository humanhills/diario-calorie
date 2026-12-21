import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeNeeds, dayLimits, GAIN_RATES } from '../src/lib/needs.js';
import { addDays } from '../src/lib/format.js';

const base = { sex: 'M', age: 38, height: 178, weight: 84, activity: 3 };

test('example from the design', () => {
  const r = computeNeeds({ ...base, goal: { type: 'lose', kg: 6, rate: 0.5 } }, '2026-12-21');
  assert.equal(r.bmr, 1768);
  assert.equal(r.tdee, 2740);
  assert.equal(r.target, 2190);
  assert.equal(r.protein, 117);
  assert.equal(r.reachDate, '2027-03-15');
  assert.deepEqual(r.warnings, []);
});
test('maintain: target = tdee, protein on current weight', () => {
  const r = computeNeeds({ ...base, goal: { type: 'maintain' } }, '2026-12-21');
  assert.equal(r.target, 2740);
  assert.equal(r.protein, 126);
  assert.equal(r.reachDate, null);
});
test('woman formula', () => {
  const r = computeNeeds({ sex: 'F', age: 30, height: 165, weight: 60, activity: 1, goal: { type: 'maintain' } }, '2026-12-21');
  assert.equal(r.bmr, 1320);
  assert.equal(r.tdee, 1584);
});
test('floor raises target and moves the date', () => {
  const r = computeNeeds({ sex: 'F', age: 50, height: 155, weight: 58, activity: 1, goal: { type: 'lose', kg: 5, rate: 0.75 } }, '2026-12-21');
  assert.equal(r.target, 1200);
  assert.ok(r.flooredAt);
  assert.ok(r.warnings.includes('floor'));
  assert.ok(r.reachDate > addDays('2026-12-21', Math.ceil((5 / 0.75) * 7)));
});
test('floor for men is 1500', () => {
  const r = computeNeeds({ sex: 'M', age: 70, height: 160, weight: 60, activity: 1, goal: { type: 'lose', kg: 4, rate: 0.75 } }, '2026-12-21');
  assert.equal(r.target, 1500);
});
test('target date sets the rate and warns above 1 kg/week', () => {
  const r = computeNeeds({ ...base, goal: { type: 'lose', kg: 10, by: '2027-01-18' } }, '2026-12-21');
  assert.ok(r.warnings.includes('too-fast'));
  const ok = computeNeeds({ ...base, goal: { type: 'lose', kg: 6, by: '2027-03-15' } }, '2026-12-21');
  assert.equal(ok.target, 2190);
  assert.equal(ok.reachDate, '2027-03-15');
});
test('date in the past is flagged', () => {
  const r = computeNeeds({ ...base, goal: { type: 'lose', kg: 3, by: '2026-12-01' } }, '2026-12-21');
  assert.ok(r.warnings.includes('date-past'));
  assert.equal(r.target, 2740);
});

const man = { sex: 'M', age: 40, height: 176, weight: 84, activity: 2 };
test('gain adds rate x 7700 / 7 and protein uses target weight', () => {
  const n = computeNeeds({ ...man, goal: { type: 'gain', kg: 4, rate: 0.5 } }, '2026-12-22');
  assert.equal(n.target, n.tdee + 550);
  assert.equal(n.protein, Math.round(88 * 1.5));
  assert.equal(n.targetWeight, 88);
  assert.equal(n.reachDate, '2027-02-16');
  assert.deepEqual(GAIN_RATES, [0.25, 0.5]);
});
test('gain by a date faster than 0.5 kg/week warns and uses 0.5', () => {
  const n = computeNeeds({ ...man, goal: { type: 'gain', kg: 10, by: '2027-01-22' } }, '2026-12-22');
  assert.ok(n.warnings.includes('too-fast'));
  assert.equal(n.target, n.tdee + 550);
});
test('gain by a reachable date uses the needed rate', () => {
  const n = computeNeeds({ ...man, goal: { type: 'gain', kg: 2, by: '2027-02-16' } }, '2026-12-22');
  assert.equal(n.target, n.tdee + 275);
  assert.equal(n.reachDate, '2027-02-16');
});
test('lose example from the mockup', () => {
  const n = computeNeeds({ ...man, goal: { type: 'lose', kg: 4, rate: 0.5 } }, '2026-12-22');
  assert.deepEqual([n.bmr, n.tdee, n.target, n.protein, n.targetWeight], [1745, 2399, 1849, 120, 80]);
});
test('maintain target weight is the current weight', () => {
  assert.equal(computeNeeds({ ...man, goal: { type: 'maintain' } }, '2026-12-22').targetWeight, 84);
});
test('dayLimits', () => {
  assert.deepEqual(dayLimits({ target: 1849, protein: 120 }), { protein: 120, carbsMax: 254, fatMax: 72, saltMax: 5 });
});
