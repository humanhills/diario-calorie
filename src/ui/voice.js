// Voice entry: listening sheet (or text fallback) and the "Ho capito questo" confirm sheet.
import { store, commit, openSheet, sheetLayout, rerender, toast, currentRoute } from './app.js';
import { h, icon, segmented, put } from './components.js';
import { openAddSheet, openGramsSheet, entryTime, saveWebFood } from './add.js';
import { parseUtterance } from '../lib/voice-parse.js';
import { valuesFor } from '../lib/nutrition.js';
import { addEntry, newId } from '../lib/store.js';
import { dayKey, fmtInt, fmtNum, MEALS, MEAL_LABEL } from '../lib/format.js';

const NO_MIC = 'Il microfono non è disponibile qui: tocca il microfono della tastiera e parla.';
const PRIVACY = 'Il riconoscimento vocale del telefono può inviare l\u2019audio a Google o Apple.';
const EXAMPLE = 'Dì cosa e quanto: «80 grammi di pasta», «due uova», «una mela»';
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']);

async function micPermission() {
  try {
    return (await navigator.permissions.query({ name: 'microphone' })).state;
  } catch {
    return 'unknown';
  }
}

// meal: the meal chosen before speaking; a meal named in the sentence wins.
export function openVoice({ day = dayKey(), meal: mealHint = null } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  openSheet((sheet, close) => {
    const head = h('div', { class: 'sheet-head' }, h('h2', { class: 'sr-only' }, 'Dimmi cosa hai mangiato'),
      h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Chiudi', style: { marginLeft: 'auto' }, onclick: close }, icon('close')));
    const hint = h('p', { class: 'l-hint' });
    const live = h('p', { class: 'l-text placeholder', 'aria-live': 'polite' });
    const body = h('div', { class: 'sheet-body' }, hint, live);
    const pulse = h('div', { class: 'pulse' }, h('span'), h('span'), h('button', { class: 'mic', type: 'button', 'aria-label': 'Ascolta di nuovo' }, icon('mic')));
    const done = h('button', { class: 'btn light', type: 'button' }, 'Fine');
    const typeInstead = h('button', { class: 'link', type: 'button', style: { color: '#A9B8FF', marginTop: '12px', padding: '6px' } }, 'Scrivi invece');
    const showNote = !store.state.voiceNoteSeen;
    const foot = h('div', { class: 'sheet-foot' },
      pulse, h('p', { class: 'l-ex' }, EXAMPLE), h('div', { style: { marginTop: '18px' } }, done),
      h('div', { class: 'center' }, typeInstead),
      showNote ? h('p', { class: 'l-ex', style: { fontSize: '12px', marginTop: '12px' } }, PRIVACY) : null);
    sheet.append(head, body, foot);
    if (showNote) commit((s) => { s.voiceNoteSeen = true; });

    let rec = null;
    let finalText = '';
    let textarea = null;
    let finished = false;

    function finish(text) {
      if (finished) return;
      finished = true;
      close();
      openConfirm(text.trim(), day, mealHint);
    }

    function fallback(reason) {
      const r = rec;
      rec = null;
      try { r?.abort(); } catch { /* ignore */ }
      if (textarea) return;
      typeInstead.remove();
      pulse.remove();
      hint.textContent = reason || NO_MIC;
      hint.style.color = '#fff';
      hint.style.fontWeight = '500';
      textarea = h('textarea', { rows: 5, placeholder: 'Per esempio: a pranzo 80 grammi di pasta al pomodoro e una mela', 'aria-label': 'Cosa hai mangiato' });
      textarea.value = finalText;
      live.replaceWith(h('div', { class: 'input', style: { marginTop: '16px', alignItems: 'flex-start' } }, textarea));
      setTimeout(() => textarea.focus(), 50);
    }

    function listen() {
      finalText = '';
      hint.textContent = 'Ti ascolto…';
      live.textContent = 'Parla pure, la frase comparirà qui.';
      live.classList.add('placeholder');
      pulse.classList.remove('idle');
      try {
        rec = new SR();
        rec.lang = 'it-IT';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
      } catch {
        fallback();
        return;
      }
      rec.onresult = (e) => {
        let interim = '';
        finalText = '';
        for (const r of e.results) {
          if (r.isFinal) finalText += r[0].transcript;
          else interim += r[0].transcript;
        }
        live.classList.remove('placeholder');
        live.textContent = `${finalText}${interim}`;
      };
      rec.onerror = (e) => {
        if (FATAL.has(e.error)) fallback();
        else if (e.error === 'no-speech') { hint.textContent = 'Non ho sentito niente.'; }
      };
      rec.onend = () => {
        if (!rec) return;
        pulse.classList.add('idle');
        const text = finalText || (live.classList.contains('placeholder') ? '' : live.textContent);
        if (text.trim()) finish(text);
        else {
          hint.textContent = 'Non ho sentito niente.';
          live.textContent = 'Tocca il microfono per riprovare.';
        }
      };
      const mine = rec;
      let started = false;
      rec.onaudiostart = () => { started = true; };
      try { rec.start(); } catch { fallback(); return; }
      // Some browsers expose the API but never start (e.g. iPhone home-screen apps): fall back.
      // While the phone is still asking for the microphone permission, wait for the person.
      micPermission().then((state) => {
        if (state === 'denied') { if (rec === mine && !started) { rec = null; try { mine.abort(); } catch { /* ignore */ } fallback(); } return; }
        if (state === 'prompt') {
          setTimeout(() => { if (!started && rec === mine && !finished) hint.textContent = 'Se il telefono chiede di usare il microfono, tocca Consenti.'; }, 4000);
        }
        setTimeout(() => {
          if (!started && rec === mine && !finished) { rec = null; try { mine.abort(); } catch { /* ignore */ } fallback(); }
        }, state === 'granted' ? 4000 : state === 'prompt' ? 15000 : 8000);
      });
    }

    typeInstead.addEventListener('click', () => fallback('Scrivi cosa hai mangiato, oppure detta con il microfono della tastiera.'));
    pulse.querySelector('.mic').addEventListener('click', () => { if (rec) rec.abort?.(); listen(); });
    done.addEventListener('click', () => {
      if (textarea) {
        if (textarea.value.trim()) finish(textarea.value);
        else textarea.focus();
      } else if (rec) {
        const mine = rec;
        try { mine.stop(); } catch { /* ignore */ }
        setTimeout(() => {
          if (finished || rec !== mine) return;
          rec = null;
          const t = live.classList.contains('placeholder') ? '' : live.textContent;
          if (t.trim()) finish(t);
          else fallback();
        }, 1500);
      }
    });
    close.onClose(() => { const r = rec; rec = null; try { r?.abort(); } catch { /* ignore */ } });

    if (SR) listen();
    else fallback();
  }, { dark: true, label: 'Dimmi cosa hai mangiato' });
}

// ---------- confirm ----------
export function openConfirm(text, day = dayKey(), mealHint = null) {
  const parsed = parseUtterance(text, store.allFoods(), new Date().getHours());
  let meal = parsed.mealSaid || !mealHint ? parsed.meal : mealHint;
  const items = parsed.items.map((x) => ({ ...x, key: newId('v') }));
  const unknown = [...parsed.unknown];

  openSheet((sheet, close) => {
    const { body, foot } = sheetLayout(sheet, close, 'Ho capito questo');
    const list = h('div');
    const main = h('button', { class: 'btn', type: 'button' });
    foot.append(main);
    put(body, 
      h('p', { class: 'small muted', style: { margin: '0 2px 12px' } }, `«${text}»`),
      segmented(MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] })), meal, (m) => { meal = m; }, { small: true, label: 'Pasto' }),
      list);

    function replaceItem(it, food, grams) {
      Object.assign(it, { food, grams, how: 'detto' });
      draw();
    }
    function editItem(it) {
      openGramsSheet({
        food: it.food, day, meal, grams: it.grams,
        onChoose: (food, grams) => replaceItem(it, food, grams),
        onChangeFood: () => openAddSheet({ day, meal, query: it.phrase || it.food.name, onChoose: (food, grams) => replaceItem(it, food, grams) }),
      });
    }

    function draw() {
      list.replaceChildren();
      if (items.length) {
        list.append(h('div', { class: 'panel list', style: { marginTop: '12px' } }, items.map((it) => {
          const v = valuesFor(it.food, it.grams);
          const r = h('div', { class: 'r', role: 'button', tabindex: '0' },
            h('div', { class: 'n' }, it.food.name, h('small', null, h('span', { class: 'num' }, `${fmtNum(it.grams)} g`), it.how === 'porzione' ? ' · porzione tipica' : '')),
            h('div', { class: 'kc num' }, fmtInt(v.kcal), h('small', null, 'kcal')),
            h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Togli ${it.food.name}`, style: { width: '36px', height: '36px', marginRight: '-8px', color: 'var(--ink-3)' }, onclick: (e) => {
              e.stopPropagation();
              items.splice(items.indexOf(it), 1);
              draw();
            } }, icon('close')));
          r.addEventListener('click', () => editItem(it));
          r.addEventListener('keydown', (e) => { if (e.key === 'Enter') editItem(it); });
          return r;
        })));
      } else {
        list.append(h('p', { class: 'note', style: { margin: '16px 2px' } }, unknown.length ? 'Non ho riconosciuto nessun alimento: cercali qui sotto.' : 'Non ho riconosciuto nessun alimento. Riprova dicendo cosa e quanto, per esempio «80 grammi di pasta».'));
      }
      if (unknown.length) {
        list.append(h('p', { class: 'section-title' }, 'Non riconosciuto'),
          h('div', { class: 'panel list' }, unknown.map((phrase) => h('div', { class: 'r' },
            h('div', { class: 'n' }, `«${phrase}»`, h('small', null, 'Cercalo nei tuoi alimenti o sul web')),
            h('button', { class: 'mini', type: 'button', onclick: () => openAddSheet({ day, meal, query: phrase, onChoose: (food, grams) => {
              unknown.splice(unknown.indexOf(phrase), 1);
              items.push({ food, grams, how: 'detto', phrase, key: newId('v') });
              draw();
            } }) }, 'Cerca')))));
      }
      if (items.length) list.append(h('p', { class: 'note', style: { margin: '10px 2px' } }, 'Tocca una riga per cambiare grammi o alimento.'));
      const kcal = items.reduce((s, it) => s + valuesFor(it.food, it.grams).kcal, 0);
      main.disabled = !items.length;
      main.textContent = items.length ? `Aggiungi ${items.length === 1 ? '1 alimento' : `${items.length} alimenti`} · ${fmtInt(kcal)} kcal` : 'Niente da aggiungere';
    }

    main.addEventListener('click', () => {
      if (!items.length) return;
      for (const it of items) if (it.food.source === 'web') saveWebFood(it.food);
      const n = items.length;
      commit((s) => {
        for (const it of items) {
          addEntry(s, { id: newId('e'), foodId: it.food.id, name: it.food.name, grams: it.grams, ...valuesFor(it.food, it.grams), meal, at: entryTime(day, meal) });
        }
      });
      toast(`${n === 1 ? 'Aggiunto 1 alimento' : `Aggiunti ${n} alimenti`} a ${MEAL_LABEL[meal]}`);
      close();
      if (currentRoute().tab === 'oggi') rerender();
    });
    draw();
  }, { label: 'Ho capito questo' });
}
