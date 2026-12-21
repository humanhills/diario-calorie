// Open Food Facts client (free, open database of packaged products).
const FIELDS = 'code,product_name,product_name_it,brands,nutriments,serving_quantity';
const BASE = 'https://world.openfoodfacts.org';
const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

export function mapProduct(p) {
  if (!p) return null;
  const name = String(p.product_name_it || p.product_name || '').trim();
  if (!name) return null;
  const n = p.nutriments || {};
  let kcal = Number(n['energy-kcal_100g']);
  if (!Number.isFinite(kcal) || kcal <= 0) {
    const kj = Number(n.energy_100g ?? n['energy-kj_100g']);
    kcal = Number.isFinite(kj) && kj > 0 ? kj / 4.184 : NaN;
  }
  if (!Number.isFinite(kcal)) return null;
  const brand = String(p.brands || '').split(',')[0].trim();
  const serving = Number(p.serving_quantity);
  const saltRaw = Number(n.salt_100g);
  const sodium = Number(n.sodium_100g);
  let salt = null;
  if (n.salt_100g != null && Number.isFinite(saltRaw)) salt = Math.round(saltRaw * 100) / 100;
  else if (n.sodium_100g != null && Number.isFinite(sodium)) salt = Math.round(sodium * 2.5 * 100) / 100;
  return {
    id: `off-${p.code}`,
    name: brand ? `${name} · ${brand}` : name,
    group: 'altro',
    roles: [],
    kcal: Math.round(kcal),
    carbs: r1(n.carbohydrates_100g),
    protein: r1(n.proteins_100g),
    fat: r1(n.fat_100g),
    salt,
    portion: Number.isFinite(serving) && serving > 0 ? { label: 'porzione', grams: Math.round(serving) } : null,
    min: null, max: null, step: null,
    synonyms: [],
    source: 'web',
    barcode: String(p.code),
  };
}

async function getJson(url, { fetch = globalThis.fetch, signal } = {}) {
  let res;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('offline');
  }
  // Open Food Facts answers an unknown barcode with 404 and a JSON body (status 0).
  if (!res.ok && res.status !== 404) throw new Error('offline');
  try {
    return await res.json();
  } catch {
    if (res.status === 404) return {};
    throw new Error('offline');
  }
}

export async function searchOFF(query, opts = {}) {
  const q = encodeURIComponent(query.trim());
  const url = `${BASE}/cgi/search.pl?search_terms=${q}&search_simple=1&action=process&json=1&page_size=20&lc=it&cc=it&fields=${FIELDS}`;
  const data = await getJson(url, opts);
  return (data.products || []).map(mapProduct).filter(Boolean);
}

export async function fetchBarcode(code, opts = {}) {
  const data = await getJson(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`, opts);
  if (data.status !== 1 || !data.product) return null;
  return mapProduct({ code, ...data.product });
}
