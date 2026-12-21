// Barcode scanning: BarcodeDetector when the browser has it, otherwise the vendored ZXing library.
import { store, openSheet, sheetLayout } from './app.js';
import { h } from './components.js';
import { openGramsSheet, openManualSheet, saveWebFood } from './add.js';
import { fetchBarcode } from '../lib/off.js';
import { dayKey, mealForHour } from '../lib/format.js';

const DENIED = 'Consenti l\u2019uso della fotocamera nelle impostazioni del telefono per leggere il codice a barre.';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
let zxingLoading = null;

function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  zxingLoading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing.min.js';
    s.onload = () => resolve(window.ZXing);
    s.onerror = () => { zxingLoading = null; reject(new Error('zxing')); };
    document.head.append(s);
  });
  return zxingLoading;
}

export function openScan({ day = dayKey(), meal = mealForHour(new Date().getHours()) } = {}) {
  return openScanSheet({
    onFood: (food) => openGramsSheet({ food, day, meal }),
    onManual: () => openManualSheet({ day, meal }),
  });
}

// Look a code up: the user's own foods first, then Open Food Facts.
// Returns { food } | { notFound: true } | { offline: true }.
export async function lookupCode(code) {
  const own = store.allFoods().find((f) => f.barcode === code);
  if (own) return { food: own };
  try {
    const food = await fetchBarcode(code);
    if (!food) return { notFound: true };
    saveWebFood(food);
    return { food: store.food(food.id) || food };
  } catch {
    return { offline: true };
  }
}

// Used after a code is read (and directly by tests): opens the grams sheet or the manual entry.
export async function handleCode(code, { onFood, onManual, setStatus } = {}) {
  const day = dayKey();
  const meal = mealForHour(new Date().getHours());
  onFood ||= (food) => openGramsSheet({ food, day, meal });
  onManual ||= () => openManualSheet({ day, meal });
  setStatus?.({ text: 'Cerco il prodotto…' });
  const r = await lookupCode(code);
  if (r.food) onFood(r.food);
  else if (r.notFound) setStatus ? setStatus({ title: 'Prodotto non trovato', text: `Il codice ${code} non è nella banca dati di Open Food Facts.`, manual: true }) : onManual();
  else setStatus?.({ title: 'Ricerca sul web non disponibile', text: 'Controlla la connessione e riprova, oppure inseriscilo a mano.', manual: true, retry: true });
  return r;
}

export function openScanSheet({ onFood, onManual }) {
  return openSheet((sheet, close) => {
    const { body } = sheetLayout(sheet, close, 'Leggi il codice a barre');
    sheet.querySelector('.sheet-foot').remove();
    const video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Fotocamera' });
    video.setAttribute('playsinline', '');
    video.muted = true;
    const box = h('div', { class: 'scanbox' }, video, h('div', { class: 'frame', 'aria-hidden': 'true' }));
    const status = h('div', { class: 'stack', style: { marginTop: '16px' }, 'aria-live': 'polite' });
    body.append(box, status);

    let stream = null;
    let timer = null;
    let reader = null;
    let done = false;

    function stop() {
      clearInterval(timer);
      timer = null;
      try { reader?.reset(); } catch { /* ignore */ }
      reader = null;
      for (const t of stream?.getTracks() || []) t.stop();
      stream = null;
    }
    close.onClose(() => { done = true; stop(); });

    function setStatus({ title, text, manual, retry }) {
      status.replaceChildren(...[
        title ? h('p', { style: { fontWeight: '600', fontSize: '16px' } }, title) : null,
        text ? h('p', { class: 'lede' }, text) : null,
        retry ? h('button', { class: 'btn', type: 'button', onclick: () => { done = false; start(); } }, 'Riprova') : null,
        manual ? h('button', { class: retry ? 'btn ghost' : 'btn', type: 'button', onclick: () => { close(); onManual?.(); } }, 'Inseriscilo a mano') : null].filter(Boolean));
    }

    async function found(code) {
      if (done) return;
      done = true;
      stop();
      navigator.vibrate?.(40);
      box.hidden = true;
      const r = await handleCode(code, { onFood: (food) => { close(); onFood(food); }, onManual: () => { close(); onManual?.(); }, setStatus });
      return r;
    }

    async function start() {
      box.hidden = false;
      setStatus({ text: 'Inquadra il codice a barre del prodotto dentro il riquadro.' });
      if (!navigator.mediaDevices?.getUserMedia) {
        box.hidden = true;
        setStatus({ title: 'Fotocamera non disponibile', text: 'Su questo dispositivo non riesco a usare la fotocamera.', manual: true });
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (e) {
        box.hidden = true;
        const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
        setStatus({ title: denied ? 'Fotocamera non autorizzata' : 'Fotocamera non disponibile', text: denied ? DENIED : 'Non riesco ad aprire la fotocamera.', manual: true });
        return;
      }
      if (done) { stop(); return; }
      video.srcObject = stream;
      try { await video.play(); } catch { /* autoplay may need the stream to be ready */ }

      let detector = null;
      if ('BarcodeDetector' in window) {
        try {
          const supported = await window.BarcodeDetector.getSupportedFormats?.();
          const formats = supported ? FORMATS.filter((f) => supported.includes(f)) : FORMATS;
          if (formats.length) detector = new window.BarcodeDetector({ formats });
        } catch { detector = null; }
      }
      if (detector) {
        timer = setInterval(async () => {
          if (done || video.readyState < 2) return;
          try {
            const codes = await detector.detect(video);
            if (codes[0]?.rawValue) found(codes[0].rawValue);
          } catch { /* keep trying */ }
        }, 250);
        return;
      }
      try {
        const ZX = await loadZXing();
        if (done) return;
        const hints = new Map([[ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]]]);
        reader = new ZX.BrowserMultiFormatReader(hints, 250);
        reader.decodeFromStream(stream, video, (result) => {
          if (result) found(result.getText());
        }).catch(() => {});
      } catch {
        stop();
        box.hidden = true;
        setStatus({ title: 'Lettore non disponibile', text: 'Non riesco a caricare il lettore di codici a barre.', manual: true });
      }
    }
    start();
  }, { label: 'Leggi il codice a barre' });
}
