// Photos (lab pages and progress photos) live in IndexedDB, not in localStorage.
// Database `diario-calorie`, store `photos`: { id, type, blob }.
// Every call rejects with Error('photos-unavailable') when IndexedDB cannot be used.
const DB = 'diario-calorie';
const STORE = 'photos';
let opening = null;

function unavailable() {
  return new Error('photos-unavailable');
}

function open() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB, 1);
    } catch {
      reject(unavailable());
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(unavailable());
    req.onblocked = () => reject(unavailable());
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(STORE, mode);
    } catch {
      reject(unavailable());
      return;
    }
    const store = tx.objectStore(STORE);
    let out;
    const req = fn(store);
    if (req) req.onsuccess = () => { out = req.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(unavailable());
    tx.onabort = () => reject(unavailable());
  });
}

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function savePhoto(blob, id = newId()) {
  await run('readwrite', (s) => s.put({ id, type: blob.type || 'image/jpeg', blob }));
  return id;
}

export async function getPhoto(id) {
  const row = await run('readonly', (s) => s.get(id));
  return row ? row.blob : null;
}

export async function deletePhoto(id) {
  await run('readwrite', (s) => s.delete(id));
}

export async function allPhotos() {
  return (await run('readonly', (s) => s.getAll())) || [];
}

export async function clearPhotos() {
  await run('readwrite', (s) => s.clear());
}

// Resize so the long side is at most maxSide; always JPEG at quality 0.85.
export async function resizeImage(file, maxSide) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('resize-failed'))), 'image/jpeg', 0.85));
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function base64ToBlob(data, type = 'image/jpeg') {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
