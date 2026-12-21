// "Salute": blood pressure log and lab reports read from photos (the text is read on the phone).
import { store, commit, openSheet, sheetLayout, rerender, toast, confirmSheet, navigate } from './app.js';
import { h, icon, numberField, segmented, lineChart, put } from './components.js';
import { addPressure, removeById, newId } from '../lib/store.js';
import { bpCategory, validateBp, bpAverage, groupByDay, searchLabs } from '../lib/health.js';
import { savePhoto, getPhoto, deletePhoto, resizeImage } from '../lib/photos.js';
import { dayKey, addDays, parseNumber, fmtDateShort, fmtDateFull, fmtDayMonth } from '../lib/format.js';

const MEDICAL = 'Indicazioni generali: parlane con il tuo medico.';
const URGENT = 'Se hai sintomi come dolore al petto o mal di testa forte, chiama il 112.';
const OCR_FAIL = 'Non sono riuscito a leggere il testo: scrivilo tu o salva solo le foto.';
const LAB_TITLE = 'Esami del sangue';
const MAX_SIDE = 2000;

export function render(root, params) {
  const tab = params === 'analisi' ? 'analisi' : 'pressione';
  const body = h('div', { style: { marginTop: '14px' } });
  const head = h('section', { class: 'hero ghead' },
    h('h1', null, 'Salute'),
    segmented([{ value: 'pressione', label: 'Pressione' }, { value: 'analisi', label: 'Analisi' }], tab,
      (v) => navigate('salute', v === 'analisi' ? 'analisi' : null), { label: 'Mostra' }));
  put(root, head, body);
  if (tab === 'analisi') renderLabs(body);
  else renderPressure(body);
}

// ---------- blood pressure ----------
const pad2 = (n) => String(n).padStart(2, '0');
const nowParts = () => { const d = new Date(); return { date: dayKey(d), time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` }; };

function dayLabel(k) {
  if (k === dayKey()) return 'Oggi';
  if (k === addDays(dayKey(), -1)) return 'Ieri';
  return fmtDateShort(k);
}

function pill(cat) {
  return h('span', { class: `pill ${cat.level}` }, cat.label);
}

function notes(urgent) {
  return h('div', { class: 'infocard soft', style: { marginTop: '14px' } }, icon('heart'),
    h('span', null, MEDICAL, urgent ? h('b', { style: { display: 'block', marginTop: '4px' } }, URGENT) : null));
}

function renderPressure(root) {
  const list = store.state.pressure;
  const add = h('button', { class: 'btn', id: 'new-bp', type: 'button', onclick: () => openBpSheet() }, icon('plus'), 'Nuova misura');
  if (!list.length) {
    put(root, h('div', { class: 'card pad' }, h('p', { class: 'note' }, 'Ancora nessuna misura. Misura la pressione da seduto, dopo qualche minuto di riposo, e scrivila qui.')),
      h('div', { style: { marginTop: '12px' } }, add), notes(false));
    return;
  }
  const last = list[0];
  const cat = bpCategory(last.sys, last.dia);
  const avg = bpAverage(list, addDays(dayKey(), -6), dayKey());
  const recent = list.slice(0, 30).reverse();
  const n = recent.length;
  const chart = lineChart({
    series: [
      { points: recent.map((p, i) => ({ x: i, y: p.sys })), color: 'var(--green)' },
      { points: recent.map((p, i) => ({ x: i, y: p.dia })), color: 'var(--fat)' },
    ],
    refLines: [{ y: 140, color: 'var(--red)', label: '140' }, { y: 90, color: 'var(--red)', label: '90' }],
    xLabels: n > 1 ? [{ x: 0, label: fmtDayMonth(recent[0].at.slice(0, 10)) }, { x: n - 1, label: fmtDayMonth(recent[n - 1].at.slice(0, 10)) }] : [],
    height: 140,
    label: 'Andamento della pressione',
  });
  const dot = (c) => { const i = h('i', { class: 'lg' }); i.style.background = c; return i; };
  const card = h('div', { class: 'card pad bp' },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } },
      h('span', { class: 'when' }, icon('clock'), `${dayLabel(last.at.slice(0, 10))} · ${last.at.slice(11, 16)}`), pill(cat)),
    h('div', { class: 'row', style: { marginTop: '8px', alignItems: 'flex-end' } },
      h('div', { class: 'val grow' }, h('b', { class: 'num' }, `${last.sys}/${last.dia}`), h('span', null, 'mmHg')),
      last.pulse ? h('div', { class: 'beat' }, h('b', { class: 'num' }, `\u2665 ${last.pulse}`), h('span', null, 'battiti')) : null),
    avg ? h('div', { class: 'xs muted', style: { marginTop: '8px' } }, 'Media 7 giorni: ', h('b', { class: 'num', style: { color: 'var(--ink)' } }, `${avg.sys}/${avg.dia}`)) : null,
    n > 1 ? h('div', { style: { marginTop: '6px' } }, chart) : null,
    n > 1 ? h('div', { class: 'row legend' }, h('span', null, dot('var(--green)'), 'Massima'), h('span', null, dot('var(--fat)'), 'Minima')) : null);

  const days = groupByDay(list, (p) => p.at.slice(0, 10)).map(({ day, items }) => [
    h('p', { class: 'section-title' }, dayLabel(day)),
    h('div', { class: 'card bp-list' }, items.map((p) => h('button', { class: 'bpli', type: 'button', onclick: () => openBpSheet(p) },
      h('span', { class: 't num' }, p.at.slice(11, 16)),
      h('span', { class: 'v num' }, `${p.sys}/${p.dia}`, p.pulse ? h('small', null, `\u2665 ${p.pulse}`) : null),
      pill(bpCategory(p.sys, p.dia))))),
  ]);
  put(root, card, h('div', { style: { marginTop: '12px' } }, add), notes(cat.id === 'grado3'), ...days.flat());
}

function openBpSheet(entry) {
  const editing = !!entry;
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, editing ? 'Modifica misura' : 'Nuova misura');
    const now = nowParts();
    const sys = numberField({ id: 'bp-sys', label: 'Massima', value: entry?.sys });
    const dia = numberField({ id: 'bp-dia', label: 'Minima', value: entry?.dia });
    const pulse = numberField({ id: 'bp-pulse', label: 'Battiti', value: entry?.pulse ?? null, placeholder: '—' });
    const date = h('input', { type: 'date', id: 'bp-date', max: dayKey(), value: entry?.at.slice(0, 10) ?? now.date });
    const time = h('input', { type: 'time', id: 'bp-time', value: entry?.at.slice(11, 16) ?? now.time });
    const note = h('input', { type: 'text', id: 'bp-note', maxlength: '80', placeholder: 'Es. dopo il caffè', value: entry?.note ?? '', autocomplete: 'off' });
    const atErr = h('p', { class: 'err', hidden: true });
    const live = h('div', { class: 'infocard soft', 'aria-live': 'polite' });
    put(body, h('div', { class: 'stack' },
      h('div', { class: 'g3' }, sys.el, dia.el, pulse.el),
      h('p', { class: 'xs muted', style: { marginTop: '-6px' } }, 'mmHg · i battiti sono facoltativi'),
      h('div', { class: 'grid-2' },
        h('label', { class: 'field', for: 'bp-date' }, h('span', { class: 'lbl' }, 'Data'), h('div', { class: 'input' }, date)),
        h('label', { class: 'field', for: 'bp-time' }, h('span', { class: 'lbl' }, 'Ora'), h('div', { class: 'input' }, time))),
      atErr,
      h('label', { class: 'field', for: 'bp-note' }, h('span', { class: 'lbl' }, 'Nota (facoltativa)'), h('div', { class: 'input' }, note)),
      live));
    const save = h('button', { class: 'btn', type: 'button' }, 'Salva misura');
    foot.append(save);
    if (editing) foot.append(h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: del }, 'Elimina'));

    const read = () => {
      const p = pulse.input.value.trim();
      return { sys: parseNumber(sys.input.value), dia: parseNumber(dia.input.value), pulse: p ? parseNumber(p) : null, at: `${date.value}T${time.value}` };
    };
    function updateLive() {
      const v = read();
      const ok = Number.isFinite(v.sys) && Number.isFinite(v.dia) && v.sys >= 70 && v.dia >= 40 && v.dia < v.sys;
      if (!ok) {
        live.className = 'infocard soft';
        live.replaceChildren(icon('heart'), h('span', null, 'Scrivi massima e minima: ti dico la categoria secondo le linee guida europee. ', MEDICAL));
        return;
      }
      const c = bpCategory(v.sys, v.dia);
      live.className = `infocard soft ${c.level}`;
      live.replaceChildren(icon('heart'), h('span', null, h('b', null, c.label), ' secondo le linee guida europee. ', MEDICAL,
        c.id === 'grado3' ? h('b', { style: { display: 'block', marginTop: '4px' } }, URGENT) : null));
    }
    for (const el of [sys.input, dia.input]) el.addEventListener('input', updateLive);
    updateLive();

    save.addEventListener('click', () => {
      const v = read();
      const { ok, errors } = validateBp(v);
      sys.setError(errors.sys || null);
      dia.setError(errors.dia || null);
      pulse.setError(errors.pulse || null);
      atErr.hidden = !errors.at;
      atErr.textContent = errors.at || '';
      if (!ok) return;
      commit((s) => {
        if (editing) removeById(s, 'pressure', entry.id);
        addPressure(s, { at: v.at, sys: v.sys, dia: v.dia, pulse: v.pulse, note: note.value.trim() });
      });
      close();
      toast(editing ? 'Misura aggiornata' : 'Misura salvata');
      rerender();
    });

    async function del() {
      const ok = await confirmSheet({ title: 'Eliminare la misura?', text: `${entry.sys}/${entry.dia} del ${fmtDateShort(entry.at.slice(0, 10))} alle ${entry.at.slice(11, 16)}.`, yes: 'Elimina', danger: true });
      if (!ok) return;
      commit((s) => removeById(s, 'pressure', entry.id));
      close();
      toast('Misura eliminata');
      rerender();
    }
  }, { label: editing ? 'Modifica misura' : 'Nuova misura' });
}

// ---------- lab reports ----------
const labsUi = { q: '' };
const pagesText = (n) => (n === 1 ? '1 pagina' : `${n} pagine`);

function renderLabs(root) {
  const search = h('input', { type: 'search', id: 'lab-search', placeholder: 'Cerca nelle analisi (es. colesterolo)', 'aria-label': 'Cerca nelle analisi', autocomplete: 'off', value: labsUi.q });
  const list = h('div', { class: 'labs stag' });
  const add = h('button', { class: 'btn', id: 'new-lab', type: 'button', onclick: openLabSource }, icon('camera'), 'Nuove analisi');
  put(root, h('div', { class: 'input' }, icon('search'), search), h('div', { style: { margin: '12px 0 4px' } }, add), list,
    h('div', { class: 'infocard', style: { marginTop: '14px' } }, icon('lock'), h('span', null, 'Le foto e il testo restano solo sul tuo telefono. L\u2019app legge i fogli da sola, senza inviarli a nessuno.')));
  search.addEventListener('input', () => { labsUi.q = search.value; fill(); });
  function fill() {
    const all = store.state.labs;
    const found = searchLabs(all, labsUi.q).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    list.replaceChildren();
    if (!all.length) {
      list.append(h('p', { class: 'note', style: { margin: '16px 4px' } }, 'Ancora nessuna analisi. Fotografa i fogli: l\u2019app legge il testo e potrai cercarlo quando vuoi.'));
      return;
    }
    if (!found.length) {
      list.append(h('p', { class: 'note', style: { margin: '16px 4px' } }, 'Nessuna analisi contiene questa parola.'));
      return;
    }
    let year = null;
    for (const l of found) {
      const y = l.date.slice(0, 4);
      if (y !== year) { year = y; list.append(h('p', { class: 'section-title' }, y)); }
      list.append(h('button', { class: 'card labc', type: 'button', onclick: () => openLabDetail(l) },
        h('span', { class: 'doc' }, icon('doc')),
        h('span', { class: 'grow' }, h('span', { class: 'ttl' }, l.title || LAB_TITLE), h('span', { class: 'sub num' }, `${fmtDateFull(l.date)} · ${pagesText(l.photoIds.length)}`)),
        icon('right')));
    }
  }
  fill();
}

function fileInput({ id, multiple = false, capture = null, onFiles }) {
  const input = h('input', { type: 'file', id, accept: 'image/*', hidden: true });
  if (multiple) input.multiple = true;
  if (capture) input.setAttribute('capture', capture);
  input.addEventListener('change', () => {
    const files = [...(input.files || [])];
    input.value = '';
    if (files.length) onFiles(files);
  });
  return input;
}

function openLabSource() {
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, 'Nuove analisi');
    foot.remove();
    const go = (files) => { close(); readNewPages(files, (pages, text, failed) => openLabReview({ pages, text, failed })); };
    const cam = fileInput({ id: 'lab-camera', capture: 'environment', onFiles: go });
    const pick = fileInput({ id: 'lab-pick', multiple: true, onFiles: go });
    put(body, cam, pick,
      h('div', { class: 'methods' },
        h('button', { class: 'method', type: 'button', onclick: () => cam.click() }, h('span', { class: 'big' }, icon('camera')), h('b', null, 'Fotografa i fogli'), h('span', { class: 't' }, 'Una foto per pagina')),
        h('button', { class: 'method', type: 'button', onclick: () => pick.click() }, h('span', { class: 'big' }, icon('image')), h('b', null, 'Scegli dalle foto'), h('span', { class: 't' }, 'Anche più pagine insieme'))),
      h('p', { class: 'note center', style: { marginTop: '14px' } }, 'Fogli ben dritti, con buona luce e senza ombre: il testo si legge meglio.'));
  }, { label: 'Nuove analisi' });
}

// Resizes the photos and reads them; done(pages, text, failed) with pages = [{ blob }].
async function readNewPages(files, done) {
  let setProgress = () => {};
  let closeProgress = () => {};
  openSheet((sheet, close) => {
    closeProgress = close;
    const { body, foot } = sheetLayout(sheet, close, 'Leggo i fogli');
    foot.remove();
    const label = h('p', { class: 'ocr-step' }, 'Preparo le foto…');
    const bar = h('i');
    put(body, h('div', { class: 'ocr-wait' }, h('span', { class: 'spin' }, icon('doc')), label, h('div', { class: 'progress' }, bar),
      store.state.ocrSeen ? null : h('p', { class: 'note center' }, 'La prima volta scarico la lingua italiana (circa 2 MB): ci vuole un momento. Poi funziona anche senza internet.')));
    setProgress = (text, pct) => { label.textContent = text; bar.style.width = `${pct}%`; };
  }, { label: 'Leggo i fogli' });

  const pages = [];
  try {
    for (const f of files) pages.push({ blob: await resizeImage(f, MAX_SIDE) });
  } catch {
    closeProgress();
    toast('Non riesco a leggere questa foto.');
    return;
  }
  let text = '';
  let failed = false;
  try {
    const { readPages } = await import('../lib/ocr.js');
    setProgress(`Sto leggendo la pagina 1 di ${pages.length}…`, 0);
    text = await readPages(pages.map((p) => p.blob), ({ page, pages: n, pct }) => setProgress(`Sto leggendo la pagina ${page} di ${n}…`, pct));
    if (!store.state.ocrSeen) commit((s) => { s.ocrSeen = true; });
  } catch {
    failed = true;
    text = '';
  }
  closeProgress();
  done(pages, text.trim(), failed);
}

// Review before saving: pages, text, title, date, note. lab: the saved report when editing.
function openLabReview({ pages, text, failed, lab = null }) {
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, lab ? 'Modifica analisi' : 'Controlla il testo');
    const local = [];
    close.onClose(() => { for (const u of local) URL.revokeObjectURL(u); });
    const thumbs = h('div', { class: 'pages' });
    const status = h('div', { class: 'ocr-status' });
    const area = h('textarea', { id: 'lab-text', rows: '10', spellcheck: 'false', 'aria-label': 'Testo delle analisi' });
    area.value = text;
    const title = h('input', { type: 'text', id: 'lab-title', value: lab?.title ?? LAB_TITLE, autocomplete: 'off' });
    const date = h('input', { type: 'date', id: 'lab-date', max: dayKey(), value: lab?.date ?? '' });
    const dateErr = h('p', { class: 'err', hidden: true });
    const note = h('input', { type: 'text', id: 'lab-note', maxlength: '120', placeholder: 'Facoltativa', value: lab?.note ?? '', autocomplete: 'off' });
    let busy = false;
    const more = fileInput({ id: 'lab-more', multiple: true, onFiles: (files) => {
      busy = true;
      showStatus('Leggo le nuove pagine…', 'wait');
      readNewPages(files, (newPages, t, f) => {
        busy = false;
        pages.push(...newPages);
        if (t) area.value = [area.value.trim(), t].filter(Boolean).join('\n\n');
        failed = failed || f;
        drawThumbs();
        showReadStatus();
      });
    } });

    function showStatus(msg, kind) {
      status.className = `ocr-status ${kind}`;
      status.replaceChildren(h('span', null, msg), kind === 'ok' ? h('span', { class: 'muted' }, 'Correggi gli errori') : null);
    }
    function showReadStatus() {
      if (lab && !failed) return showStatus(pagesText(pages.length), 'ok');
      if (failed) return showStatus(OCR_FAIL, 'bad');
      return showStatus(`\u2713 Ho letto ${pagesText(pages.length)}`, 'ok');
    }
    async function drawThumbs() {
      thumbs.replaceChildren();
      for (const [i, p] of pages.entries()) {
        const img = h('img', { alt: `Pagina ${i + 1}` });
        thumbs.append(h('button', { class: 'paper', type: 'button', 'aria-label': `Ingrandisci la pagina ${i + 1}`, onclick: () => openPageViewer(pages, i) }, img, h('b', null, String(i + 1))));
        const blob = p.blob || await getPhoto(p.photoId).catch(() => null);
        if (blob) { p.blob = blob; const u = URL.createObjectURL(blob); local.push(u); img.src = u; }
      }
      thumbs.append(h('button', { class: 'paper add', type: 'button', onclick: () => more.click() }, icon('camera'), 'Pagina'));
    }

    put(body, more, thumbs, status, area,
      h('div', { class: 'grid-2', style: { marginTop: '12px' } },
        h('label', { class: 'field', for: 'lab-title' }, h('span', { class: 'lbl' }, 'Titolo'), h('div', { class: 'input' }, title)),
        h('label', { class: 'field', for: 'lab-date' }, h('span', { class: 'lbl' }, 'Data analisi'), h('div', { class: 'input' }, date), dateErr)),
      h('label', { class: 'field', for: 'lab-note', style: { marginTop: '12px' } }, h('span', { class: 'lbl' }, 'Nota'), h('div', { class: 'input' }, note)));
    drawThumbs();
    showReadStatus();
    date.addEventListener('input', () => { dateErr.hidden = true; });

    const save = h('button', { class: 'btn', id: 'lab-save', type: 'button' }, 'Salva analisi');
    foot.append(save);
    save.addEventListener('click', async () => {
      if (busy) return;
      const d = date.value;
      const bad = !d ? 'Scegli la data delle analisi' : d > dayKey() ? 'La data non può essere nel futuro' : null;
      dateErr.hidden = !bad;
      dateErr.textContent = bad || '';
      if (bad) { date.focus(); return; }
      save.disabled = true;
      const photoIds = [];
      let photoFail = false;
      for (const p of pages) {
        if (p.photoId) { photoIds.push(p.photoId); continue; }
        try { p.photoId = await savePhoto(p.blob); photoIds.push(p.photoId); } catch { photoFail = true; }
      }
      const record = { title: title.value.trim() || LAB_TITLE, date: d, text: area.value.trim(), note: note.value.trim() || null, photoIds };
      commit((s) => {
        if (lab) {
          const i = s.labs.findIndex((x) => x.id === lab.id);
          if (i >= 0) s.labs[i] = { ...s.labs[i], ...record };
        } else s.labs.push({ id: newId('lab'), ...record });
      });
      close();
      toast(photoFail ? 'Non riesco a salvare le foto su questo telefono: ho salvato il testo.' : lab ? 'Analisi aggiornate' : 'Analisi salvate');
      rerender();
    });
  }, { label: 'Controlla il testo' });
}

function openLabDetail(lab) {
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, lab.title || LAB_TITLE);
    const local = [];
    close.onClose(() => { for (const u of local) URL.revokeObjectURL(u); });
    const pages = lab.photoIds.map((photoId) => ({ photoId }));
    const thumbs = h('div', { class: 'pages' });
    pages.forEach((p, i) => {
      const img = h('img', { alt: `Pagina ${i + 1}` });
      thumbs.append(h('button', { class: 'paper', type: 'button', 'aria-label': `Ingrandisci la pagina ${i + 1}`, onclick: () => openPageViewer(pages, i) }, img, h('b', null, String(i + 1))));
      getPhoto(p.photoId).then((blob) => {
        if (!blob) return;
        p.blob = blob;
        const u = URL.createObjectURL(blob);
        local.push(u);
        img.src = u;
      }).catch(() => {});
    });
    put(body,
      h('p', { class: 'small muted' }, `${fmtDateFull(lab.date)} · ${pagesText(lab.photoIds.length)}`),
      lab.note ? h('p', { class: 'small', style: { marginTop: '4px' } }, lab.note) : null,
      pages.length ? thumbs : null,
      lab.text ? h('pre', { class: 'ocr' }, lab.text) : h('p', { class: 'note', style: { marginTop: '12px' } }, 'Nessun testo: tocca Modifica per scriverlo.'));
    foot.append(
      h('button', { class: 'btn', type: 'button', onclick: () => { close(); openLabReview({ pages: pages.map((p) => ({ photoId: p.photoId, blob: p.blob })), text: lab.text || '', failed: false, lab }); } }, 'Modifica'),
      h('button', { class: 'btn danger', type: 'button', style: { marginTop: '10px' }, onclick: del }, 'Elimina'));
    async function del() {
      const ok = await confirmSheet({ title: 'Eliminare le analisi?', text: `“${lab.title || LAB_TITLE}” del ${fmtDateFull(lab.date)}, con le foto, sarà cancellato da questo telefono.`, yes: 'Elimina', danger: true });
      if (!ok) return;
      for (const id of lab.photoIds) { try { await deletePhoto(id); } catch { /* the record goes anyway */ } }
      commit((s) => removeById(s, 'labs', lab.id));
      close();
      toast('Analisi eliminate');
      rerender();
    }
  }, { label: lab.title || LAB_TITLE });
}

// Full-screen page with arrows.
function openPageViewer(pages, start) {
  let i = start;
  openSheet((sheet, close) => {
    sheet.classList.add('viewer');
    const img = h('img', { alt: '' });
    const capDate = h('b', { class: 'num' });
    const prev = h('button', { class: 'iconbtn nav-prev', type: 'button', 'aria-label': 'Pagina precedente' }, icon('left'));
    const next = h('button', { class: 'iconbtn nav-next', type: 'button', 'aria-label': 'Pagina successiva' }, icon('right'));
    const local = [];
    close.onClose(() => { for (const u of local) URL.revokeObjectURL(u); });
    sheet.append(
      h('div', { class: 'vw-top' }, h('div', { class: 'grow' }, capDate),
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Chiudi', onclick: close }, icon('close'))),
      h('div', { class: 'vw-img zoom' }, img, prev, next));
    async function show() {
      const p = pages[i];
      capDate.textContent = `Pagina ${i + 1} di ${pages.length}`;
      prev.disabled = i === 0;
      next.disabled = i === pages.length - 1;
      const blob = p.blob || await getPhoto(p.photoId).catch(() => null);
      if (pages[i] !== p || !blob) return;
      const u = URL.createObjectURL(blob);
      local.push(u);
      img.src = u;
    }
    const go = (d) => { const j = i + d; if (j >= 0 && j < pages.length) { i = j; show(); } };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    show();
  }, { label: 'Pagina delle analisi' });
}
