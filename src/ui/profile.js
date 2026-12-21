// Onboarding form, needs results and the Profilo tab.
import { store, navigate, commit, rerender, toast, confirmSheet, openSheet, sheetLayout } from './app.js';
import { allPhotos, clearPhotos, savePhoto, blobToBase64, base64ToBlob } from '../lib/photos.js';
import { refreshPlanTargets } from './plan.js';
import { exportBackup, parseBackup, emptyState, newId } from '../lib/store.js';
import { h, icon, svgEl, numberField, segmented, choices, topbar, goalTiles, put } from './components.js';
import { ACTIVITY, RATES, GAIN_RATES, computeNeeds, dayLimits } from '../lib/needs.js';
import { dayKey, addDays, keyToDate, fmtInt, fmtNum, fmtDec, fmtDateFull } from '../lib/format.js';

const DISCLAIMER = 'Stime indicative basate sulla formula di Mifflin-St Jeor: non sostituiscono il parere di un medico o di un nutrizionista.';
const fmtRate = (n) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 }).format(n);

export function render(root, params) {
  if (params === 'modifica') return renderForm(root, { editing: true });
  if (params === 'risultati') return renderResults(root);
  return renderProfile(root);
}

export function renderOnboarding(root) {
  renderForm(root, { editing: false });
}

// ---------- form ----------
const GOAL_ICON = { lose: 'down', maintain: 'equal', gain: 'trend' };
let pendingGoal = null; // goal chosen on a Profilo tile, opened in the editor

function ratesFor(type) {
  return type === 'gain' ? GAIN_RATES : RATES;
}
const dayMonth = (k) => keyToDate(k).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

function renderForm(root, { editing }) {
  const p = store.state.profile;
  const g0 = p?.goal ?? {};
  const draft = {
    step: 1,
    sex: p?.sex ?? null,
    activity: p?.activity ?? null,
    goalType: pendingGoal ?? g0.type ?? 'lose',
    mode: g0.by ? 'date' : 'rate',
    rate: g0.rate ?? 0.5,
  };
  pendingGoal = null;
  if (!ratesFor(draft.goalType).includes(draft.rate)) draft.rate = 0.5;

  const age = numberField({ id: 'p-age', label: 'Età', value: p?.age, unit: 'anni', min: 18, max: 100, error: 'Inserisci un\u2019età tra 18 e 100 anni' });
  const height = numberField({ id: 'p-height', label: 'Altezza', value: p?.height, unit: 'cm', min: 120, max: 230, error: 'Inserisci un\u2019altezza tra 120 e 230 cm' });
  const weight = numberField({ id: 'p-weight', label: 'Peso', value: p?.weight, unit: 'kg', min: 35, max: 300, decimals: 1, error: 'Inserisci un peso tra 35 e 300 kg, con al massimo un decimale' });
  const kg = numberField({ id: 'goal-kg', label: 'Quanti kg perdere', value: g0.type === draft.goalType ? g0.kg : null, unit: 'kg', min: 0.5, max: 150, decimals: 1, error: 'Inserisci quanti kg, per esempio 6 o 4,5' });
  const targetW = h('input', { id: 'goal-weight', type: 'text', readonly: true, tabindex: '-1', 'aria-label': 'Peso obiettivo' });
  const targetField = h('label', { class: 'field', for: 'goal-weight' }, h('span', { class: 'lbl' }, 'Peso obiettivo'),
    h('div', { class: 'input target' }, targetW, h('span', { class: 'unit' }, 'kg')));

  const sexErr = errLine();
  const actErr = errLine();
  const dateErr = errLine();

  const sexBtns = [['M', 'Uomo', 'male'], ['F', 'Donna', 'female']].map(([v, label, ic]) => {
    const b = h('button', { type: 'button', class: 'sex', 'aria-pressed': String(draft.sex === v) }, icon(ic), label);
    b.addEventListener('click', () => {
      draft.sex = v;
      for (const x of sexBtns) x.setAttribute('aria-pressed', String(x === b));
      showErr(sexErr, null);
      preview();
    });
    return b;
  });

  const dateInput = h('input', { type: 'date', id: 'goal-date', min: addDays(dayKey(), 7), value: g0.by ?? '' });
  dateInput.addEventListener('input', () => { showErr(dateErr, null); preview(); });
  const dateField = h('label', { class: 'field', for: 'goal-date' }, h('span', { class: 'lbl' }, 'Entro quando'), h('div', { class: 'input' }, dateInput), dateErr);
  const rateSlot = h('div');
  const rateField = h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'A che ritmo'), rateSlot, h('p', { class: 'hint' }, 'kg a settimana.'));
  function buildRates() {
    const list = ratesFor(draft.goalType);
    if (!list.includes(draft.rate)) draft.rate = 0.5;
    rateSlot.replaceChildren(segmented(list.map((r) => ({ value: r, label: `${fmtRate(r)} kg` })), draft.rate, (v) => { draft.rate = v; preview(); }, { label: 'Ritmo a settimana' }));
    rateField.querySelector('.hint').textContent = draft.goalType === 'gain'
      ? 'kg a settimana. Per prendere peso bastano 0,25 o 0,5 kg.'
      : 'kg a settimana. 0,5 kg è un ritmo sostenibile per la maggior parte delle persone.';
  }
  const modeSeg = segmented([{ value: 'rate', label: 'Con un ritmo' }, { value: 'date', label: 'Entro una data' }], draft.mode, (v) => { draft.mode = v; sync(); }, { label: 'Come' });
  const goalBox = h('div', { class: 'stack' }, h('div', { class: 'grid-2' }, kg.el, targetField), modeSeg, rateField, dateField);

  const pv = { kcal: h('b', { class: 'num' }), kcalT: h('span'), right: h('div', { class: 'pv-r' }) };
  const previewBox = h('div', { class: 'preview', 'aria-live': 'polite' }, h('div', null, pv.kcal, pv.kcalT), h('i', { class: 'sep' }), pv.right);

  function readGoal() {
    const w = weight.value();
    const k = kg.value();
    if (draft.goalType === 'maintain') return { type: 'maintain' };
    const g = { type: draft.goalType, kg: k };
    if (draft.mode === 'date') g.by = dateInput.value || null; else g.rate = draft.rate;
    return Number.isFinite(w) && Number.isFinite(k) && k > 0 ? g : null;
  }
  function preview() {
    const w = weight.value();
    const k = kg.value();
    const sign = draft.goalType === 'gain' ? 1 : -1;
    targetW.value = Number.isFinite(w) && Number.isFinite(k) && k > 0 && draft.goalType !== 'maintain' ? fmtNum(Math.round((w + sign * k) * 10) / 10) : '';
    const goal = readGoal();
    const prof = { sex: draft.sex, age: age.value(), height: height.value(), weight: w, activity: draft.activity, goal };
    const okBase = draft.sex && draft.activity && [prof.age, prof.height, prof.weight].every(Number.isFinite);
    if (!okBase || !goal || (goal.by === null)) {
      pv.kcal.textContent = '—';
      pv.kcalT.textContent = 'kcal al giorno';
      pv.right.replaceChildren(h('span', null, draft.goalType === 'maintain' ? 'Completa i tuoi dati' : 'Scrivi quanti kg'));
      return;
    }
    const n = computeNeeds(prof, dayKey());
    pv.kcal.textContent = fmtInt(n.target);
    pv.kcalT.textContent = 'kcal al giorno';
    if (goal.type === 'maintain') pv.right.replaceChildren(h('b', { class: 'num small' }, `${fmtNum(w)} kg`), h('span', null, 'il peso da mantenere'));
    else if (n.warnings.includes('date-past')) pv.right.replaceChildren(h('span', null, 'Scegli una data futura'));
    else if (n.reachDate) pv.right.replaceChildren(h('b', { class: 'num small' }, dayMonth(n.reachDate)), h('span', null, `arrivi a ${fmtNum(n.targetWeight)} kg`));
    else pv.right.replaceChildren(h('span', null, '—'));
    if (n.warnings.includes('too-fast')) pv.right.append(h('span', { class: 'warn' }, draft.goalType === 'gain' ? 'Troppo veloce: uso 0,5 kg a settimana' : 'Più di 1 kg a settimana è troppo veloce'));
  }
  for (const f of [age, height, weight, kg]) f.input.addEventListener('input', preview);

  function sync() {
    goalBox.hidden = draft.goalType === 'maintain';
    kg.el.querySelector('.lbl').textContent = draft.goalType === 'gain' ? 'Quanti kg prendere' : 'Quanti kg perdere';
    rateField.hidden = draft.mode !== 'rate';
    dateField.hidden = draft.mode !== 'date';
    preview();
  }

  const step1 = h('section', { class: 'stack ob-step' },
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Sesso'), h('div', { class: 'sexes' }, sexBtns), sexErr),
    h('div', { class: 'g3' }, age.el, height.el, weight.el),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Quanto ti muovi?'),
      choices(ACTIVITY.map((a) => ({ value: a.level, title: a.label, text: a.desc })), draft.activity, (v) => { draft.activity = v; showErr(actErr, null); preview(); }, { label: 'Livello di attività' }),
      actErr));
  const step2 = h('section', { class: 'stack ob-step' },
    goalTiles(draft.goalType, (v) => { draft.goalType = v; buildRates(); sync(); }),
    goalBox,
    previewBox);

  const next = h('button', { class: 'btn', type: 'button' }, 'Avanti');
  const submit = h('button', { class: 'btn', type: 'submit' }, editing ? 'Salva' : 'Calcola il mio fabbisogno');
  const head = h('div');
  const restoreErr = h('p', { class: 'err', hidden: true, role: 'alert' });
  const restoreFile = editing ? null : restoreInput(restoreErr);
  const restore = editing ? null : h('div', { class: 'ob-restore' },
    h('button', { class: 'link small', type: 'button', onclick: () => restoreFile.click() }, 'Hai già usato KCounter? Ripristina un backup'), restoreFile, restoreErr);
  const form = h('form', { class: 'stack', novalidate: true },
    step1, editing ? h('p', { class: 'section-title' }, 'Obiettivo') : null, step2, editing ? null : next, restore, submit);
  buildRates();
  sync();

  function checkStep1() {
    const values = { age: age.check(), height: height.check(), weight: weight.check() };
    let ok = values.age != null && values.height != null && values.weight != null;
    if (!draft.sex) { showErr(sexErr, 'Scegli uomo o donna'); ok = false; }
    if (!draft.activity) { showErr(actErr, 'Scegli quanto ti muovi'); ok = false; }
    if (!ok) form.querySelector('[aria-invalid="true"], .err:not([hidden])')?.closest('.field')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return ok ? values : null;
  }
  function showStep(n) {
    draft.step = n;
    step1.hidden = n !== 1;
    step2.hidden = n !== 2;
    next.hidden = n !== 1;
    if (restore) restore.hidden = n !== 1;
    submit.hidden = n !== 2;
    const back = n === 2
      ? h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Indietro', onclick: () => showStep(1) }, icon('left'))
      : svgEl('svg', { class: 'ob-logo', viewBox: '0 0 512 512', 'aria-hidden': 'true' });
    if (n === 1) back.append(svgEl('use', { href: '#logo' }));
    head.replaceChildren(
      h('div', { class: 'topbar ob-top' }, back, h('div', { class: 'steps', 'aria-hidden': 'true' }, h('i', { class: 'on' }), h('i', { class: n === 2 ? 'on' : '' })), h('span', { class: 'xs muted', style: { fontWeight: '700' } }, `${n} di 2`)),
      h('div', { class: 'obh' }, n === 1
        ? [h('p', { class: 'eyebrow' }, 'Benvenuto in KCounter'), h('h1', null, 'Parliamo di te'), h('p', null, 'Servono per calcolare quante calorie ti servono. Restano solo sul tuo telefono.')]
        : [h('h1', null, 'Qual è il tuo obiettivo?'), h('p', null, 'Puoi cambiarlo quando vuoi dal Profilo.')]));
    root.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }
  next.addEventListener('click', () => { if (checkStep1()) { showStep(2); preview(); } });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = checkStep1();
    if (!values) { if (!editing) showStep(1); return; }
    let ok = true;
    let goal = { type: 'maintain' };
    if (draft.goalType !== 'maintain') {
      const k = kg.check();
      if (k == null) ok = false;
      else if (draft.goalType === 'lose' && values.weight - k < 35) { kg.setError('Il peso da raggiungere deve restare sopra i 35 kg'); ok = false; }
      goal = { type: draft.goalType, kg: k };
      if (draft.mode === 'date') {
        const by = dateInput.value;
        if (!by || by <= dayKey()) { showErr(dateErr, 'Scegli una data futura'); ok = false; }
        goal.by = by;
      } else goal.rate = draft.rate;
    }
    if (!ok) {
      form.querySelector('[aria-invalid="true"], .err:not([hidden])')?.closest('.field')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const profile = {
      sex: draft.sex,
      age: values.age,
      height: values.height,
      weight: values.weight,
      activity: draft.activity,
      goal,
      createdAt: store.state.profile?.createdAt ?? dayKey(),
    };
    commit((s) => {
      s.profile = profile;
      if (!s.firstUse) s.firstUse = dayKey();
      if (!s.weights.length) s.weights.push({ id: newId('w'), date: dayKey(), kg: values.weight });
    });
    refreshPlanTargets();
    navigate('profilo', editing ? null : 'risultati');
  });

  if (editing) {
    put(root, topbar('Modifica profilo', { back: () => history.back() }), h('div', { style: { marginTop: '14px' } }, form));
  } else {
    put(root, head, form);
    showStep(1);
  }
}

function errLine() {
  return h('p', { class: 'err', hidden: true });
}
function showErr(el, msg) {
  el.hidden = !msg;
  el.textContent = msg || '';
}

// ---------- results ----------
export function renderResults(root) {
  document.getElementById('tabbar').hidden = true;
  root.classList.add('no-tabs');
  put(root,
    topbar('Il tuo fabbisogno', { back: () => navigate('profilo', 'modifica') }),
    installHint(),
    ...needsBlocks(),
    h('div', { style: { marginTop: '20px' } }, h('button', { class: 'btn', type: 'button', onclick: () => navigate('oggi') }, 'Inizia il diario')),
  );
}

export function renderProfile(root) {
  const p = store.state.profile;
  const act = ACTIVITY.find((a) => a.level === p.activity);
  const who = h('div', { class: 'card who' },
    h('div', { class: 'small' },
      h('b', null, `${p.sex === 'F' ? 'Donna' : 'Uomo'} · ${p.age} anni`), h('br'),
      h('span', { class: 'muted num' }, `${fmtInt(p.height)} cm · ${fmtNum(p.weight)} kg · ${act?.label ?? ''}`)),
    h('a', { class: 'link', href: '#/profilo/modifica' }, 'Modifica'));
  const tilesEl = goalTiles(p.goal?.type ?? 'maintain', (v) => {
    if (v === (p.goal?.type ?? 'maintain')) return;
    pendingGoal = v;
    navigate('profilo', 'modifica');
  });
  const progress = h('a', { class: 'card link-card', href: '#/profilo/progressi', id: 'open-progress' },
    icon('trend'), h('span', { class: 'grow' }, h('b', null, 'Progressi'), h('br'), h('span', { class: 'muted' }, 'Peso e foto, con le date')), icon('right'));
  put(root,
    topbar('Profilo', { left: true }),
    who,
    h('p', { class: 'section-title' }, 'Obiettivo'),
    tilesEl,
    progress,
    ...needsBlocks({ profileTab: true }),
    dataSection(),
  );
}

function needsBlocks({ profileTab = false } = {}) {
  const p = store.state.profile;
  const n = computeNeeds(p, dayKey());
  const lim = dayLimits(n);
  const type = p.goal?.type === 'gain' && p.goal.kg > 0 ? 'gain' : p.goal?.type === 'lose' && p.goal.kg > 0 ? 'lose' : 'maintain';

  const need = (ic, ttl, sub, v, hl) => {
    const gico = h('span', { class: 'gico' }, icon(ic));
    return h('div', { class: `need${hl ? ' hl' : ''}` }, gico,
      h('div', { class: 'grow' }, h('div', { class: 'ttl' }, ttl), h('div', { class: 'sub' }, sub)),
      h('b', { class: 'num' }, fmtInt(v)));
  };
  const goalTitle = type === 'lose' ? `Per perdere ${fmtRate(n.ratePerWeek)} kg a settimana`
    : type === 'gain' ? `Per prendere ${fmtRate(n.ratePerWeek)} kg a settimana` : 'Il tuo limite';
  const needs = h('div', { class: 'card needs3 stag' },
    need('moon', 'A riposo', 'Quello che bruci senza muoverti', n.bmr),
    need('equal', 'Per mantenere', 'Con la tua attività', n.tdee),
    need(GOAL_ICON[type], goalTitle, 'Il tuo limite di ogni giorno', n.target, true));

  const lim1 = (color, v, a, b) => {
    const i = h('i');
    i.style.background = color;
    return h('div', null, i, h('b', null, `${fmtInt(v)} g`), h('span', null, a, h('br'), b));
  };
  const limits = h('div', { class: 'limits num' },
    lim1('var(--prot)', lim.protein, 'proteine', 'obiettivo'),
    lim1('var(--carb)', lim.carbsMax, 'carboidrati', 'massimo'),
    lim1('var(--fat)', lim.fatMax, 'grassi', 'massimo'),
    lim1('var(--salt)', lim.saltMax, 'sale', 'massimo'));

  const info = h('span');
  if (n.warnings.includes('date-past')) {
    info.append('La data che avevi scelto è passata: scegline una nuova in ', h('a', { href: '#/profilo/modifica' }, 'Modifica'), '.');
  } else if (type === 'maintain') {
    info.append('Restando su queste calorie il tuo peso dovrebbe restare intorno a ', h('b', null, `${fmtNum(p.weight)} kg`), '. Proteine: 1,5 g per ogni kg del tuo peso.');
  } else if (n.flooredAt) {
    info.append(`Per sicurezza non scendiamo sotto ${fmtInt(n.floor)} kcal: arrivi a `, h('b', null, `${fmtNum(n.targetWeight)} kg`), ' verso il ', h('b', null, fmtDateFull(n.reachDate)), '.');
  } else if (n.reachDate) {
    info.append('Arrivi a ', h('b', null, `${fmtNum(n.targetWeight)} kg`), ` ${p.goal.by && !n.warnings.includes('too-fast') ? 'entro il' : 'verso il'} `, h('b', null, fmtDateFull(n.reachDate)), '. Proteine: 1,5 g per ogni kg del peso obiettivo.');
  }

  const out = [needs, h('p', { class: 'section-title' }, 'Ogni giorno'), limits, h('div', { class: 'infocard', style: { marginTop: '14px' } }, icon('target'), info)];
  if (n.warnings.includes('too-fast')) {
    out.push(h('div', { class: 'banner warn', role: 'note', style: { marginTop: '12px' } }, h('div', { class: 'grow' }, type === 'gain'
      ? 'Prendere più di 0,5 kg a settimana è troppo veloce: uso 0,5 kg. Prova una data più lontana.'
      : 'Perdere più di 1 kg a settimana è troppo veloce: prova una data più lontana.')));
  }
  if (profileTab && type !== 'maintain' && !p.goal.by) {
    out.push(h('p', { class: 'section-title' }, 'Ritmo a settimana'));
    out.push(segmented(ratesFor(type).map((r) => ({ value: r, label: `${fmtRate(r)} kg` })), p.goal.rate ?? 0.5, (v) => {
      commit((s) => { s.profile = { ...s.profile, goal: { ...s.profile.goal, rate: v } }; });
      refreshPlanTargets();
      rerender();
    }, { label: 'Ritmo a settimana' }));
  }
  out.push(h('p', { class: 'note', style: { marginTop: '14px' } }, DISCLAIMER));
  return out;
}

// ---------- install hint ----------
function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}
function installHint() {
  if (isStandalone() || store.state.installHintClosed) return null;
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const how = ios ? 'Condividi → Aggiungi alla schermata Home' : 'Menu ⋮ → Installa app';
  const box = h('div', { class: 'banner', role: 'note', style: { marginBottom: '12px' } },
    h('div', { class: 'grow' }, h('b', null, 'Mettila sulla schermata Home. '), `Si apre come un\u2019app e i tuoi dati sono più al sicuro: ${how}.`),
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Chiudi il suggerimento', onclick: () => { commit((s) => { s.installHintClosed = true; }); box.remove(); } }, icon('close')));
  return box;
}

// ---------- backup and data ----------
export function backupDue(state = store.state, today = dayKey()) {
  if (!state.profile) return false;
  if (state.backupSnooze && state.backupSnooze > today) return false;
  if (!state.lastBackup) return !!state.firstUse && state.firstUse <= addDays(today, -7);
  return dayKey(new Date(state.lastBackup)) <= addDays(today, -30);
}

// Builds the backup file (photos included), says how big it is, then downloads it.
export async function downloadBackup() {
  let photos = [];
  try {
    photos = await Promise.all((await allPhotos()).map(async (p) => ({ id: p.id, type: p.type, data: await blobToBase64(p.blob) })));
  } catch { photos = []; }
  const now = new Date();
  const text = exportBackup({ ...store.state, lastBackup: now.toISOString() }, photos);
  const mb = Math.max(0.1, Math.round((new Blob([text]).size / 1048576) * 10) / 10);
  const n = photos.length;
  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, 'Scarica backup');
    body.append(
      h('p', { class: 'lede' }, `Il backup pesa circa ${fmtDec(mb)} MB`, n ? ` (${n === 1 ? '1 foto' : `${n} foto`} incluse).` : '.'),
      h('p', { class: 'small muted', style: { marginTop: '8px', lineHeight: '1.45' } }, 'Contiene tutto: diario, piano, peso, pressione, analisi e foto. Conservalo in un posto sicuro, per esempio su Drive o in una mail a te stesso.'));
    foot.append(h('button', { class: 'btn', type: 'button', onclick: () => {
      commit((s) => { s.lastBackup = now.toISOString(); });
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = h('a', { href: url, download: `kcounter-${dayKey(now)}.json` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      close();
      toast('Backup scaricato');
      rerender();
    } }, icon('down'), 'Scarica'));
  }, { label: 'Scarica backup' });
}

// Hidden file input plus the restore flow, shared by Profilo and the onboarding.
export function restoreInput(err) {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'File di backup' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    err.hidden = true;
    const r = parseBackup(await f.text());
    if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
    const ok = await confirmSheet({ title: 'Ripristina backup', text: 'Sostituire i dati attuali con quelli del backup?', yes: 'Sostituisci', danger: true });
    if (!ok) return;
    const res = store.replace(r.state);
    if (!res.ok) { toast(res.error); return; }
    let photosOk = true;
    try {
      await clearPhotos();
      for (const p of r.photos) await savePhoto(base64ToBlob(p.data, p.type || 'image/jpeg'), p.id);
    } catch { photosOk = !r.photos.length; }
    toast(photosOk ? 'Backup ripristinato' : 'Backup ripristinato, ma le foto non si possono salvare su questo browser');
    navigate('oggi');
  });
  return file;
}

function dataSection() {
  const s = store.state;
  const err = h('p', { class: 'err', hidden: true, role: 'alert' });
  const file = restoreInput(err);
  const last = s.lastBackup ? `Ultimo backup: ${fmtDateFull(dayKey(new Date(s.lastBackup)))}.` : 'Non hai ancora fatto un backup.';
  return h('section', { 'aria-label': 'I tuoi dati' },
    h('p', { class: 'section-title' }, 'I tuoi dati'),
    h('div', { class: 'panel pad stack' },
      h('p', { class: 'small', style: { lineHeight: '1.45' } }, 'I dati restano solo su questo telefono. Scarica un backup ogni tanto e conservalo: ti serve se cambi telefono o se il browser cancella i dati. Il backup comprende anche le foto. ', h('span', { class: 'muted' }, last)),
      h('button', { class: 'btn', type: 'button', onclick: downloadBackup }, 'Scarica backup'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => file.click() }, 'Ripristina backup'),
      file, err),
    h('div', { style: { marginTop: '12px' } },
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        const ok = await confirmSheet({ title: 'Cancella tutti i dati', text: 'Profilo, diario, alimenti aggiunti, piano, peso, pressione, analisi e foto verranno cancellati da questo telefono. Non si può annullare: se vuoi, scarica prima un backup.', yes: 'Cancella tutto', danger: true });
        if (!ok) return;
        store.replace(emptyState());
        await clearPhotos().catch(() => {});
        toast('Dati cancellati');
        navigate('oggi');
      } }, 'Cancella tutti i dati')));
}
