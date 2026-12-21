// Browser check for photo storage (IndexedDB) and on-device OCR (vendored Tesseract).
// Run: node tests/e2e/ocr.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip' };

const requests = [];
const server = createServer(async (req, res) => {
  requests.push(req.url);
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}

const browser = await chromium.launch();
const page = await browser.newPage();
const outside = [];
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) outside.push(r.url()); });
try {
  await page.goto(`${BASE}tests/e2e/blank.html`);
  const result = await page.evaluate(async () => {
    const out = {};
    try {
      const photos = await import('/src/lib/photos.js');
      const ocr = await import('/src/lib/ocr.js');
      const c = document.createElement('canvas');
      c.width = 900; c.height = 260;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#000'; g.font = '28px sans-serif';
      g.fillText('GLICEMIA 92 mg/dL', 40, 90);
      g.fillText('COLESTEROLO TOTALE 196 mg/dL', 40, 170);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const small = await photos.resizeImage(blob, 450);
      const bmp = await createImageBitmap(small);
      out.resized = [bmp.width, bmp.height, small.type];
      const id = await photos.savePhoto(small);
      const back = await photos.getPhoto(id);
      out.roundTrip = back && back.size === small.size;
      out.all = (await photos.allPhotos()).length;
      await photos.deletePhoto(id);
      out.afterDelete = await photos.getPhoto(id);
      const b64 = await photos.blobToBase64(small);
      out.b64 = (photos.base64ToBlob(b64, 'image/jpeg')).size === small.size;
      const progress = [];
      out.text = await ocr.readPages([blob], (p) => progress.push(p));
      out.progress = progress.length > 0 && progress.every((p) => p.pages === 1);
    } catch (e) {
      out.error = String(e && e.message || e);
    }
    return out;
  });
  check('modules load and run', !result.error, result.error || '');
  check('resizeImage keeps the long side at the limit as JPEG', result.resized && result.resized[0] === 450 && result.resized[2] === 'image/jpeg', JSON.stringify(result.resized));
  check('savePhoto → getPhoto round-trips the blob', result.roundTrip === true);
  check('allPhotos lists the saved photo', result.all >= 1, String(result.all));
  check('deletePhoto removes it', result.afterDelete === null);
  check('base64 round-trip keeps the size', result.b64 === true);
  check('OCR reads GLICEMIA', /GLICEMIA/i.test(result.text || ''), JSON.stringify(result.text));
  check('OCR reads 196', /196/.test(result.text || ''));
  check('OCR reports progress per page', result.progress === true);
  check('OCR files come from the app itself', outside.length === 0, outside.join(' '));
  check('Tesseract served from vendor/tesseract/', requests.some((u) => u.includes('/vendor/tesseract/')));

  // OCR unavailable: a missing script rejects with ocr-unavailable
  const page2 = await browser.newPage();
  await page2.route('**/vendor/tesseract/**', (r) => r.fulfill({ status: 404, body: 'no' }));
  await page2.goto(`${BASE}tests/e2e/blank.html`);
  const err = await page2.evaluate(async () => {
    const ocr = await import('/src/lib/ocr.js');
    const c = document.createElement('canvas'); c.width = 10; c.height = 10;
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    try { await ocr.readPages([blob], () => {}); return 'no error'; } catch (e) { return e.message; }
  });
  check('missing Tesseract rejects with ocr-unavailable', err === 'ocr-unavailable', err);

  // Language data download fails after the library loaded: rejects, does not hang
  const page3 = await browser.newPage();
  await page3.route('**/vendor/tesseract/ita.traineddata.gz', (r) => r.fulfill({ status: 500, body: 'no' }));
  await page3.goto(`${BASE}tests/e2e/blank.html`);
  const err3 = await page3.evaluate(async () => {
    const ocr = await import('/src/lib/ocr.js');
    const c = document.createElement('canvas'); c.width = 10; c.height = 10;
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const timeout = new Promise((r) => setTimeout(() => r('timeout'), 30000));
    try { return await Promise.race([ocr.readPages([blob], () => {}).then(() => 'no error'), timeout]); } catch (e) { return e.message; }
  });
  check('failed language download rejects with ocr-unavailable', err3 === 'ocr-unavailable', err3);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
