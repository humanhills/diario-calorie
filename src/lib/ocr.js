// Reads the text of lab report pages on the phone, with Tesseract (Italian).
// The library, its engine and the language data are served from vendor/tesseract/
// and loaded only the first time. Any load error rejects with Error('ocr-unavailable').
const BASE = new URL('../../vendor/tesseract/', import.meta.url).href;
let loading = null;

function loadScript() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${BASE}tesseract.min.js`;
    s.onload = () => (globalThis.Tesseract ? resolve(globalThis.Tesseract) : reject(new Error('ocr-unavailable')));
    s.onerror = () => {
      s.remove();
      reject(new Error('ocr-unavailable'));
    };
    document.head.append(s);
  }).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

// onProgress({ page, pages, pct }) with page counted from 1 and pct 0–100 over all pages.
export async function readPages(blobs, onProgress = () => {}) {
  const pages = blobs.length;
  let page = 1;
  const report = (p) => onProgress({ page, pages, pct: Math.round(((page - 1 + p) / pages) * 100) });
  // Tesseract hands worker errors to errorHandler instead of rejecting: turn them into a rejection.
  let fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  failed.catch(() => {});
  const guard = (p) => Promise.race([p, failed]);
  let worker;
  try {
    const T = await loadScript();
    report(0);
    worker = await guard(T.createWorker('ita', 1, {
      workerPath: `${BASE}worker.min.js`,
      corePath: BASE,
      langPath: BASE.replace(/\/$/, ''),
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === 'recognizing text') report(m.progress || 0);
      },
      errorHandler: () => fail(new Error('ocr-unavailable')),
    }));
  } catch {
    if (worker) worker.terminate().catch(() => {});
    throw new Error('ocr-unavailable');
  }
  try {
    const texts = [];
    for (; page <= pages; page++) {
      report(0);
      const { data } = await guard(worker.recognize(blobs[page - 1]));
      texts.push((data.text || '').trim());
      report(1);
    }
    return texts.join('\n\n');
  } catch {
    throw new Error('ocr-unavailable');
  } finally {
    worker.terminate().catch(() => {});
  }
}
