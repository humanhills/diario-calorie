// Onboarding form, needs results and the Profilo tab.
import { store, navigate, commit, rerender, toast, confirmSheet } from './app.js';
import { refreshPlanTargets } from './plan.js';
import { exportBackup, parseBackup, emptyState } from '../lib/store.js';
import { h, icon, numberField, segmented, choices, topbar } from './components.js';
import { ACTIVITY, RATES, computeNeeds } from '../lib/needs.js';
import { dayKey, addDays, fmtInt, fmtNum, fmtDateFull } from '../lib/format.js';

const DISCLAIMER = 'Stima calcolata con la formula Mifflin-St Jeor. Non sostituisce il parere di un medico o di un nutrizionista.';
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
function renderForm(root, { editing }) {
  const p = store.state.profile;
  const draft = {
    sex: p?.sex ?? null,
    activity: p?.activity ?? null,
    goalType: p?.goal?.type ?? 'lose',
    mode: p?.goal?.by ? 'date' : 'rate',
    rate: p?.goal?.rate ?? 0.5,
  };

  const age = numberField({ label: 'Età', value: p?.age, unit: 'anni', min: 18, max: 100, error: 'Inserisci un\u2019età tra 18 e 100 anni' });
  const height = numberField({ label: 'Altezza', value: p?.height, unit: 'cm', min: 120, max: 230, error: 'Inserisci un\u2019altezza tra 120 e 230 cm' });
  const weight = numberField({ label: 'Peso', value: p?.weight, unit: 'kg', min: 35, max: 300, decimals: 1, error: 'Inserisci un peso tra 35 e 300 kg, con al massimo un decimale' });
  const kg = numberField({ label: 'Quanti kg vuoi perdere', value: p?.goal?.kg, unit: 'kg', min: 0.5, max: 150, decimals: 1, error: 'Inserisci quanti kg vuoi perdere, per esempio 6 o 4,5' });

  const sexErr = errLine();
  const actErr = errLine();
  const dateErr = errLine();

  const dateInput = h('input', { type: 'date', id: 'goal-date', min: addDays(dayKey(), 7), value: p?.goal?.by ?? '' });
  dateInput.addEventListener('input', () => showErr(dateErr, null));
  const dateField = h('label', { class: 'field', for: 'goal-date' }, h('span', { class: 'lbl' }, 'Entro quando'), h('div', { class: 'input' }, dateInput), dateErr);
  const rateField = h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Quanto a settimana'),
    segmented(RATES.map((r) => ({ value: r, label: `${fmtRate(r)} kg` })), draft.rate, (v) => { draft.rate = v; }, { label: 'Ritmo a settimana' }),
    h('p', { class: 'hint' }, '0,5 kg a settimana è un ritmo sostenibile per la maggior parte delle persone.'));

  const modeSeg = segmented([{ value: 'rate', label: 'Con un ritmo' }, { value: 'date', label: 'Entro una data' }], draft.mode, (v) => { draft.mode = v; sync(); }, { label: 'Come vuoi perdere peso' });
  const loseBox = h('div', { class: 'stack' }, kg.el, modeSeg, rateField, dateField);

  function sync() {
    loseBox.hidden = draft.goalType !== 'lose';
    rateField.hidden = draft.mode !== 'rate';
    dateField.hidden = draft.mode !== 'date';
  }

  const form = h('form', { class: 'stack', novalidate: true },
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Sesso'),
      segmented([{ value: 'M', label: 'Uomo' }, { value: 'F', label: 'Donna' }], draft.sex, (v) => { draft.sex = v; showErr(sexErr, null); }, { label: 'Sesso' }),
      h('p', { class: 'hint' }, 'La formula ha una versione per gli uomini e una per le donne.'), sexErr),
    age.el,
    h('div', { class: 'grid-2' }, height.el, weight.el),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Quanto ti muovi'),
      choices(ACTIVITY.map((a) => ({ value: a.level, title: a.label, text: a.desc })), draft.activity, (v) => { draft.activity = v; showErr(actErr, null); }, { label: 'Livello di attività' }),
      actErr),
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Obiettivo'),
      segmented([{ value: 'maintain', label: 'Mantenere il peso' }, { value: 'lose', label: 'Perdere peso' }], draft.goalType, (v) => { draft.goalType = v; sync(); }, { label: 'Obiettivo' })),
    loseBox,
    h('button', { class: 'btn', type: 'submit' }, editing ? 'Salva' : 'Calcola il mio fabbisogno'));
  sync();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = {
      age: age.check(),
      height: height.check(),
      weight: weight.check(),
    };
    let ok = values.age != null && values.height != null && values.weight != null;
    if (!draft.sex) { showErr(sexErr, 'Scegli uomo o donna'); ok = false; }
    if (!draft.activity) { showErr(actErr, 'Scegli quanto ti muovi'); ok = false; }
    let goal = { type: 'maintain' };
    if (draft.goalType === 'lose') {
      const k = kg.check();
      if (k == null) ok = false;
      else if (values.weight != null && values.weight - k < 35) { kg.setError('Il peso da raggiungere deve restare sopra i 35 kg'); ok = false; }
      if (draft.mode === 'date') {
        const by = dateInput.value;
        if (!by || by <= dayKey()) { showErr(dateErr, 'Scegli una data futura'); ok = false; }
        goal = { type: 'lose', kg: k, by };
      } else {
        goal = { type: 'lose', kg: k, rate: draft.rate };
      }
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
    });
    refreshPlanTargets();
    navigate('profilo', editing ? null : 'risultati');
  });

  root.append(
    editing
      ? topbar('Modifica profilo', { back: () => history.back() })
      : h('div', { class: 'stack', style: { padding: '18px 2px 8px' } },
        h('h1', { style: { fontSize: '28px', fontWeight: '700', letterSpacing: '-.02em' } }, 'Il tuo profilo'),
        h('p', { class: 'lede' }, 'Con pochi dati calcolo quante calorie e quante proteine ti servono ogni giorno. Restano solo su questo telefono.')),
    h('div', { style: { marginTop: '14px' } }, form),
  );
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
  root.append(
    topbar('Il tuo fabbisogno', { back: () => navigate('profilo', 'modifica') }),
    installHint(),
    ...needsBlocks(),
    h('div', { style: { marginTop: '20px' } }, h('button', { class: 'btn', type: 'button', onclick: () => navigate('oggi') }, 'Inizia il diario')),
  );
}

export function renderProfile(root) {
  root.append(
    topbar('Profilo', { left: true }),
    ...needsBlocks(),
    dataSection(),
  );
}

function needsBlocks() {
  const p = store.state.profile;
  const n = computeNeeds(p, dayKey());
  const act = ACTIVITY.find((a) => a.level === p.activity);
  const lose = p.goal.type === 'lose' && p.goal.kg > 0;
  const goalWeight = Math.round((p.weight - (lose ? p.goal.kg : 0)) * 10) / 10;

  const who = h('div', { class: 'panel who' },
    h('div', { class: 'small' },
      h('b', null, `${p.sex === 'F' ? 'Donna' : 'Uomo'} · ${p.age} anni`), h('br'),
      h('span', { class: 'muted num' }, `${fmtInt(p.height)} cm · ${fmtNum(p.weight)} kg · ${act?.label ?? ''}`)),
    h('a', { class: 'link', href: '#/profilo/modifica' }, 'Modifica'));

  const row = (k, sub, v, unit) => h('div', { class: 'needrow' },
    h('div', { class: 'k' }, k, h('small', null, sub)),
    h('div', { class: 'v num' }, v, h('small', null, unit)));
  const needs = h('div', { class: 'panel needs', style: { marginTop: '12px' } },
    row('A riposo', 'Quello che bruci anche da fermo', fmtInt(n.bmr), 'kcal'),
    row('Per mantenere il peso', 'Con il tuo livello di attività', fmtInt(n.tdee), 'kcal'),
    row('Proteine ogni giorno', lose ? '1,5 g per kg del peso obiettivo' : '1,5 g per kg del tuo peso', fmtInt(n.protein), 'g'));

  const when = h('div', { class: 'when' });
  let lbl;
  if (!lose) {
    lbl = 'Per mantenere il peso mangia ogni giorno circa';
    when.append(`Restando su queste calorie il tuo peso dovrebbe restare intorno a ${fmtNum(p.weight)} kg.`);
  } else {
    lbl = `Per perdere ${fmtNum(p.goal.kg)} kg mangia ogni giorno circa`;
    if (n.warnings.includes('date-past')) {
      when.append('La data che avevi scelto è passata: scegline una nuova in ', h('a', { href: '#/profilo/modifica', style: { color: 'inherit' } }, 'Modifica'), '.');
    } else if (n.flooredAt) {
      when.append(`Per sicurezza non scendiamo sotto ${fmtInt(n.floor)} kcal: arriverai al tuo peso intorno al `, h('b', null, fmtDateFull(n.reachDate)), '.');
    } else if (n.reachDate) {
      when.append(`Perdi ${fmtRate(n.ratePerWeek)} kg a settimana: arrivi a ${fmtNum(goalWeight)} kg ${p.goal.by ? 'entro il' : 'intorno al'} `, h('b', null, fmtDateFull(n.reachDate)), '.');
    }
  }
  const goal = h('div', { class: 'goal', style: { marginTop: '12px' } },
    h('div', { class: 'lbl' }, lbl),
    h('div', { class: 'big num' }, fmtInt(n.target), h('small', null, 'kcal')),
    when);

  const out = [who, needs, goal];
  if (n.warnings.includes('too-fast')) {
    out.push(h('div', { class: 'banner warn', role: 'note' }, h('div', { class: 'grow' }, 'Perdere più di 1 kg a settimana è troppo veloce: prova una data più lontana.')));
  }
  if (lose && !p.goal.by) {
    out.push(h('p', { class: 'section-title' }, 'Ritmo'));
    out.push(segmented(RATES.map((r) => ({ value: r, label: `${fmtRate(r)} kg` })), p.goal.rate ?? 0.5, (v) => {
      commit((s) => { s.profile = { ...s.profile, goal: { ...s.profile.goal, rate: v } }; });
      refreshPlanTargets();
      rerender();
    }, { label: 'Ritmo a settimana' }));
  }
  out.push(h('p', { class: 'note', style: { marginTop: '16px' } }, DISCLAIMER));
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

export function downloadBackup() {
  const now = new Date();
  commit((s) => { s.lastBackup = now.toISOString(); });
  const blob = new Blob([exportBackup(store.state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `diario-calorie-${dayKey(now)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Backup scaricato');
}

function dataSection() {
  const s = store.state;
  const err = h('p', { class: 'err', hidden: true, role: 'alert' });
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
    toast('Backup ripristinato');
    navigate('oggi');
  });
  const last = s.lastBackup ? `Ultimo backup: ${fmtDateFull(dayKey(new Date(s.lastBackup)))}.` : 'Non hai ancora fatto un backup.';
  return h('section', { 'aria-label': 'I tuoi dati' },
    h('p', { class: 'section-title' }, 'I tuoi dati'),
    h('div', { class: 'panel pad stack' },
      h('p', { class: 'small', style: { lineHeight: '1.45' } }, 'I dati restano solo su questo telefono. Scarica un backup ogni tanto e conservalo: ti serve se cambi telefono o se il browser cancella i dati. ', h('span', { class: 'muted' }, last)),
      h('button', { class: 'btn', type: 'button', onclick: downloadBackup }, 'Scarica backup'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => file.click() }, 'Ripristina backup'),
      file, err),
    h('div', { style: { marginTop: '12px' } },
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        const ok = await confirmSheet({ title: 'Cancella tutti i dati', text: 'Profilo, diario, alimenti aggiunti e piano verranno cancellati da questo telefono. Non si può annullare: se vuoi, scarica prima un backup.', yes: 'Cancella tutto', danger: true });
        if (!ok) return;
        store.replace(emptyState());
        toast('Dati cancellati');
        navigate('oggi');
      } }, 'Cancella tutti i dati')));
}
