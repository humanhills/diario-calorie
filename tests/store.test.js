import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, emptyState, exportBackup, parseBackup, addEntry, removeEntry, updateEntry, STORAGE_KEY, migrate, addWeight, addPressure, removeById } from '../src/lib/store.js';

function fake(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}
const entry = (o = {}) => ({ id: 'e1', foodId: 'mela', name: 'Mela', grams: 150, kcal: 80, carbs: 20.6, protein: 0.3, fat: 0.2, meal: 'spuntini', at: '2026-12-21T10:00:00', ...o });

test('starts empty and persists updates', () => {
  const st = fake();
  const s = createStore(st);
  assert.equal(s.state.profile, null);
  const r = s.update((x) => { x.profile = { sex: 'M' }; });
  assert.equal(r.ok, true);
  assert.equal(createStore(st).state.profile.sex, 'M');
});
test('save failure keeps state in memory and reports it', () => {
  const s = createStore({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
  const r = s.update((x) => { x.likes = ['mela']; });
  assert.equal(r.ok, false);
  assert.ok(r.error);
  assert.deepEqual(s.state.likes, ['mela']);
});
test('corrupt storage starts fresh but keeps the raw text', () => {
  const st = fake({ [STORAGE_KEY]: '{not json' });
  const s = createStore(st);
  assert.equal(s.state.profile, null);
  assert.equal(st.data['diario-calorie:corrupt'], '{not json');
});
test('subscribers are notified', () => {
  const s = createStore(fake());
  let n = 0;
  s.subscribe(() => n++);
  s.update(() => {});
  assert.equal(n, 1);
});
test('backup round trip', () => {
  const st = emptyState();
  st.likes = ['uovo'];
  const r = parseBackup(exportBackup(st));
  assert.ok(r.ok);
  assert.deepEqual(r.state.likes, ['uovo']);
});
test('invalid backup is refused', () => {
  for (const t of ['', 'ciao', '{"app":"altro"}', '{"app":"diario-calorie","version":1}', '{"app":"diario-calorie","version":1,"state":{"days":3}}']) {
    const r = parseBackup(t);
    assert.equal(r.ok, false, t);
    assert.equal(r.error, 'Il file non è un backup di Diario Calorie.');
  }
});
test('replace swaps state and persists', () => {
  const st = fake();
  const s = createStore(st);
  const n = emptyState();
  n.likes = ['pera'];
  s.replace(n);
  assert.deepEqual(createStore(st).state.likes, ['pera']);
});
test('addEntry / updateEntry / removeEntry by local day', () => {
  const st = emptyState();
  addEntry(st, entry());
  assert.equal(st.days['2026-12-21'].length, 1);
  assert.equal(st.usage.mela, 1);
  updateEntry(st, '2026-12-21', 'e1', { grams: 200, kcal: 106 });
  assert.equal(st.days['2026-12-21'][0].kcal, 106);
  removeEntry(st, '2026-12-21', 'e1');
  assert.equal(st.days['2026-12-21'], undefined);
});
test('allFoods hides overridden base foods, applies edits and appends user foods', () => {
  const s = createStore(fake());
  s.update((x) => {
    x.overrides.mela = { hidden: true };
    x.overrides.pera = { kcal: 40 };
    x.foods.push({ id: 'u-1', name: 'Torta della nonna', group: 'altro', roles: [], kcal: 350, carbs: 50, protein: 6, fat: 14, synonyms: [], source: 'user' });
  });
  const all = s.allFoods();
  assert.equal(all.find((f) => f.id === 'mela'), undefined);
  assert.equal(s.food('pera').kcal, 40);
  assert.ok(all.find((f) => f.id === 'u-1'));
});

// The v1 emptyState() shape, kept literally so migration is tested against real old data.
const emptyStateV1Fixture = {
  version: 1, profile: null, foods: [], favorites: [], usage: {}, overrides: {}, days: {},
  likes: [], plan: null, planHistory: [], lastBackup: null, firstUse: null,
};
test('v1 state migrates without loss and seeds the first weight', () => {
  const v1 = { ...emptyStateV1Fixture, profile: { weight: 84 }, firstUse: '2026-12-21', days: { '2026-12-21': [entry()] } };
  const s = migrate(structuredClone(v1));
  assert.equal(s.version, 2);
  assert.deepEqual(s.days, v1.days);
  assert.deepEqual(s.pressure, []); assert.deepEqual(s.labs, []); assert.deepEqual(s.progressPhotos, []);
  assert.equal(s.weights.length, 1); assert.equal(s.weights[0].kg, 84); assert.equal(s.weights[0].date, '2026-12-21');
  assert.ok(s.weights[0].id);
});
test('migrate without a profile adds empty lists and no weight', () => {
  const s = migrate(structuredClone(emptyStateV1Fixture));
  assert.equal(s.version, 2); assert.deepEqual(s.weights, []);
});
test('createStore loads a v1 blob from storage and returns v2', () => {
  const st = fake({ [STORAGE_KEY]: JSON.stringify({ ...emptyStateV1Fixture, profile: { weight: 70 }, firstUse: '2026-12-01' }) });
  const s = createStore(st);
  assert.equal(s.state.version, 2);
  assert.equal(s.state.weights[0].kg, 70);
  assert.equal(s.state.profile.weight, 70);
});
test('addWeight reports when it is the latest', () => {
  const s = migrate({ ...emptyState(), version: 1, profile: { weight: 84 }, firstUse: '2026-12-01' });
  assert.equal(addWeight(s, { date: '2026-12-22', kg: 83 }).latest, true);
  assert.equal(addWeight(s, { date: '2026-12-10', kg: 83.5 }).latest, false);
  assert.deepEqual(s.weights.map((w) => w.date), ['2026-12-01', '2026-12-10', '2026-12-22']);
});
test('addWeight on the same date replaces that day', () => {
  const s = migrate({ ...emptyState(), version: 1, profile: { weight: 84 }, firstUse: '2026-12-01' });
  addWeight(s, { date: '2026-12-01', kg: 83.8 });
  assert.equal(s.weights.length, 1); assert.equal(s.weights[0].kg, 83.8);
});
test('addPressure keeps readings newest first; removeById removes', () => {
  const s = emptyState();
  addPressure(s, { at: '2026-12-21T08:00', sys: 120, dia: 80 });
  const b = addPressure(s, { at: '2026-12-22T08:00', sys: 130, dia: 85, pulse: 70, note: 'caffè' });
  assert.deepEqual(s.pressure.map((p) => p.sys), [130, 120]);
  removeById(s, 'pressure', b.id);
  assert.deepEqual(s.pressure.map((p) => p.sys), [120]);
});
test('backup v2 round-trips photos; v1 backups still restore', () => {
  const st = migrate({ ...emptyState(), profile: { weight: 80 } });
  const r = parseBackup(exportBackup(st, [{ id: 'p1', type: 'image/jpeg', data: 'AAAA' }]));
  assert.ok(r.ok); assert.equal(r.photos[0].id, 'p1'); assert.equal(r.state.version, 2);
  assert.equal(JSON.parse(exportBackup(st)).version, 2);
  const v1text = JSON.stringify({ app: 'diario-calorie', version: 1, state: { ...emptyStateV1Fixture, profile: { weight: 70 } } });
  const r1 = parseBackup(v1text);
  assert.ok(r1.ok); assert.deepEqual(r1.photos, []); assert.equal(r1.state.version, 2); assert.equal(r1.state.weights[0].kg, 70);
});
test('a non-backup file is refused', () => assert.equal(parseBackup('{"a":1}').ok, false));
