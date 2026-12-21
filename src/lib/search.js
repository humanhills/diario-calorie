// Local food search: word-prefix matching on names and synonyms.
import { normalize } from './nutrition.js';

const cache = new WeakMap();
function index(food) {
  let ix = cache.get(food);
  if (!ix) {
    const name = normalize(food.name);
    const syns = (food.synonyms || []).map(normalize);
    ix = { name, nameWords: name.split(' '), syns, synWords: syns.map((s) => s.split(' ')) };
    cache.set(food, ix);
  }
  return ix;
}

const allPrefix = (qWords, words) => qWords.every((q) => words.some((w) => w.startsWith(q)));

export function matchScore(query, food) {
  const q = normalize(query);
  if (!q) return 0;
  const qWords = q.split(' ');
  const ix = index(food);
  let score = 0;
  if (allPrefix(qWords, ix.nameWords)) {
    score = 50;
    if (ix.name === q) score = 120;
    else if (ix.name.startsWith(q)) score = 100;
  }
  ix.syns.forEach((s, i) => {
    if (s === q) score = Math.max(score, 110);
    else if (allPrefix(qWords, ix.synWords[i])) score = Math.max(score, s.startsWith(q) ? 80 : 40);
  });
  return score;
}

export function searchFoods(query, foods, { favorites = [], usage = {} } = {}, limit = 40) {
  const fav = new Set(favorites);
  if (!normalize(query)) {
    const byId = new Map(foods.map((f) => [f.id, f]));
    const out = favorites.map((id) => byId.get(id)).filter(Boolean);
    const used = Object.entries(usage)
      .filter(([id]) => !fav.has(id) && byId.has(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => byId.get(id));
    return out.concat(used).slice(0, 20);
  }
  const scored = [];
  for (const f of foods) {
    const s = matchScore(query, f);
    if (s > 0) scored.push({ f, s: s + (fav.has(f.id) ? 1000 : 0) + Math.min(usage[f.id] || 0, 50) * 5 });
  }
  scored.sort((a, b) => b.s - a.s || a.f.name.length - b.f.name.length);
  return scored.slice(0, limit).map((x) => x.f);
}
