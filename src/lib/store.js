// App state persisted in localStorage, plus backup helpers.
import { BASE_FOODS } from '../data/foods.js';
import { dayKey } from './format.js';

export const STORAGE_KEY = 'diario-calorie:v1';
const CORRUPT_KEY = 'diario-calorie:corrupt';
const BACKUP_ERROR = 'Il file non è un backup di Diario Calorie.';
const SAVE_ERROR = 'Non riesco a salvare i dati sul telefono: la memoria potrebbe essere piena. Scarica un backup dal Profilo.';

export function emptyState() {
  return {
    version: 2,
    profile: null,
    foods: [],
    favorites: [],
    usage: {},
    overrides: {},
    days: {},
    likes: [],
    plan: null,
    planHistory: [],
    lastBackup: null,
    firstUse: null,
    pressure: [],
    labs: [],
    weights: [],
    progressPhotos: [],
    gaugeSeen: null,
  };
}

const LISTS = ['pressure', 'labs', 'weights', 'progressPhotos'];

// Bring any saved state (v1 or v2) to the v2 shape, in place. v1 data is kept as is.
export function migrate(s) {
  for (const k of LISTS) if (!Array.isArray(s[k])) s[k] = [];
  if (!('gaugeSeen' in s)) s.gaugeSeen = null;
  if (s.version !== 2) {
    s.version = 2;
    if (s.profile && Number.isFinite(s.profile.weight) && !s.weights.length) {
      s.weights.push({ id: newId('w'), date: s.firstUse || dayKey(new Date()), kg: s.profile.weight });
    }
  }
  return s;
}

// Adds a weight (one per date: the same date replaces it). Returns whether it is now the latest.
export function addWeight(state, { date, kg }) {
  const list = state.weights.filter((w) => w.date !== date);
  const item = { id: newId('w'), date, kg };
  list.push(item);
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  state.weights = list;
  return { item, latest: list[list.length - 1] === item };
}

// Adds a blood pressure reading; the list stays newest first.
export function addPressure(state, { at, sys, dia, pulse = null, note = '' }) {
  const item = { id: newId('bp'), at, sys, dia, pulse, note };
  state.pressure.push(item);
  state.pressure.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return item;
}

export function removeById(state, listName, id) {
  state[listName] = (state[listName] || []).filter((x) => x.id !== id);
}

function isValidState(s) {
  return !!s && typeof s === 'object' && !Array.isArray(s)
    && s.days && typeof s.days === 'object' && !Array.isArray(s.days)
    && Array.isArray(s.foods) && Array.isArray(s.favorites)
    && s.usage && typeof s.usage === 'object'
    && s.overrides && typeof s.overrides === 'object';
}

function withDefaults(s) {
  return migrate({ ...emptyState(), version: s?.version ?? 1, ...s });
}

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  const listeners = new Set();
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (isValidState(withDefaults(parsed))) state = withDefaults(parsed);
        else throw new Error('invalid');
      } catch {
        try { storage.setItem(CORRUPT_KEY, raw); } catch { /* ignore */ }
      }
    }
  } catch { /* storage unavailable: keep memory state */ }

  const baseById = new Map(BASE_FOODS.map((f) => [f.id, f]));

  function save() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch {
      return { ok: false, error: SAVE_ERROR };
    }
  }
  function notify() {
    for (const fn of listeners) fn(state);
  }

  return {
    get state() { return state; },
    _storage: storage,
    allFoods() {
      const out = [];
      for (const f of BASE_FOODS) {
        const o = state.overrides[f.id];
        if (o?.hidden) continue;
        out.push(o ? { ...f, ...o } : f);
      }
      return out.concat(state.foods);
    },
    food(id) {
      const base = baseById.get(id);
      if (base) {
        const o = state.overrides[id];
        return o ? { ...base, ...o } : base;
      }
      return state.foods.find((f) => f.id === id);
    },
    save,
    update(fn) {
      fn(state);
      const r = save();
      notify();
      return r;
    },
    replace(newState) {
      state = withDefaults(newState);
      const r = save();
      notify();
      return r;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function entryDay(entry) {
  return dayKey(new Date(entry.at));
}

export function addEntry(state, entry) {
  const key = entryDay(entry);
  (state.days[key] ||= []).push(entry);
  if (entry.foodId) state.usage[entry.foodId] = (state.usage[entry.foodId] || 0) + 1;
  if (!state.firstUse) state.firstUse = key;
}

export function updateEntry(state, key, id, patch) {
  const list = state.days[key] || [];
  const i = list.findIndex((e) => e.id === id);
  if (i >= 0) list[i] = { ...list[i], ...patch };
}

export function removeEntry(state, key, id) {
  const list = (state.days[key] || []).filter((e) => e.id !== id);
  if (list.length) state.days[key] = list;
  else delete state.days[key];
}

// photos: [{ id, type, data }] with data in base64.
export function exportBackup(state, photos = []) {
  return JSON.stringify({ app: 'diario-calorie', version: 2, exportedAt: new Date().toISOString(), state, photos }, null, 1);
}

export function parseBackup(text) {
  try {
    const obj = JSON.parse(text);
    if (obj?.app !== 'diario-calorie' || (obj.version !== 1 && obj.version !== 2)) return { ok: false, error: BACKUP_ERROR };
    if (!obj.state || typeof obj.state !== 'object') return { ok: false, error: BACKUP_ERROR };
    const st = withDefaults(obj.state);
    if (!isValidState(st)) return { ok: false, error: BACKUP_ERROR };
    const photos = Array.isArray(obj.photos) ? obj.photos.filter((p) => p && typeof p.id === 'string' && typeof p.data === 'string') : [];
    return { ok: true, state: st, photos };
  } catch {
    return { ok: false, error: BACKUP_ERROR };
  }
}

export function newId(prefix = 'e') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
