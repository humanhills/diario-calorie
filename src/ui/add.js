// Adding food: search sheet (local + web), grams sheet, manual entry.
import { store, commit, openSheet, sheetLayout, rerender, toast, currentRoute } from './app.js';
import { h, icon, ruler, numberField, segmented, put } from './components.js';
import { searchFoods } from '../lib/search.js';
import { searchOFF } from '../lib/off.js';
import { valuesFor, sumValues, normalize } from '../lib/nutrition.js';
import { computeNeeds } from '../lib/needs.js';
import { addEntry, updateEntry, removeEntry, newId } from '../lib/store.js';
import { dayKey, keyToDate, parseNumber, fmtInt, fmtNum, fmtDec, MEALS, MEAL_LABEL, mealForHour } from '../lib/format.js';

const MEAL_HOUR = { colazione: 8, pranzo: 13, spuntini: 16, cena: 20 };
const OFFLINE = 'Ricerca sul web non disponibile: controlla la connessione.';

// Time stamp for an entry: now for today, otherwise the meal's usual hour on that day.
export function entryTime(day, meal) {
  if (day === dayKey()) return new Date().toISOString();
  const d = keyToDate(day);
  d.setHours(MEAL_HOUR[meal] ?? 12, 0, 0, 0);
  return d.toISOString();
}

// The food behind an entry; for an entry whose food is gone, rebuild one from the entry.
export function entryFood(e) {
  const f = e.foodId ? store.food(e.foodId) : null;
  if (f) return f;
  if (!(e.grams > 0)) return null;
  const k = 100 / e.grams;
  const r1 = (n) => Math.round(n * k * 10) / 10;
  return { id: null, name: e.name, kcal: Math.round(e.kcal * k), carbs: r1(e.carbs), protein: r1(e.protein), fat: r1(e.fat), salt: e.salt == null ? null : Math.round(e.salt * k * 100) / 100, portion: null, step: null, source: 'entry' };
}

export function portionText(portion) {
  const label = /^[\d/]/.test(portion.label) ? portion.label : `1 ${portion.label}`;
  return `${label} · ${fmtNum(portion.grams)} g`;
}

const MEAL_ICON = { colazione: 'sun', pranzo: 'plate', spuntini: 'apple', cena: 'moon' };
const DIET_LABEL = { vegano: 'Vegano', vegetariano: 'Vegetariano' };

function mealPicker(current, onChange) {
  return segmented(MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m], icon: MEAL_ICON[m] })), current, onChange, { small: true, label: 'Pasto', cls: 'mealpick' });
}

// Salt in g: two decimals under 0,1 g (0,02 g), otherwise one.
export function fmtSalt(x) {
  return `${x > 0 && x < 0.1 ? fmtDec(x, 2) : fmtDec(x, 1)} g`;
}

// Prefill for an optional salt field (keeps 0,02 instead of rounding to 0).
function setSalt(field, x) {
  field.input.value = x == null ? '' : String(x).replace('.', ',');
}

function afterRefresh() {
  if (currentRoute().tab === 'oggi') rerender();
}

function sourceLine(food) {
  if (food.source === 'web') return 'Dal web · valori dell\u2019etichetta';
  if (food.source === 'user') return 'Dai tuoi alimenti';
  if (food.source === 'entry') return 'Valori della voce salvata';
  return 'Lista di base · valori indicativi';
}

function toggleFavorite(id) {
  let on = false;
  commit((s) => {
    on = !s.favorites.includes(id);
    s.favorites = on ? [...s.favorites, id] : s.favorites.filter((x) => x !== id);
  });
  return on;
}

function starButton(food) {
  if (!food.id) return null;
  const b = h('button', { class: 'iconbtn star', type: 'button', 'aria-pressed': String(store.state.favorites.includes(food.id)), 'aria-label': `Preferito: ${food.name}` }, icon('star'));
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.setAttribute('aria-pressed', String(toggleFavorite(food.id)));
  });
  return b;
}

function foodRow(food, onPick, { note, star = true } = {}) {
  const uses = store.state.usage[food.id];
  const bits = [];
  if (note) bits.push(note);
  else {
    if (uses) bits.push(uses === 1 ? 'Usato 1 volta' : `Usato ${uses} volte`);
    if (food.portion) bits.push(portionText(food.portion));
    if (!uses && food.source === 'base') bits.push('Lista di base');
    if (food.source === 'web' && !uses) bits.push('Dal web');
  }
  const row = h('div', { class: 'r', role: 'button', tabindex: '0' },
    star ? starButton(food) : null,
    h('div', { class: 'n' }, food.name, h('small', null, bits.join(' · '))),
    h('div', { class: 'kc num' }, fmtInt(food.kcal), h('small', null, 'kcal/100 g')));
  row.addEventListener('click', () => onPick(food));
  row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(food); } });
  return row;
}

// ---------- add choice ----------
const METHODS = [
  { id: 'voce', icon: 'mic', title: 'Voce', text: 'Dimmi cosa hai mangiato' },
  { id: 'barcode', icon: 'barcode', title: 'Codice a barre', text: 'Inquadra la confezione' },
  { id: 'cerca', icon: 'search', title: 'Cerca', text: 'Nei tuoi alimenti e sul web' },
  { id: 'mano', icon: 'pencil', title: 'A mano', text: 'Scrivi nome e valori' },
];

// How to add a food: voice, barcode, search or by hand, for the chosen meal.
export function openAddChoice({ day = dayKey(), meal = mealForHour(new Date().getHours()) } = {}) {
  return openSheet((sheet, close) => {
    const { head, body, foot } = sheetLayout(sheet, close, '');
    foot.remove();
    const h2 = head.querySelector('h2');
    let mealNow = meal;
    const title = () => h2.replaceChildren('Aggiungi a ', h('em', null, MEAL_LABEL[mealNow]));
    title();
    const last = store.state.lastAddMethod || 'cerca';
    put(body,
      mealPicker(mealNow, (m) => { mealNow = m; title(); }),
      h('div', { class: 'methods' }, METHODS.map((m) => h('button', {
        class: `method${m.id === last ? ' featured' : ''}`, type: 'button', 'data-method': m.id, onclick: () => pick(m.id),
      }, h('span', { class: 'big' }, icon(m.icon)), h('b', null, m.title), h('span', { class: 't' }, m.text)))),
      h('p', { class: 'note center', style: { marginTop: '14px' } }, 'Dopo ogni scelta vedi i valori per 100 g e scrivi i grammi che hai mangiato.'));

    function pick(id) {
      if (store.state.lastAddMethod !== id) commit((s) => { s.lastAddMethod = id; });
      close();
      const ctx = { day, meal: mealNow };
      if (id === 'cerca') openAddSheet(ctx);
      else if (id === 'mano') openManualSheet(ctx);
      else if (id === 'barcode') {
        import('./scan.js').then((m) => m.openScan(ctx)).catch(() => toast('Il lettore di codici a barre non è disponibile.'));
      } else {
        import('./voice.js').then((m) => m.openVoice(ctx)).catch(() => toast('La voce non è ancora disponibile.'));
      }
    }
  }, { label: 'Aggiungi cibo' });
}

// ---------- search sheet ----------
// onChoose(food, grams): pick a food for the caller instead of saving an entry (voice confirm).

export function openAddSheet({ day = dayKey(), meal, query = '', onChoose } = {}) {
  return openSheet((sheet, close) => {
    const { body } = sheetLayout(sheet, close, onChoose ? 'Scegli l\u2019alimento' : `Aggiungi a ${MEAL_LABEL[meal]}`);
    sheet.querySelector('.sheet-foot').remove();
    const input = h('input', { type: 'search', placeholder: 'Cerca un alimento', 'aria-label': 'Cerca un alimento', autocomplete: 'off', enterkeyhint: 'search', value: query, autofocus: true });
    const clear = h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Cancella', style: { width: '32px', height: '32px' }, hidden: !query }, icon('close'));
    const scan = h('button', { class: 'square', type: 'button', 'aria-label': 'Leggi il codice a barre' }, icon('barcode'));
    const local = h('div');
    const web = h('div');
    const manual = h('p', { class: 'center small muted', style: { margin: '22px 0 8px' } }, 'Non lo trovi? ',
      h('button', { class: 'link', type: 'button', onclick: () => openManualSheet({ day, meal, name: input.value.trim(), onDone: close }) }, 'Inseriscilo a mano'));
    put(body, h('div', { class: 'searchbar' }, h('div', { class: 'input' }, icon('search'), input, clear), scan), local, web, onChoose ? null : manual);

    let ctrl = null;
    let timer = null;
    close.onClose(() => { ctrl?.abort(); clearTimeout(timer); });

    const pick = (food) => {
      if (food.source === 'web') saveWebFood(food);
      openGramsSheet({ food: store.food(food.id) || food, day, meal, onDone: close, onChoose });
    };

    function renderLocal(q) {
      const results = searchFoods(q, store.allFoods(), { favorites: store.state.favorites, usage: store.state.usage });
      local.replaceChildren();
      if (!results.length) {
        if (!normalize(q)) local.append(h('p', { class: 'note', style: { margin: '16px 2px' } }, 'Scrivi il nome di un alimento, per esempio pasta, mela o yogurt. Qui troverai i tuoi preferiti e quelli che usi più spesso.'));
        else local.append(h('p', { class: 'note', style: { margin: '16px 2px' } }, 'Nessun alimento della lista corrisponde.'));
        return results;
      }
      local.append(h('p', { class: 'section-title' }, normalize(q) ? 'I tuoi alimenti' : 'Preferiti e più usati'),
        h('div', { class: 'panel list' }, results.map((f) => foodRow(f, pick))));
      return results;
    }

    function renderWeb(q, localIds) {
      ctrl?.abort();
      clearTimeout(timer);
      web.replaceChildren();
      if (normalize(q).length < 3) return;
      const title = h('p', { class: 'section-title' }, icon('globe', 'ar'), 'Dal web');
      if (navigator.onLine === false) {
        web.append(title, h('p', { class: 'note' }, OFFLINE));
        return;
      }
      const panel = h('div', { class: 'panel list', 'aria-busy': 'true' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }));
      web.append(title, panel);
      timer = setTimeout(async () => {
        const my = (ctrl = new AbortController());
        try {
          const found = (await searchOFF(q, { signal: my.signal })).filter((f) => !localIds.has(f.id));
          if (my.signal.aborted) return;
          panel.removeAttribute('aria-busy');
          if (!found.length) {
            panel.replaceWith(h('p', { class: 'note' }, 'Nessun prodotto trovato sul web.'));
            return;
          }
          panel.replaceChildren(...found.slice(0, 12).map((f) => foodRow(f, pick, { note: f.portion ? `Prodotto confezionato · ${fmtNum(f.portion.grams)} g` : 'Prodotto confezionato', star: false })));
          web.append(h('p', { class: 'note', style: { margin: '8px 2px' } }, 'Valori da Open Food Facts, presi dalle etichette.'));
        } catch (e) {
          if (my.signal.aborted || e?.name === 'AbortError') return;
          panel.replaceWith(h('p', { class: 'note' }, OFFLINE));
        }
      }, 300);
    }

    function update() {
      const q = input.value;
      clear.hidden = !q;
      const results = renderLocal(q);
      renderWeb(q, new Set(results.map((f) => f.id)));
    }
    input.addEventListener('input', update);
    clear.addEventListener('click', () => { input.value = ''; update(); input.focus(); });
    scan.addEventListener('click', () => {
      import('./scan.js')
        .then((m) => m.openScanSheet({ onFood: (food) => { saveWebFood(food); openGramsSheet({ food: store.food(food.id) || food, day, meal, onDone: close, onChoose }); }, onManual: () => openManualSheet({ day, meal, onDone: close }) }))
        .catch(() => toast('Il lettore di codici a barre non è disponibile.'));
    });
    update();
  }, { label: 'Aggiungi un alimento' });
}

// Store a web product among the user's foods (once).
export function saveWebFood(food) {
  if (store.food(food.id)) return;
  commit((s) => { s.foods.push({ ...food }); });
}

// ---------- grams sheet ----------
export function openGramsSheet({ food, day = dayKey(), meal, entry, onDone, onChoose, grams: startGrams, onChangeFood }) {
  return openSheet((sheet, close) => {
    const editing = !!entry;
    const { head, body, foot } = sheetLayout(sheet, close, editing ? 'Modifica' : 'Quanti grammi');
    const star = starButton(food);
    if (star) head.insertBefore(star, head.lastChild);

    let mealNow = entry?.meal ?? meal;
    const step = food.step || 10;
    const start = startGrams ?? entry?.grams ?? food.portion?.grams ?? 100;
    const input = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(start).replace(/\./g, ''), 'aria-label': 'Grammi', autocomplete: 'off' });
    const minus = h('button', { class: 'step', type: 'button', 'aria-label': `Togli ${step} g` }, icon('minus'));
    const plus = h('button', { class: 'step', type: 'button', 'aria-label': `Aggiungi ${step} g` }, icon('plus'));
    const chipDefs = [];
    if (food.portion) chipDefs.push({ g: food.portion.grams, label: portionText(food.portion) });
    for (const g of [100, 200]) if (!chipDefs.some((c) => c.g === g)) chipDefs.push({ g, label: `${g} g` });
    const chips = chipDefs.map((c) => h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onclick: () => setGrams(c.g) }, c.label));

    const tbody = h('tbody');
    const thGrams = h('th', { class: 'hl' });
    const after = h('div', { style: { marginTop: '18px' } });
    const main = h('button', { class: 'btn', type: 'button' });

    put(body, 
      h('div', { class: 'food-h' }, h('div', { class: 'grow' },
        h('h2', null, food.name),
        h('p', { class: 'sub' }, sourceLine(food), DIET_LABEL[food.diet] ? h('span', { class: 'vg' }, icon('leaf'), DIET_LABEL[food.diet]) : null))),
      h('div', { class: 'panel grams' }, minus, h('div', { style: { display: 'flex', alignItems: 'baseline', flex: '1', justifyContent: 'center' } }, input, h('span', { class: 'u' }, 'g')), plus),
      h('div', { class: 'chips', style: { marginTop: '10px' } }, chips),
      h('div', { class: 'panel pad', style: { marginTop: '14px' } }, h('table', { class: 'label-table ntab num' }, h('thead', null, h('tr', null, h('th', null, 'Valori'), h('th', null, 'per 100 g'), thGrams)), tbody)),
      onChoose ? null : h('p', { class: 'section-title' }, 'Pasto'),
      onChoose ? null : mealPicker(mealNow, (m) => { mealNow = m; refresh(); }),
      onChoose ? null : after,
      onChangeFood ? h('p', { class: 'center', style: { marginTop: '18px' } }, h('button', { class: 'link', type: 'button', onclick: () => { close(); onChangeFood(); } }, 'Non è questo? Cambia alimento')) : null);
    input.style.width = '5ch';
    foot.append(main);
    if (editing) {
      foot.append(h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: del }, 'Elimina'));
    }

    function grams() {
      const g = parseNumber(input.value);
      return Number.isFinite(g) && g > 0 && g <= 5000 ? g : null;
    }
    function setGrams(g) {
      input.value = fmtNum(Math.max(1, Math.round(g * 10) / 10)).replace(/\./g, '');
      refresh();
    }
    minus.addEventListener('click', () => setGrams(Math.max(step, (grams() ?? step) - step)));
    plus.addEventListener('click', () => setGrams((grams() ?? 0) + step));
    input.addEventListener('input', refresh);
    input.addEventListener('focus', () => input.select());

    function refresh() {
      const g = grams();
      input.style.width = `${Math.max(3, input.value.length + 0.5)}ch`;
      for (const [i, c] of chipDefs.entries()) chips[i].setAttribute('aria-pressed', String(g === c.g));
      const v = g ? valuesFor(food, g) : null;
      thGrams.textContent = g ? `per ${fmtNum(g)} g` : 'per — g';
      const sw = (c) => { const i = h('i'); i.style.background = c; return i; };
      const saltKnown = food.salt != null;
      const row = (color, name, per100, perG) => h('tr', null, h('td', null, sw(color), name),
        h('td', { class: per100 == null ? 'na' : 'p' }, per100 ?? 'non indicato'),
        h('td', { class: per100 == null ? 'na' : 'hl' }, per100 == null ? 'non indicato' : (perG ?? '—')));
      const gr = (x) => (x == null ? null : `${fmtDec(x)} g`);
      tbody.replaceChildren(
        row('var(--orange)', 'Calorie', `${fmtInt(food.kcal)} kcal`, v ? `${fmtInt(v.kcal)} kcal` : null),
        row('var(--carb)', 'Carboidrati', gr(food.carbs || 0), gr(v?.carbs)),
        row('var(--prot)', 'Proteine', gr(food.protein || 0), gr(v?.protein)),
        row('var(--fat)', 'Grassi', gr(food.fat || 0), gr(v?.fat)),
        row('var(--salt)', 'Sale', saltKnown ? fmtSalt(food.salt) : null, v && saltKnown ? fmtSalt(v.salt) : null));
      // the day after this change
      const target = computeNeeds(store.state.profile, dayKey()).target;
      const others = (store.state.days[day] || []).filter((e) => e.id !== entry?.id);
      const segs = MEALS.map((m) => ({ meal: m, kcal: sumValues(others.filter((e) => e.meal === m)).kcal + (m === mealNow && v ? v.kcal : 0) }));
      const tot = segs.reduce((s, x) => s + x.kcal, 0);
      after.replaceChildren(
        h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', marginBottom: '8px' } },
          h('span', { class: 'muted' }, 'Dopo questo'), h('b', { class: tot > target ? 'num over-text' : 'num' }, `${fmtInt(tot)} di ${fmtInt(target)} kcal`)),
        ruler(segs, target, { thin: true }));
      main.disabled = !g;
      main.textContent = g ? `${onChoose ? 'Usa' : editing ? 'Salva' : 'Aggiungi'} · ${fmtInt(v.kcal)} kcal` : 'Scrivi i grammi';
    }

    main.addEventListener('click', () => {
      const g = grams();
      if (!g) return;
      const v = valuesFor(food, g);
      if (onChoose) {
        close();
        onDone?.();
        onChoose(food, g);
        return;
      }
      if (editing) {
        commit((s) => updateEntry(s, day, entry.id, { grams: g, meal: mealNow, ...v }));
        toast('Modifica salvata');
      } else {
        const e = { id: newId('e'), foodId: food.id, name: food.name, grams: g, ...v, meal: mealNow, at: entryTime(day, mealNow) };
        commit((s) => addEntry(s, e));
        toast(`Aggiunto a ${MEAL_LABEL[mealNow]}: ${food.name}`);
      }
      close();
      onDone?.();
      afterRefresh();
    });

    function del() {
      commit((s) => removeEntry(s, day, entry.id));
      toast(`Eliminato: ${entry.name}`);
      close();
      afterRefresh();
    }
    refresh();
  }, { label: food.name });
}

// ---------- manual entry ----------
export function openManualSheet({ day = dayKey(), meal, name = '', entry, onDone }) {
  return openSheet((sheet, close) => {
    const editing = !!entry;
    const { body, foot } = sheetLayout(sheet, close, editing ? 'Modifica' : 'Inserisci a mano');
    let mealNow = entry?.meal ?? meal;
    let per100 = false;

    const nameInput = h('input', { type: 'text', id: 'm-name', value: entry?.name ?? name, autocomplete: 'off', enterkeyhint: 'next', autofocus: !editing && !name });
    const nameErr = h('p', { class: 'err', hidden: true });
    const nameField = h('label', { class: 'field', for: 'm-name' }, h('span', { class: 'lbl' }, 'Nome'), h('div', { class: 'input' }, nameInput), nameErr);
    const kcal = numberField({ label: 'Calorie', value: entry?.kcal, unit: 'kcal', min: 0, max: 5000, error: 'Inserisci le calorie, da 0 a 5.000' });
    const carbs = numberField({ label: 'Carboidrati', value: entry?.carbs, unit: 'g', min: 0, max: 1000, decimals: 1, placeholder: '0' });
    const protein = numberField({ label: 'Proteine', value: entry?.protein, unit: 'g', min: 0, max: 1000, decimals: 1, placeholder: '0' });
    const fat = numberField({ label: 'Grassi', value: entry?.fat, unit: 'g', min: 0, max: 1000, decimals: 1, placeholder: '0' });
    const salt = numberField({ label: 'Sale', unit: 'g', min: 0, max: 100, decimals: 2, placeholder: '0', error: 'Da 0 a 100 g, al massimo due decimali' });
    setSalt(salt, entry?.salt || null);
    const grams = numberField({ label: 'Quanti grammi hai mangiato', unit: 'g', min: 1, max: 5000, decimals: 1, error: 'Inserisci i grammi, da 1 a 5.000' });
    const intro = h('p', { class: 'note' }, 'Scrivi i valori della porzione che hai mangiato. Carboidrati, proteine, grassi e sale sono facoltativi.');
    const check = h('span', { class: 'check', role: 'checkbox', 'aria-checked': 'false' }, icon('check'));
    const saveRow = h('button', { type: 'button', class: 'choice', style: { alignItems: 'center' } }, check,
      h('div', null, h('b', null, 'Salva tra i miei alimenti'), h('span', null, 'Allora scrivi i valori per 100 g, come sull\u2019etichetta')));
    saveRow.addEventListener('click', () => {
      per100 = !per100;
      check.setAttribute('aria-checked', String(per100));
      sync();
    });
    function sync() {
      grams.el.hidden = !per100;
      intro.textContent = per100
        ? 'Scrivi i valori per 100 g e i grammi che hai mangiato: il calcolo lo faccio io.'
        : 'Scrivi i valori della porzione che hai mangiato. Carboidrati, proteine, grassi e sale sono facoltativi.';
      kcal.el.querySelector('.lbl').textContent = per100 ? 'Calorie per 100 g' : 'Calorie';
    }

    put(body, h('div', { class: 'stack' },
      nameField, intro, kcal.el,
      h('div', { class: 'grid-2' }, carbs.el, protein.el, fat.el, salt.el),
      editing ? null : saveRow,
      grams.el,
      h('p', { class: 'section-title' }, 'Pasto'),
      mealPicker(mealNow, (m) => { mealNow = m; })));
    sync();

    const main = h('button', { class: 'btn', type: 'button' }, editing ? 'Salva' : 'Aggiungi');
    foot.append(main);
    if (editing) foot.append(h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: () => {
      commit((s) => removeEntry(s, day, entry.id));
      toast(`Eliminato: ${entry.name}`);
      close();
      afterRefresh();
    } }, 'Elimina'));

    const optional = (f) => {
      if (!f.input.value.trim()) { f.setError(null); return 0; }
      return f.check();
    };
    main.addEventListener('click', () => {
      const nm = nameInput.value.trim();
      nameErr.hidden = !!nm;
      nameErr.textContent = nm ? '' : 'Scrivi il nome di quello che hai mangiato';
      const k = kcal.check();
      const c = optional(carbs);
      const p = optional(protein);
      const f = optional(fat);
      const sa = optional(salt);
      const saltGiven = !!salt.input.value.trim();
      const g = per100 ? grams.check() : null;
      if (!nm || k == null || c == null || p == null || f == null || sa == null || (per100 && g == null)) return;

      if (editing) {
        commit((s) => updateEntry(s, day, entry.id, { name: nm, kcal: Math.round(k), carbs: c, protein: p, fat: f, salt: sa, meal: mealNow }));
        toast('Modifica salvata');
      } else if (per100) {
        const food = { id: newId('u'), name: nm, group: 'altro', roles: [], kcal: Math.round(k), carbs: c, protein: p, fat: f, salt: saltGiven ? sa : null, portion: null, min: null, max: null, step: null, synonyms: [], source: 'user' };
        const e = { id: newId('e'), foodId: food.id, name: nm, grams: g, ...valuesFor(food, g), meal: mealNow, at: entryTime(day, mealNow) };
        commit((s) => { s.foods.push(food); addEntry(s, e); });
        toast(`Aggiunto e salvato tra i tuoi alimenti: ${nm}`);
      } else {
        const e = { id: newId('e'), foodId: null, name: nm, grams: null, kcal: Math.round(k), carbs: c, protein: p, fat: f, salt: sa, meal: mealNow, at: entryTime(day, mealNow) };
        commit((s) => addEntry(s, e));
        toast(`Aggiunto a ${MEAL_LABEL[mealNow]}: ${nm}`);
      }
      close();
      onDone?.();
      afterRefresh();
    });
  }, { label: 'Inserisci a mano' });
}
