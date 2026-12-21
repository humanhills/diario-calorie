// App state persisted in localStorage, plus backup helpers.
import { BASE_FOODS } from '../data/foods.js';
import { dayKey } from './format.js';

export const STORAGE_KEY = 'diario-calorie:v1';
const CORRUPT_KEY = 'diario-calorie:corrupt';
const BACKUP_ERROR = 'Il file non è un backup di Diario Calorie.';
const SAVE_ERROR = 'Non riesco a salvare i dati sul telefono: la memoria potrebbe essere piena. Scarica un backup dal Profilo.';

export function emptyState() {
  return {
    version: 1,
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
  };
}

function isValidState(s) {
  return !!s && typeof s === 'object' && !Array.isArray(s)
    && s.days && typeof s.days === 'object' && !Array.isArray(s.days)
    && Array.isArray(s.foods) && Array.isArray(s.favorites)
    && s.usage && typeof s.usage === 'object'
    && s.overrides && typeof s.overrides === 'object';
}

function withDefaults(s) {
  return { ...emptyState(), ...s };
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

export function exportBackup(state) {
  return JSON.stringify({ app: 'diario-calorie', version: 1, exportedAt: new Date().toISOString(), state }, null, 1);
}

export function parseBackup(text) {
  try {
    const obj = JSON.parse(text);
    if (obj?.app !== 'diario-calorie' || obj.version !== 1) return { ok: false, error: BACKUP_ERROR };
    const st = withDefaults(obj.state || {});
    if (!obj.state || !isValidState(st)) return { ok: false, error: BACKUP_ERROR };
    return { ok: true, state: st };
  } catch {
    return { ok: false, error: BACKUP_ERROR };
  }
}

export function newId(prefix = 'e') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
