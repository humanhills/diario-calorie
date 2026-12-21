// Rule-based reader for spoken Italian meal descriptions.
// "a pranzo 80 grammi di pasta, un'insalata e una mela" →
//   { meal: 'pranzo', items: [{ food, grams, how }], unknown: [] }
import { normalize } from './nutrition.js';
import { mealForHour } from './format.js';
import { searchFoods, matchScore } from './search.js';

const UNITS_ = { zero: 0, uno: 1, un: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9 };
const TEENS = { dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const TENS = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };

// Parses Italian number words up to 999 ("centocinquanta", "ventotto"). Returns null if not a number.
export function parseItalianNumber(word) {
  let w = normalize(word);
  if (!w || /\s/.test(w)) return null;
  if (/^\d+([.,]\d+)?$/.test(w)) return Number(w.replace(',', '.'));
  if (w === 'mezzo' || w === 'mezza') return 0.5;
  let total = 0;
  const h = w.match(/^(due|tre|quattro|cinque|sei|sette|otto|nove)?cento/);
  if (h) {
    total += (h[1] ? UNITS_[h[1]] : 1) * 100;
    w = w.slice(h[0].length);
    if (!w) return total;
  }
  if (w in TEENS) return total + TEENS[w];
  for (const [t, v] of Object.entries(TENS)) {
    const stem = t.slice(0, -1); // venti → vent (elision: ventuno, ventotto)
    if (w === t) return total + v;
    if (w.startsWith(t) || w.startsWith(stem)) {
      const rest = w.startsWith(t) ? w.slice(t.length) : w.slice(stem.length);
      if (rest in UNITS_ && rest !== 'un' && rest !== 'una' && rest !== 'zero') return total + v + UNITS_[rest];
      if (rest === 'uno' || rest === 'una') return total + v + 1;
    }
  }
  if (w in UNITS_) return total + UNITS_[w];
  return null;
}

// grams per unit; 'count' means "times the food's portion"
const UNIT_WORDS = {
  g: 1, gr: 1, grammo: 1, grammi: 1,
  etto: 100, etti: 100,
  chilo: 1000, chili: 1000, kg: 1000, chilogrammi: 1000,
  ml: 1, millilitri: 1, litro: 1000, litri: 1000,
  cucchiaio: 'cucchiaio', cucchiai: 'cucchiaio',
  cucchiaino: 5, cucchiaini: 5,
  bicchiere: 200, bicchieri: 200,
  tazza: 250, tazze: 250,
  tazzina: 30, tazzine: 30,
  fetta: 'count', fette: 'count', vasetto: 'count', vasetti: 'count', pezzo: 'count', pezzi: 'count',
  porzione: 'count', porzioni: 'count', scatoletta: 'count', scatolette: 'count', manciata: 'count', manciate: 'count',
  piatto: 'count', piatti: 'count', panino: 'count', panini: 'count', confezione: 'count', confezioni: 'count',
  bottiglia: 'count', lattina: 'count', busta: 'count', barretta: 'count',
};
const STOP = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'di', 'del', 'della', 'dello', 'dei', 'degli', 'delle', 'd', 'da', 'anche', 'circa', 'tipo', 'po', 'un', 'uno', 'una', 'mio', 'mia', 'tutto', 'tutta']);
const ARTICLE_ONE = new Set(['un', 'uno', 'una']);
const MEAL_WORDS = { colazione: 'colazione', pranzo: 'pranzo', cena: 'cena', spuntino: 'spuntini', spuntini: 'spuntini', merenda: 'spuntini' };

function prepare(text) {
  // lowercase, strip accents, apostrophes → spaces, keep commas/periods for splitting
  return String(text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function rewriteQuantities(t) {
  return t
    .replace(/\b(un|uno) etto e mezzo\b/g, '150 grammi')
    .replace(/\b(\w+) etti e mezzo\b/g, (m, n) => { const v = parseItalianNumber(n); return v ? `${v * 100 + 50} grammi` : m; })
    .replace(/\bmezzo etto\b/g, '50 grammi')
    .replace(/\b(un|uno) chilo e mezzo\b/g, '1500 grammi')
    .replace(/\bmezzo (chilo|kg)\b/g, '500 grammi')
    .replace(/\bmezzo (litro)\b/g, '500 grammi')
    .replace(/\bun (etto|chilo|litro)\b/g, (m, u) => `${u === 'etto' ? 100 : 1000} grammi`)
    .replace(/(\d)\s*(g|gr|kg|ml)\b/g, '$1 $2');
}

function singularVariants(word) {
  const out = new Set([word]);
  if (word.endsWith('e')) { out.add(word.slice(0, -1) + 'a'); out.add(word.slice(0, -1) + 'i'); }
  if (word.endsWith('i')) { out.add(word.slice(0, -1) + 'o'); out.add(word.slice(0, -1) + 'e'); out.add(word.slice(0, -1) + 'a'); }
  if (word.endsWith('he')) out.add(word.slice(0, -2) + 'a');
  if (word.endsWith('hi')) out.add(word.slice(0, -2) + 'o');
  return [...out];
}

function findFood(words, foods) {
  // Try the whole phrase, then shorter prefixes; on each, the last word's singular/plural variants.
  for (let n = words.length; n >= 1; n--) {
    const head = words.slice(0, n - 1);
    for (const last of singularVariants(words[n - 1])) {
      const q = [...head, last].join(' ');
      if (q.length < 3) continue;
      const hits = searchFoods(q, foods, {}, 1);
      if (hits.length && matchScore(q, hits[0]) >= 40) return hits[0];
    }
  }
  return null;
}

function parsePiece(raw, foods) {
  const extra = [];
  let t = ` ${raw} `;
  if (/\b(al|col|con il) (pomodoro|sugo)\b/.test(t)) {
    t = t.replace(/\b(al|col|con il) (pomodoro|sugo)\b/, ' ');
    const passata = foods.find((f) => f.id === 'passata-pomodoro');
    if (passata) extra.push(passata);
  }
  let words = normalize(t).split(' ').filter(Boolean);
  if (!words.length) return { items: [], unknown: [] };

  let qty = null;
  let unit = null;
  let article = false;
  // quantity: first number word / digit, optionally followed by a unit word
  for (let i = 0; i < Math.min(words.length, 3); i++) {
    const v = parseItalianNumber(words[i]);
    if (v != null) {
      if (ARTICLE_ONE.has(words[i])) article = true;
      qty = v;
      const u = words[i + 1];
      if (u && u in UNIT_WORDS) { unit = UNIT_WORDS[u]; words.splice(i, 2); }
      else words.splice(i, 1);
      break;
    }
    if (words[i] in UNIT_WORDS) { qty = 1; unit = UNIT_WORDS[words[i]]; words.splice(i, 1); break; }
  }
  if (unit !== null) article = false;
  const foodWords = words.filter((w) => !STOP.has(w));
  const items = [];
  const food = foodWords.length ? findFood(foodWords, foods) : null;
  if (!food) return { items: [], unknown: [raw.trim()] };

  const portion = food.portion?.grams || 100;
  const countable = !!food.portion && /^\d/.test(food.portion.label);
  let grams;
  let how = 'detto';
  if (qty == null) {
    grams = portion; how = 'porzione';
  } else if (unit === 'count') {
    grams = qty * (food.portion?.grams || 100);
  } else if (unit === 'cucchiaio') {
    grams = qty * (food.group === 'condimenti' ? 10 : 15);
  } else if (typeof unit === 'number') {
    grams = qty * unit;
  } else if (article && !countable) {
    grams = portion; how = 'porzione';
  } else if (qty <= 10 && food.portion) {
    grams = qty * portion;
  } else if (qty <= 10) {
    grams = qty * 100;
  } else {
    grams = qty;
  }
  items.push({ food, grams: Math.round(grams), how, phrase: raw.trim() });
  for (const f of extra) items.push({ food: f, grams: f.portion?.grams || 100, how: 'porzione', phrase: raw.trim() });
  return { items, unknown: [] };
}

export function parseUtterance(text, foods, hour) {
  let t = rewriteQuantities(prepare(text));
  let meal = null;
  t = t.replace(/\b(?:a|per|come|di|la|il|lo)?\s*(colazione|pranzo|cena|spuntino|spuntini|merenda)\b/g, (m, w) => {
    meal ||= MEAL_WORDS[w];
    return ' , ';
  });
  t = t
    .replace(/\b(ho|abbiamo|hai)\s+(mangiato|preso|bevuto|fatto|consumato)\b/g, ' ')
    .replace(/\b(mangiato|bevuto|oggi|stamattina|stamani|stasera|stanotte|ieri|poi|ancora)\b/g, ' , ');
  const pieces = t.split(/\s*(?:,|;|\.|\be\b|\bed\b|\bpiu\b|\bcon\b|\binsieme a\b)\s*/).map((p) => p.trim()).filter(Boolean);
  const out = { meal: meal || mealForHour(hour), mealSaid: !!meal, items: [], unknown: [] };
  for (const p of pieces) {
    const r = parsePiece(p, foods);
    out.items.push(...r.items);
    out.unknown.push(...r.unknown);
  }
  return out;
}
