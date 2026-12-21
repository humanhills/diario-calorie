// "Alimenti": the food list, favourites and the food editor.
import { store, commit, openSheet, sheetLayout, rerender, toast, confirmSheet } from './app.js';
import { h, icon, numberField, topbar, tiles, put } from './components.js';
import { portionText } from './add.js';
import { GROUPS, BASE_FOODS } from '../data/foods.js';
import { searchFoods } from '../lib/search.js';
import { normalize } from '../lib/nutrition.js';
import { newId } from '../lib/store.js';
import { fmtInt } from '../lib/format.js';

const FILTERS = [
  { value: 'tutti', label: 'Tutti', icon: 'foods' },
  { value: 'preferiti', label: 'Preferiti', icon: 'star' },
  { value: 'vegani', label: 'Vegani', icon: 'leaf' },
  { value: 'vegetariani', label: 'Vegetariani', icon: 'milk' },
  { value: 'miei', label: 'Miei', icon: 'user' },
  { value: 'web', label: 'Dal web', icon: 'globe' },
];
const SOURCE = { base: 'Lista di base', web: 'Dal web', user: 'Aggiunto da te' };
const ui = { filter: 'tutti', query: '' };

export function render(root) {
  renderFoods(root);
}

export function renderFoods(root) {
  const input = h('input', { type: 'search', placeholder: 'Cerca tra gli alimenti', 'aria-label': 'Cerca tra gli alimenti', autocomplete: 'off', value: ui.query });
  const list = h('div');
  const filters = tiles(FILTERS, ui.filter, (v) => { ui.filter = v; fill(); }, { label: 'Mostra' });

  put(root, 
    topbar('Alimenti', { left: true, right: h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Nuovo alimento', onclick: () => openFoodEditor(null) }, icon('plus')) }),
    h('div', { class: 'input' }, icon('search'), input),
    h('div', { style: { marginTop: '12px' } }, filters),
    list);

  input.addEventListener('input', () => { ui.query = input.value; fill(); });

  function fill() {
    const s = store.state;
    let foods = store.allFoods();
    if (ui.filter === 'preferiti') foods = foods.filter((f) => s.favorites.includes(f.id));
    if (ui.filter === 'miei') foods = foods.filter((f) => f.source === 'user' || s.overrides[f.id]);
    if (ui.filter === 'web') foods = foods.filter((f) => f.source === 'web');
    if (ui.filter === 'vegani') foods = foods.filter((f) => f.diet === 'vegano');
    if (ui.filter === 'vegetariani') foods = foods.filter((f) => f.diet === 'vegano' || f.diet === 'vegetariano');
    if (normalize(ui.query)) foods = searchFoods(ui.query, foods, {}, 500);
    list.replaceChildren();
    if (!foods.length) {
      const msg = {
        preferiti: 'Nessun preferito. Tocca la stella accanto a un alimento: lo troverai in cima quando aggiungi qualcosa.',
        miei: 'Qui trovi gli alimenti che aggiungi o modifichi tu. Tocca + per crearne uno.',
        web: 'Qui trovi i prodotti presi da internet o dal codice a barre.',
        vegani: 'Nessun alimento vegano.',
        vegetariani: 'Nessun alimento vegetariano.',
      }[ui.filter];
      list.append(h('p', { class: 'note', style: { margin: '24px 4px' } }, normalize(ui.query) ? 'Nessun alimento trovato.' : msg));
    } else if (normalize(ui.query)) {
      list.append(h('div', { class: 'panel list', style: { marginTop: '14px' } }, foods.map(row)));
    } else {
      for (const g of GROUPS) {
        const items = foods.filter((f) => (f.group || 'altro') === g.id).sort((a, b) => a.name.localeCompare(b.name, 'it'));
        if (!items.length) continue;
        list.append(h('p', { class: 'section-title' }, g.label), h('div', { class: 'panel list' }, items.map(row)));
      }
    }
    const hidden = Object.values(s.overrides).filter((o) => o.hidden).length;
    list.append(h('p', { class: 'note', style: { margin: '18px 4px 0' } }, 'I valori sono medi: puoi correggerli con l\u2019etichetta del prodotto che compri.'));
    if (hidden && ui.filter === 'tutti') {
      list.append(h('p', { class: 'note', style: { margin: '10px 4px 0' } },
        hidden === 1 ? 'Hai eliminato 1 alimento della lista di base. ' : `Hai eliminato ${hidden} alimenti della lista di base. `,
        h('button', { class: 'link', type: 'button', onclick: restoreHidden }, 'Rimettili')));
    }
  }
  fill();
}

function restoreHidden() {
  commit((s) => {
    for (const [id, o] of Object.entries(s.overrides)) if (o.hidden) delete s.overrides[id];
  });
  toast('Alimenti rimessi nella lista');
  rerender();
}

function row(food) {
  const fav = store.state.favorites.includes(food.id);
  const star = h('button', { class: 'iconbtn star', type: 'button', 'aria-pressed': String(fav), 'aria-label': `Preferito: ${food.name}` }, icon('star'));
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    let on = false;
    commit((s) => {
      on = !s.favorites.includes(food.id);
      s.favorites = on ? [...s.favorites, food.id] : s.favorites.filter((x) => x !== food.id);
    });
    star.setAttribute('aria-pressed', String(on));
  });
  const bits = [store.state.overrides[food.id] ? 'Modificato da te' : SOURCE[food.source] || ''];
  if (food.portion) bits.push(portionText(food.portion));
  const r = h('div', { class: 'r', role: 'button', tabindex: '0' }, star,
    h('div', { class: 'n' }, food.name, h('small', null, bits.filter(Boolean).join(' · '))),
    h('div', { class: 'kc num' }, fmtInt(food.kcal), h('small', null, 'kcal/100 g')));
  r.addEventListener('click', () => openFoodEditor(food));
  r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFoodEditor(food); } });
  return r;
}

// ---------- editor ----------
export function openFoodEditor(food) {
  const isNew = !food;
  const base = food && food.source === 'base' ? BASE_FOODS.find((b) => b.id === food.id) : null;
  return openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, isNew ? 'Nuovo alimento' : 'Modifica alimento');
    const text = (id, label, value, hint) => {
      const input = h('input', { type: 'text', id, value: value ?? '', autocomplete: 'off' });
      const err = h('p', { class: 'err', hidden: true });
      return { input, err, el: h('label', { class: 'field', for: id }, h('span', { class: 'lbl' }, label), h('div', { class: 'input' }, input), hint ? h('p', { class: 'hint' }, hint) : null, err) };
    };
    const name = text('fe-name', 'Nome', food?.name);
    const group = h('select', { id: 'fe-group' }, GROUPS.map((g) => h('option', { value: g.id, selected: (food?.group || 'altro') === g.id }, g.label)));
    const kcal = numberField({ label: 'Calorie', value: food?.kcal, unit: 'kcal', min: 0, max: 900, error: 'Inserisci le calorie per 100 g, da 0 a 900' });
    const carbs = numberField({ label: 'Carboidrati', value: food?.carbs, unit: 'g', min: 0, max: 100, decimals: 1, error: 'Da 0 a 100 g' });
    const protein = numberField({ label: 'Proteine', value: food?.protein, unit: 'g', min: 0, max: 100, decimals: 1, error: 'Da 0 a 100 g' });
    const fat = numberField({ label: 'Grassi', value: food?.fat, unit: 'g', min: 0, max: 100, decimals: 1, error: 'Da 0 a 100 g' });
    const salt = numberField({ label: 'Sale', unit: 'g', min: 0, max: 100, decimals: 2, placeholder: 'facoltativo', error: 'Da 0 a 100 g, al massimo due decimali' });
    salt.input.value = food?.salt == null ? '' : String(food.salt).replace('.', ',');
    const pLabel = text('fe-plabel', 'Porzione tipica', food?.portion?.label, 'Facoltativa, per esempio “1 vasetto” o “porzione”.');
    const pGrams = numberField({ label: 'Grammi della porzione', value: food?.portion?.grams, unit: 'g', min: 1, max: 2000, decimals: 1, error: 'Da 1 a 2.000 g' });
    const syn = text('fe-syn', 'Altri nomi', (food?.synonyms || []).join(', '), 'Separati da virgole: aiutano la ricerca e la voce.');

    body.append(h('div', { class: 'stack' },
      name.el,
      h('label', { class: 'field', for: 'fe-group' }, h('span', { class: 'lbl' }, 'Gruppo'), h('div', { class: 'input' }, group)),
      h('p', { class: 'section-title', style: { margin: '18px 2px 0' } }, 'Valori per 100 g'),
      kcal.el,
      h('div', { class: 'grid-2' }, carbs.el, protein.el, fat.el, salt.el),
      h('div', { class: 'grid-2' }, pLabel.el, pGrams.el),
      syn.el,
      h('p', { class: 'note' }, 'I pasti già registrati non cambiano: ognuno tiene i valori del momento in cui l\u2019hai aggiunto.')));

    const save = h('button', { class: 'btn', type: 'button' }, 'Salva');
    foot.append(save);
    if (base && store.state.overrides[food.id]) {
      foot.append(h('button', { class: 'btn ghost', type: 'button', style: { marginTop: '10px' }, onclick: () => {
        commit((s) => { delete s.overrides[food.id]; });
        toast('Valori originali ripristinati');
        close();
        rerender();
      } }, 'Ripristina i valori originali'));
    }
    if (!isNew) foot.append(h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: del }, 'Elimina'));

    save.addEventListener('click', () => {
      const nm = name.input.value.trim();
      name.err.hidden = !!nm;
      name.err.textContent = nm ? '' : 'Scrivi il nome';
      const k = kcal.check();
      const c = carbs.check();
      const p = protein.check();
      const f = fat.check();
      const saltGiven = !!salt.input.value.trim();
      const sa = saltGiven ? salt.check() : null;
      if (saltGiven && sa == null) return;
      const pl = pLabel.input.value.trim();
      let portion = null;
      if (pl || pGrams.input.value.trim()) {
        const g = pGrams.check();
        if (g == null) return;
        portion = { label: pl || 'porzione', grams: g };
      }
      if (!nm || k == null || c == null || p == null || f == null) return;
      const synonyms = syn.input.value.split(',').map((x) => x.trim()).filter(Boolean);
      const values = { name: nm, group: group.value, kcal: Math.round(k), carbs: c, protein: p, fat: f, salt: sa, portion, synonyms };
      if (isNew) {
        commit((s) => { s.foods.push({ id: newId('u'), roles: [], min: null, max: null, step: null, source: 'user', ...values }); });
        toast(`Aggiunto: ${nm}`);
      } else if (base) {
        const diff = {};
        for (const [key, v] of Object.entries(values)) if (JSON.stringify(v) !== JSON.stringify(base[key])) diff[key] = v;
        commit((s) => {
          if (Object.keys(diff).length) s.overrides[food.id] = diff;
          else delete s.overrides[food.id];
        });
        toast('Alimento aggiornato');
      } else {
        commit((s) => {
          const i = s.foods.findIndex((x) => x.id === food.id);
          if (i >= 0) s.foods[i] = { ...s.foods[i], ...values };
        });
        toast('Alimento aggiornato');
      }
      close();
      rerender();
    });

    async function del() {
      const ok = await confirmSheet({ title: 'Eliminare l\u2019alimento?', text: `“${food.name}” non comparirà più nella ricerca. I pasti già registrati restano come sono.`, yes: 'Elimina', danger: true });
      if (!ok) return;
      commit((s) => {
        if (base) s.overrides[food.id] = { hidden: true };
        else s.foods = s.foods.filter((x) => x.id !== food.id);
        s.favorites = s.favorites.filter((x) => x !== food.id);
        s.likes = (s.likes || []).filter((x) => x !== food.id);
      });
      toast(`Eliminato: ${food.name}`);
      close();
      rerender();
    }
  }, { label: isNew ? 'Nuovo alimento' : food.name });
}
