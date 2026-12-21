import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, emptyState, exportBackup, parseBackup, addEntry, removeEntry, updateEntry, STORAGE_KEY } from '../src/lib/store.js';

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
