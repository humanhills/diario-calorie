// Service worker: the app works offline. Bump VERSION at every release so phones get the new files.
const VERSION = 'dc-v2';
// Tesseract (OCR) is big: not precached, kept in its own cache from the first use, across app versions.
const OCR_CACHE = 'dc-ocr';
const OCR_PATH = 'vendor/tesseract/';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'styles/app.css',
  'fonts/plus-jakarta-sans-400.woff2',
  'fonts/plus-jakarta-sans-500.woff2',
  'fonts/plus-jakarta-sans-600.woff2',
  'fonts/plus-jakarta-sans-700.woff2',
  'fonts/plus-jakarta-sans-800.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon.svg',
  'src/data/foods.js',
  'src/lib/format.js',
  'src/lib/health.js',
  'src/lib/needs.js',
  'src/lib/nutrition.js',
  'src/lib/ocr.js',
  'src/lib/off.js',
  'src/lib/photos.js',
  'src/lib/planner.js',
  'src/lib/search.js',
  'src/lib/store.js',
  'src/lib/voice-parse.js',
  'src/ui/add.js',
  'src/ui/app.js',
  'src/ui/components.js',
  'src/ui/foods.js',
  'src/ui/health.js',
  'src/ui/history.js',
  'src/ui/plan.js',
  'src/ui/profile.js',
  'src/ui/progress.js',
  'src/ui/scan.js',
  'src/ui/today.js',
  'src/ui/voice.js',
  'vendor/zxing.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Open Food Facts and any other site: straight to the network, never cached.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes(`/${OCR_PATH}`)) {
    event.respondWith((async () => {
      const cache = await caches.open(OCR_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
