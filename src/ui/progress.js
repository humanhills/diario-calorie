// "Progressi" (from Profilo): weight history with a chart, and dated progress photos.
import { store, commit, openSheet, sheetLayout, rerender, toast, confirmSheet, navigate } from './app.js';
import { h, icon, numberField, segmented, topbar, lineChart, put } from './components.js';
import { refreshPlanTargets } from './plan.js';
import { addWeight, removeById, newId } from '../lib/store.js';
import { weightChange } from '../lib/health.js';
import { computeNeeds } from '../lib/needs.js';
import { savePhoto, getPhoto, deletePhoto, resizeImage } from '../lib/photos.js';
import { dayKey, daysBetween, fmtInt, fmtNum, fmtDec, fmtDateShort, fmtDayMonth } from '../lib/format.js';

const ui = { tab: 'peso' };
const PHOTO_ERR = 'Non riesco a salvare la foto su questo telefono.';
let urls = [];

export function render(root) {
  const body = h('div');
  const seg = segmented([{ value: 'peso', label: 'Peso' }, { value: 'foto', label: 'Foto' }], ui.tab, (v) => { ui.tab = v; fill(); }, { label: 'Mostra' });
  put(root, topbar('Progressi', { back: () => navigate('profilo') }), h('div', { style: { margin: '4px 0 12px' } }, seg), body);
  function fill() {
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
    body.replaceChildren();
    if (ui.tab === 'peso') renderWeight(body);
    else renderPhotos(body);
  }
  fill();
}

// ---------- weight ----------
const signed = (d) => `${d > 0 ? '+' : d < 0 ? '\u2212' : '\u00b1'}${fmtDec(Math.abs(d))}`;

// Whether a change goes the way the goal wants (lose: down, gain: up).
function goodWay(delta) {
  const t = store.state.profile?.goal?.type;
  if (t === 'lose') return delta <= 0;
  if (t === 'gain') return delta >= 0;
  return Math.abs(delta) <= 1;
}

function renderWeight(root) {
  const weights = store.state.weights;
  const ch = weightChange(weights);
  const addBtn = h('button', { class: 'btn', id: 'new-weight', type: 'button', onclick: () => openWeightSheet() }, icon('scale'), 'Nuovo peso');
  if (!ch) {
    put(root, h('div', { class: 'card pad' }, h('p', { class: 'note' }, 'Ancora nessun peso. Pesati e scrivilo qui: vedrai il grafico dei tuoi progressi.')), h('div', { style: { marginTop: '12px' } }, addBtn));
    return;
  }
  const { latest, first, delta } = ch;
  const n = computeNeeds(store.state.profile, dayKey());
  const goal = store.state.profile?.goal?.type;
  const sorted = weights.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const refLines = goal === 'lose' || goal === 'gain'
    ? [{ y: n.targetWeight, color: 'var(--orange)', label: `obiettivo ${fmtNum(n.targetWeight)}` }]
    : [];
  const xLabels = sorted.length > 1
    ? [{ x: 0, label: fmtDayMonth(first.date) }, { x: daysBetween(first.date, latest.date), label: fmtDayMonth(latest.date) }]
    : [];
  const chart = lineChart({
    series: [{ points: sorted.map((w) => ({ x: daysBetween(first.date, w.date), y: w.kg })), color: 'var(--green)' }],
    refLines, xLabels, height: 150, yFmt: fmtNum, label: 'Andamento del peso',
  });
  const pill = sorted.length > 1
    ? h('span', { class: `pill ${goodWay(delta) ? 'ok' : 'warn'}` }, `${signed(delta)} kg dal ${fmtDayMonth(first.date)}`)
    : null;

  const card = h('div', { class: 'card pad' },
    h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      h('div', { class: 'grow' }, h('div', { class: 'xs muted', style: { fontWeight: '700' } }, latest.date === dayKey() ? 'Oggi' : fmtDateShort(latest.date)),
        h('div', { class: 'wbig' }, h('b', { class: 'num' }, fmtDec(latest.kg)), h('span', null, 'kg'))),
      pill),
    h('div', { style: { marginTop: '10px' } }, chart));

  const rows = sorted.slice().reverse().map((w, i, arr) => {
    const prev = arr[i + 1];
    const d = prev ? Math.round((w.kg - prev.kg) * 10) / 10 : null;
    return h('button', { class: 'li', type: 'button', onclick: () => openWeightSheet(w) },
      h('span', { class: 't' }, fmtDateShort(w.date)),
      h('span', { class: 'v num' }, `${fmtDec(w.kg)} kg`),
      h('span', { class: `d num ${d == null ? '' : goodWay(d) ? 'ok' : 'warn'}` }, d == null ? 'Inizio' : signed(d)));
  });
  put(root, card, h('div', { style: { marginTop: '12px' } }, addBtn),
    h('p', { class: 'section-title' }, 'Misure'),
    h('div', { class: 'card wlist stag' }, rows));
}

// Saves a weight; when it is the latest it also becomes the profile weight.
function openWeightSheet(entry) {
  const editing = !!entry;
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, editing ? 'Modifica peso' : 'Nuovo peso');
    const last = weightChange(store.state.weights)?.latest;
    const kg = numberField({ id: 'w-kg', label: 'Peso', value: entry?.kg ?? last?.kg ?? store.state.profile?.weight, unit: 'kg', min: 35, max: 300, decimals: 1, error: 'Inserisci un peso tra 35 e 300 kg, con al massimo un decimale' });
    const date = h('input', { type: 'date', id: 'w-date', max: dayKey(), value: entry?.date ?? dayKey() });
    const dateErr = h('p', { class: 'err', hidden: true });
    put(body, h('div', { class: 'stack' }, kg.el,
      h('label', { class: 'field', for: 'w-date' }, h('span', { class: 'lbl' }, 'Data'), h('div', { class: 'input' }, date), dateErr),
      h('p', { class: 'note' }, 'Il peso più recente aggiorna il tuo profilo e il fabbisogno di ogni giorno.')));
    const save = h('button', { class: 'btn', type: 'button' }, 'Salva');
    foot.append(save);
    if (editing) foot.append(h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: del }, 'Elimina'));

    save.addEventListener('click', () => {
      const k = kg.check();
      const d = date.value;
      const badDate = !d || d > dayKey();
      dateErr.hidden = !badDate;
      dateErr.textContent = badDate ? 'Scegli una data di oggi o passata' : '';
      if (k == null || badDate) return;
      let latest = false;
      commit((s) => {
        if (editing) removeById(s, 'weights', entry.id);
        latest = addWeight(s, { date: d, kg: k }).latest;
        if (latest && s.profile) s.profile = { ...s.profile, weight: k };
      });
      close();
      if (latest) afterProfileWeight();
      else toast('Peso salvato');
      rerender();
    });

    async function del() {
      const ok = await confirmSheet({ title: 'Eliminare questo peso?', text: `${fmtDec(entry.kg)} kg del ${fmtDateShort(entry.date)}.`, yes: 'Elimina', danger: true });
      if (!ok) return;
      const wasLatest = weightChange(store.state.weights)?.latest?.id === entry.id;
      commit((s) => {
        removeById(s, 'weights', entry.id);
        const now = weightChange(s.weights)?.latest;
        if (wasLatest && now && s.profile) s.profile = { ...s.profile, weight: now.kg };
      });
      close();
      if (wasLatest && store.state.weights.length) afterProfileWeight();
      else toast('Peso eliminato');
      rerender();
    }
  }, { label: editing ? 'Modifica peso' : 'Nuovo peso' });
}

function afterProfileWeight() {
  refreshPlanTargets();
  const n = computeNeeds(store.state.profile, dayKey());
  toast(`Fabbisogno aggiornato: ${fmtInt(n.target)} kcal`);
}

// ---------- photos ----------
function weightOn(date) {
  return store.state.weights.find((w) => w.date === date)?.kg ?? null;
}

function sortedPhotos() {
  return store.state.progressPhotos.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

async function photoUrl(photoId) {
  const blob = await getPhoto(photoId);
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
}

function renderPhotos(root) {
  const input = h('input', { type: 'file', id: 'photo-input', accept: 'image/*', hidden: true });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const blob = await resizeImage(file, 1280);
      openNewPhoto(blob);
    } catch {
      toast('Non riesco a leggere questa foto.');
    }
  });
  const add = h('button', { class: 'btn', type: 'button', onclick: () => input.click() }, icon('camera'), 'Aggiungi foto');
  const list = sortedPhotos();
  const grid = h('div', { class: 'photos stag' });
  put(root, input, add);
  if (!list.length) {
    put(root, h('p', { class: 'note', style: { margin: '16px 4px' } }, 'Ancora nessuna foto. Scattane una ogni tanto, sempre nella stessa posizione e con la stessa luce: vedrai i cambiamenti.'));
    return;
  }
  put(root, grid);
  list.forEach((p, i) => {
    const img = h('div', { class: 'img' }, icon('image'));
    const w = weightOn(p.date);
    const cap = h('div', { class: 'cap' }, h('b', { class: 'num' }, fmtDateShort(p.date)),
      h('span', null, [w != null ? `${fmtDec(w)} kg` : null, p.note || null].filter(Boolean).join(' · ') || '\u00a0'));
    const ph = h('button', { class: 'ph', type: 'button', 'aria-label': `Foto del ${fmtDateShort(p.date)}`, onclick: () => openViewer(list, i) }, img, cap);
    grid.append(ph);
    photoUrl(p.photoId).then((u) => {
      if (u) img.replaceChildren(h('img', { src: u, alt: '' }));
    }).catch(() => {});
  });
}

function openNewPhoto(blob) {
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, 'Nuova foto');
    const url = URL.createObjectURL(blob);
    close.onClose(() => URL.revokeObjectURL(url));
    const date = h('input', { type: 'date', id: 'ph-date', max: dayKey(), value: dayKey() });
    const note = h('input', { type: 'text', id: 'ph-note', maxlength: '80', placeholder: 'Facoltativa', autocomplete: 'off' });
    put(body, h('div', { class: 'stack' },
      h('img', { class: 'ph-preview', src: url, alt: 'Anteprima della foto' }),
      h('label', { class: 'field', for: 'ph-date' }, h('span', { class: 'lbl' }, 'Data'), h('div', { class: 'input' }, date)),
      h('label', { class: 'field', for: 'ph-note' }, h('span', { class: 'lbl' }, 'Nota'), h('div', { class: 'input' }, note)),
      h('p', { class: 'note' }, 'Le foto restano solo su questo telefono.')));
    const save = h('button', { class: 'btn', type: 'button' }, 'Salva');
    foot.append(save);
    save.addEventListener('click', async () => {
      const d = date.value && date.value <= dayKey() ? date.value : dayKey();
      save.disabled = true;
      try {
        const photoId = await savePhoto(blob);
        commit((s) => { s.progressPhotos.push({ id: newId('ph'), date: d, note: note.value.trim() || null, photoId }); });
        close();
        toast('Foto salvata');
        rerender();
      } catch {
        save.disabled = false;
        toast(PHOTO_ERR);
      }
    });
  }, { label: 'Nuova foto' });
}

// Full-screen viewer: arrows, swipe, Elimina.
function openViewer(list, start) {
  let i = start;
  openSheet((sheet, close) => {
    sheet.classList.add('viewer');
    const img = h('img', { alt: '' });
    const capDate = h('b', { class: 'num' });
    const capText = h('span');
    const prev = h('button', { class: 'iconbtn nav-prev', type: 'button', 'aria-label': 'Foto precedente' }, icon('left'));
    const next = h('button', { class: 'iconbtn nav-next', type: 'button', 'aria-label': 'Foto successiva' }, icon('right'));
    const del = h('button', { class: 'mini', type: 'button' }, icon('trash'), 'Elimina');
    const local = [];
    close.onClose(() => { for (const u of local) URL.revokeObjectURL(u); });
    sheet.append(
      h('div', { class: 'vw-top' }, h('div', { class: 'grow' }, capDate, capText),
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Chiudi', onclick: close }, icon('close'))),
      h('div', { class: 'vw-img' }, img, prev, next),
      h('div', { class: 'vw-foot' }, del));

    async function show() {
      const p = list[i];
      const w = weightOn(p.date);
      capDate.textContent = fmtDateShort(p.date);
      capText.textContent = [w != null ? `${fmtDec(w)} kg` : null, p.note].filter(Boolean).join(' · ');
      prev.disabled = i === 0;
      next.disabled = i === list.length - 1;
      img.alt = `Foto del ${fmtDateShort(p.date)}`;
      const blob = await getPhoto(p.photoId).catch(() => null);
      if (list[i] !== p) return;
      if (blob) {
        const u = URL.createObjectURL(blob);
        local.push(u);
        img.src = u;
      } else img.removeAttribute('src');
    }
    const go = (d) => { const j = i + d; if (j >= 0 && j < list.length) { i = j; show(); } };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    let x0 = null;
    img.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    img.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    });
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    });
    del.addEventListener('click', async () => {
      const p = list[i];
      const ok = await confirmSheet({ title: 'Eliminare la foto?', text: `La foto del ${fmtDateShort(p.date)} sarà cancellata da questo telefono.`, yes: 'Elimina', danger: true });
      if (!ok) return;
      try { await deletePhoto(p.photoId); } catch { /* the record goes anyway */ }
      commit((s) => removeById(s, 'progressPhotos', p.id));
      close();
      toast('Foto eliminata');
      rerender();
    });
    show();
  }, { label: 'Foto dei progressi' });
}
