// End-to-end smoke test in a real browser (Playwright), at phone size.
// Run: node tests/e2e/smoke.mjs   → prints each check, saves screenshots to design/screenshots/.
// Against the published site: SMOKE_URL=https://…/diario-calorie/ SMOKE_SHOTS=/tmp/shots node tests/e2e/smoke.mjs
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SHOTS = process.env.SMOKE_SHOTS || join(ROOT, 'design/screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const LIKES = ['petto-pollo', 'tacchino', 'merluzzo', 'salmone', 'tonno-naturale', 'uovo', 'yogurt-greco-0', 'parmigiano', 'ceci-secchi', 'lenticchie-secche', 'pasta-semola', 'riso', 'pane-integrale', 'fiocchi-avena', 'patate', 'zucchine', 'pomodorini', 'lattuga', 'mela', 'banana', 'olio-evo', 'mandorle', 'latte-ps', 'fette-biscottate'];
const SENTENCE = "A pranzo ho mangiato ottanta grammi di pasta al pomodoro, un'insalata con un cucchiaio d'olio, una mela e due crostini";

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = process.env.SMOKE_URL || `http://127.0.0.1:${server.address().port}/`;

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'it-IT', timezoneId: 'Europe/Rome' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await mkdir(SHOTS, { recursive: true });
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(450);
  await page.evaluate(() => document.getElementById('toast').replaceChildren());
  const text = await page.evaluate(() => document.body.innerText);
  check(`${name}: no stray "null" on screen`, !/\bnull\b/.test(text));
  await page.screenshot({ path: join(SHOTS, `${name}.png`), ...opts });
};
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('diario-calorie:v1')));
const todayKey = () => page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });

// Open Food Facts answers from the test fixtures (no real network calls).
const offSearch = await readFile(join(ROOT, 'tests/fixtures/off-search.json'), 'utf8');
await context.route('**/cgi/search.pl**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: offSearch }));

try {
  // 1. Onboarding in two steps, with the mockup example
  await page.goto(BASE);
  await page.waitForSelector('form');
  const dateIn = (days, year) => page.evaluate(async ([n, y]) => {
    const f = await import('./src/lib/format.js');
    const k = f.addDays(f.dayKey(), n);
    return y ? f.fmtDateFull(k) : f.keyToDate(k).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  }, [days, year]);
  check('onboarding step 1 of 2', (await page.textContent('#view')).includes('1 di 2'));
  const manifest = await page.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()));
  check('app name is KCounter (title, manifest, welcome)', (await page.title()) === 'KCounter' && manifest.name === 'KCounter' && manifest.short_name === 'KCounter' && (await page.textContent('#view')).includes('Benvenuto in KCounter'));
  await page.click('form button:has-text("Uomo")');
  const inputs = page.locator('form input');
  await inputs.nth(0).fill('40');
  await inputs.nth(1).fill('176');
  await inputs.nth(2).fill('84');
  await page.click('button:has-text("Poco attivo")');
  await shot('00a-dati');
  await page.click('button:has-text("Avanti")');
  await page.waitForSelector('.gtile[data-goal=lose]');
  check('onboarding step 2 of 2', (await page.textContent('#view')).includes('2 di 2'));
  await page.click('.gtile[data-goal=lose]');
  await page.fill('#goal-kg', '4');
  await page.click('form .seg button:has-text("0,5 kg")');
  const loseDate = await dateIn(56, false);
  const prevLose = await page.textContent('.preview');
  check(`lose 4 kg at 0,5: preview shows 1.849 and ${loseDate}`, prevLose.includes('1.849') && prevLose.includes(loseDate), prevLose);
  check('target weight 80 kg shown next to the kg', (await page.inputValue('#goal-weight')) === '80');
  await shot('00b-obiettivo');
  await page.click('.gtile[data-goal=gain]');
  await page.fill('#goal-kg', '4');
  await page.click('form .seg button:has-text("0,5 kg")');
  const prevGain = await page.textContent('.preview');
  const rates = await page.$$eval('form .seg button', (els) => els.map((e) => e.textContent));
  check('gain 4 kg at 0,5: preview shows 2.949', prevGain.includes('2.949'), prevGain);
  check('gain: no 0,75 kg option', !rates.some((t) => t.includes('0,75')), rates.join('|'));
  await page.click('.gtile[data-goal=lose]');
  await page.fill('#goal-kg', '4');
  await page.click('form .seg button:has-text("0,5 kg")');
  await page.click('button[type=submit]');
  await page.waitForSelector('.limits');
  const results = await page.textContent('#view');
  check('results show 1.745 / 2.399 / 1.849', ['1.745', '2.399', '1.849'].every((x) => results.includes(x)));
  check('results show the limits 120 g, 254 g, 72 g, 5 g', ['120 g', '254 g', '72 g', '5 g'].every((x) => results.includes(x)));
  const reach = await dateIn(56, true);
  check(`results show the date ${reach}`, results.includes(reach));
  await page.click('[aria-label="Chiudi il suggerimento"]').catch(() => {});
  await shot('01-fabbisogno');
  await page.click('button:has-text("Inizia il diario")');
  await page.waitForSelector('#add-food');
  // v2 shell: font, nav with 4 tabs and the centre add button, light theme only
  const shell = await page.evaluate(() => ({
    font: getComputedStyle(document.body).fontFamily,
    tabs: document.querySelectorAll('#tabbar .tab').length,
    fab: !!document.querySelector('#tabbar #add-fab'),
    dark: [...document.styleSheets].some((sh) => { try { return [...sh.cssRules].some((r) => /prefers-color-scheme:\s*dark/.test(r.cssText)); } catch { return false; } }),
    fontReady: document.fonts.check('700 16px "Plus Jakarta Sans"'),
  }));
  check('body font is Plus Jakarta Sans', /^"?Plus Jakarta Sans/.test(shell.font), shell.font);
  check('Plus Jakarta Sans is loaded', shell.fontReady);
  check('nav has 4 tabs and the add button', shell.tabs === 4 && shell.fab, `${shell.tabs} tabs, fab ${shell.fab}`);
  check('no dark colour scheme rules', !shell.dark);

  // Oggi: the add button is in view, four rings with their limits
  const addBox = await page.locator('#add-food').boundingBox();
  check('"Aggiungi cibo" is visible above the fold', !!addBox && addBox.y + addBox.height <= 844, JSON.stringify(addBox));
  const ringLabels = await page.$$eval('.macro .lab', (els) => els.map((e) => e.textContent));
  check('4 rings: Carboidrati, Proteine, Grassi, Sale', (await page.$$('.ring')).length === 4 && ringLabels.join() === 'Carboidrati,Proteine,Grassi,Sale', ringLabels.join());
  check('header links to Storico and Profilo', !!(await page.$('#open-history')) && !!(await page.$('#open-profile')));

  // 2. Add a food by search: the add button opens the choice of method
  await page.click('#add-food');
  await page.waitForSelector('.sheet .method');
  const methods = await page.$$eval('.sheet .method', (els) => els.map((e) => e.dataset.method));
  check('add choice: 4 methods (voce, barcode, cerca, mano)', methods.join() === 'voce,barcode,cerca,mano', methods.join());
  check('add choice: title "Aggiungi a …" with meal pills', /Aggiungi a /.test(await page.textContent('.sheet-head')) && (await page.$$('.sheet .seg button')).length === 4);
  await shot('03a-scelta');
  await page.click('.sheet .method[data-method=cerca]');
  await page.fill('.sheet input[type=search]', 'yogurt greco');
  await page.waitForSelector('.sheet .r:has-text("Yogurt greco 0%")');
  await page.waitForTimeout(900);
  check('web results section appears', (await page.textContent('.sheet-body')).includes('Dal web'));
  await shot('03-cerca');
  await page.click('.sheet .r:has-text("Yogurt greco 0%")');
  await page.waitForSelector('.grams');
  await page.click('.sheet .seg button:has-text("Spuntini")');
  await page.fill('.sheet .grams input', '150');
  const heads = await page.$$eval('.sheet .ntab th', (els) => els.map((e) => e.textContent.trim()));
  const rows = await page.$$eval('.sheet .ntab td:first-child', (els) => els.map((e) => e.textContent.trim()));
  check('grams sheet: columns "per 100 g" and "per 150 g"', heads.includes('per 100 g') && heads.includes('per 150 g'), heads.join('|'));
  check('grams sheet: a "Sale" row', rows.includes('Sale'), rows.join('|'));
  await shot('04-grammi');
  await page.fill('.sheet .grams input', '170');
  await page.click('.sheet-foot .btn');
  await page.waitForSelector('.item:has-text("Yogurt greco 0%")');
  check('search entry saved with 92 kcal', (await page.textContent('.item:has-text("Yogurt greco 0%")')).includes('92'));

  // 3. Voice (headless Chromium never starts the microphone: the text fallback appears)
  await page.click('.voicebtn');
  await page.waitForSelector('.sheet.dark');
  await shot('06-voce');
  await page.click('.sheet.dark button:has-text("Scrivi invece")');
  await page.waitForSelector('.sheet.dark textarea', { timeout: 8000 });
  await page.fill('.sheet.dark textarea', SENTENCE);
  await page.click('.sheet.dark .btn');
  await page.waitForSelector('text=Ho capito questo');
  const confirmBtn = await page.textContent('.sheet-foot .btn');
  check('voice confirm: 5 foods, 500 kcal', confirmBtn.includes('5 alimenti') && confirmBtn.includes('500'), confirmBtn);
  check('voice confirm: «due crostini» not recognised', (await page.textContent('.sheet-body')).includes('«due crostini»'));
  await shot('07-ho-capito');
  await page.click('.sheet-foot .btn');
  await page.waitForTimeout(300);
  const today = await todayKey();
  const pranzo = ((await state()).days[today] || []).filter((e) => e.meal === 'pranzo');
  check('voice added 5 entries to Pranzo', pranzo.length === 5, `${pranzo.length}`);

  // Some past days, so Storico has something to show
  await page.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem('diario-calorie:v1'));
    const add = (k, meal, kcal) => (s.days[k] ||= []).push({ id: `p-${k}-${meal}`, foodId: null, name: 'Pasto', grams: null, kcal, carbs: 0, protein: 0, fat: 0, meal, at: `${k}T12:00:00` });
    const back = (n) => { const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    [[1, [430, 760, 190, 1030]], [2, [300, 700, 180, 1000]], [3, [380, 650, 160, 900]], [4, [360, 720, 210, 830]], [5, [410, 700, 200, 980]], [6, [350, 610, 140, 930]]]
      .forEach(([n, k]) => ['colazione', 'pranzo', 'spuntini', 'cena'].forEach((m, i) => add(back(n), m, k[i])));
    s.firstUse = back(6);
    s.lastBackup = new Date().toISOString();
    localStorage.setItem('diario-calorie:v1', JSON.stringify(s));
  }, today);
  await page.goto(`${BASE}#/oggi`);
  await page.reload();
  await page.waitForSelector('#add-food');
  await shot('02-oggi');

  // A salty day: 100 g of prosciutto crudo and 80 g of parmigiano take salt over 5 g
  await page.evaluate(async (t) => {
    const { BASE_FOODS } = await import('./src/data/foods.js');
    const { valuesFor } = await import('./src/lib/nutrition.js');
    const s = JSON.parse(localStorage.getItem('diario-calorie:v1'));
    for (const [id, g] of [['prosciutto-crudo', 100], ['parmigiano', 80]]) {
      const f = BASE_FOODS.find((x) => x.id === id);
      (s.days[t] ||= []).push({ id: `salt-${id}`, foodId: id, name: f.name, grams: g, ...valuesFor(f, g), meal: 'cena', at: `${t}T20:00:00` });
    }
    localStorage.setItem('diario-calorie:v1', JSON.stringify(s));
  }, today);
  await page.reload();
  await page.waitForSelector('#add-food');
  const salt = await page.$eval('.macro:has(.lab:text-is("Sale"))', (el) => ({ cls: el.className, text: el.textContent }));
  check('Sale ring over 5 g turns red and says "oltre 5"', salt.cls.includes('over') && salt.text.includes('oltre 5'), salt.text);
  await shot('02b-oggi-sale');
  await page.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem('diario-calorie:v1'));
    s.days[t] = s.days[t].filter((e) => !e.id.startsWith('salt-'));
    localStorage.setItem('diario-calorie:v1', JSON.stringify(s));
  }, today);
  await page.reload();
  await page.waitForSelector('#add-food');

  // 4. Plan from the design likes
  await page.goto(`${BASE}#/piano`);
  await page.click('button:has-text("Scegli i cibi")');
  await page.waitForSelector('.grp');
  const names = await page.evaluate((ids) => import('./src/data/foods.js').then((m) => ids.map((id) => m.BASE_FOODS.find((f) => f.id === id).name.replace(/,\s*(crud[oa]|secch[ie]|sgocciolat[oa]|al naturale)$/i, ''))), LIKES);
  for (const n of names) await page.click(`.chip >> text="${n}"`);
  check('likes picker accepts the 24 design foods', (await page.textContent('.actions .btn')).includes('24 cibi'));
  await shot('08-cosa-ti-piace');
  await page.click('.actions .btn');
  await page.waitForSelector('.week');
  const plan = (await state()).plan;
  const limits = await page.evaluate(async (p) => {
    const { dayTotals } = await import('./src/lib/planner.js');
    const { BASE_FOODS } = await import('./src/data/foods.js');
    const byId = new Map(BASE_FOODS.map((f) => [f.id, f]));
    return p.days.map((d) => dayTotals(d, byId));
  }, plan);
  check('plan: every day between 95% and 100% of 1.849 kcal', limits.every((t) => t.kcal <= 1849 && t.kcal >= 0.95 * 1849), limits.map((t) => t.kcal).join(' '));
  check('plan: every day at least 120 g of protein', limits.every((t) => t.protein >= 120), limits.map((t) => t.protein).join(' '));
  await shot('09-piano');
  const s0 = await page.textContent('.dsum');
  check('plan summary shows carbs, fat and salt with their limits', ['Carb.', 'Grassi', 'Sale'].every((x) => s0.includes(x)) && s0.includes('/5'), s0);
  const before = ((await state()).days[today] || []).length;
  await page.click('section[aria-label=Colazione] .eat');
  await page.waitForSelector('section[aria-label=Colazione] .eat.done');
  const after = ((await state()).days[today] || []).length;
  check('"L\'ho mangiato" copies breakfast into the diary', after - before === plan.days[0].meals.colazione.length, `${after - before}`);
  check('the button reads "Nel diario"', (await page.textContent('section[aria-label=Colazione] .eat')).includes('Nel diario'));
  await page.click('section[aria-label=Pranzo] .eat');
  await page.waitForSelector('section[aria-label=Pranzo] .eat.done');
  const lunchNames = plan.days[0].meals.pranzo.map((it) => it.foodId);
  const diaryLunch = ((await state()).days[today] || []).filter((e) => e.meal === 'pranzo').map((e) => e.foodId);
  check('Oggi lunch has the plan\'s foods', lunchNames.every((id) => diaryLunch.includes(id)), diaryLunch.join(' '));
  // Variants for dinner
  const dinnerBefore = (await state()).plan.days[0].meals.cena.map((it) => it.foodId).join();
  await page.click('section[aria-label=Cena] .var');
  await page.waitForSelector('.sheet .variant');
  const nVar = (await page.$$('.sheet .variant')).length;
  const useBtns = (await page.$$('.sheet .variant button:has-text("Usa questa")')).length;
  check('dinner variants: at least 2 cards with "Usa questa"', nVar >= 2 && useBtns >= 2, `${nVar} cards, ${useBtns} buttons`);
  await shot('10-varianti');
  await page.click('.sheet .variant:not(.current) button:has-text("Usa questa")');
  await page.waitForTimeout(300);
  const pAfter = (await state()).plan;
  const dinnerAfter = pAfter.days[0].meals.cena.map((it) => it.foodId).join();
  const dayAfter = await page.evaluate(async (d) => {
    const { dayTotals } = await import('./src/lib/planner.js');
    const { BASE_FOODS } = await import('./src/data/foods.js');
    return dayTotals(d, new Map(BASE_FOODS.map((f) => [f.id, f])));
  }, pAfter.days[0]);
  check('using a variant changes dinner and the day stays within 1.849 kcal', dinnerAfter !== dinnerBefore && dayAfter.kcal <= 1849, `${dayAfter.kcal}`);
  await page.click('button:has-text("Nuova settimana")');
  await page.waitForSelector('.vars .r');
  check('new week proposes at least 4 variations', (await page.$$('.vars .r')).length >= 4);
  await shot('10-variazioni');
  await page.click('[aria-label="Indietro"]');

  // 4b. Alimenti: diet filters
  await page.goto(`${BASE}#/alimenti`);
  await page.waitForSelector('.tile[data-value=vegani]');
  await page.click('.tile[data-value=vegani]');
  await page.waitForTimeout(150);
  const veganList = await page.textContent('#view');
  check('Alimenti "Vegani" lists Tempeh and not Petto di pollo', veganList.includes('Tempeh') && !veganList.includes('Petto di pollo'));
  await shot('08b-alimenti-vegani');
  await page.click('.tile[data-value=tutti]');

  // 5. History
  await page.goto(`${BASE}#/storico`);
  await page.waitForSelector('.days');
  check('history shows the 7-day average', !!(await page.$('.avg')));
  await shot('05-storico');

  // 5b. Progressi: a new weight updates the profile; a photo is kept in IndexedDB
  await page.goto(`${BASE}#/profilo`);
  await page.click('#open-progress');
  await page.waitForSelector('#new-weight');
  await page.click('#new-weight');
  await page.fill('#w-kg', '83');
  await page.click('.sheet-foot .btn');
  await page.waitForTimeout(250);
  const toastText = await page.textContent('#toast');
  check('new weight 83 kg updates the profile', (await state()).profile.weight === 83, `${(await state()).profile.weight}`);
  check('toast "Fabbisogno aggiornato"', toastText.includes('Fabbisogno aggiornato'), toastText);
  await shot('11-progressi-peso');
  await page.click('.seg button:has-text("Foto")');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#2E9E4F'; x.fillRect(0, 0, 60, 80); return c.toDataURL('image/png').split(',')[1]; });
  await page.setInputFiles('#photo-input', { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForSelector('.sheet #ph-date');
  await page.click('.sheet-foot .btn');
  await page.waitForSelector('.photos .ph');
  const todayShort = await page.evaluate(async () => { const f = await import('./src/lib/format.js'); return f.fmtDateShort(f.dayKey()); });
  const grid = await page.$$eval('.photos .ph', (els) => els.map((e) => e.textContent));
  check(`photo grid: 1 photo dated ${todayShort}`, grid.length === 1 && grid[0].includes(todayShort), grid.join('|'));
  await shot('12-progressi-foto');
  await page.reload();
  await page.click('.seg button:has-text("Foto")');
  await page.waitForSelector('.photos .ph img', { timeout: 8000 }).catch(() => {});
  check('photo still there after reload', (await page.$$('.photos .ph img')).length === 1);

  // 5c. Salute: blood pressure
  await page.goto(`${BASE}#/salute`);
  await page.waitForSelector('#new-bp');
  await page.click('#new-bp');
  await page.fill('#bp-sys', '80');
  await page.fill('#bp-dia', '90');
  await page.click('.sheet-foot .btn');
  check('80/90 shows the diastolic error', (await page.textContent('.sheet')).includes('La minima deve essere più bassa della massima'));
  await page.fill('#bp-sys', '134');
  await page.fill('#bp-dia', '86');
  await page.fill('#bp-pulse', '72');
  await page.click('.sheet-foot .btn');
  await page.waitForSelector('.bp-list .pill');
  check('134/86 is listed as Normale-alta', (await page.textContent('.bp-list')).includes('Normale-alta'));
  check('the medical note is shown', (await page.textContent('#view')).includes('parlane con il tuo medico'));
  await shot('13-salute-pressione');

  // 5d. Salute: a lab report read from a photo
  const labPng = async (pg) => Buffer.from(await pg.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 260;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000'; g.font = '28px sans-serif';
    g.fillText('GLICEMIA 92 mg/dL', 40, 90);
    g.fillText('COLESTEROLO TOTALE 196 mg/dL', 40, 170);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.click('.seg button:has-text("Analisi")');
  await page.waitForSelector('#new-lab');
  await page.click('#new-lab');
  await page.setInputFiles('#lab-pick', { name: 'analisi.png', mimeType: 'image/png', buffer: await labPng(page) });
  await page.waitForSelector('#lab-text', { timeout: 120000 });
  await page.waitForTimeout(200);
  check('OCR text contains GLICEMIA', /GLICEMIA/i.test(await page.inputValue('#lab-text')), await page.inputValue('#lab-text'));
  await shot('14-analisi-controllo');
  await page.fill('#lab-date', today);
  await page.click('#lab-save');
  await page.waitForSelector('.labc');
  check('the lab report is listed', (await page.textContent('.labs')).includes('Esami del sangue'));
  await page.fill('#lab-search', 'glicemia');
  await page.waitForTimeout(150);
  check('search "glicemia" finds it', (await page.$$('.labc')).length === 1);
  await page.fill('#lab-search', 'ferritina');
  await page.waitForTimeout(150);
  check('search "ferritina" finds nothing', (await page.$$('.labc')).length === 0);
  await page.fill('#lab-search', '');
  await shot('15-analisi-elenco');

  // 5e. Text reading unavailable: the photos are still saved and the text can be typed
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' });
  await ctx2.route('**/src/lib/ocr.js', (r) => r.abort());
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(BASE);
  const saved = await state();
  await p2.evaluate((st) => localStorage.setItem('diario-calorie:v1', JSON.stringify(st)), saved);
  await p2.goto(`${BASE}#/salute/analisi`);
  await p2.reload();
  await p2.waitForSelector('#new-lab');
  await p2.click('#new-lab');
  await p2.setInputFiles('#lab-pick', { name: 'analisi.png', mimeType: 'image/png', buffer: await labPng(p2) });
  await p2.waitForSelector('#lab-text', { timeout: 30000 });
  check('OCR unavailable: fallback message', (await p2.textContent('.sheet')).includes('Non sono riuscito a leggere il testo: scrivilo tu o salva solo le foto.'));
  check('OCR unavailable: empty text', (await p2.inputValue('#lab-text')) === '');
  await p2.fill('#lab-date', today);
  await p2.click('#lab-save');
  await p2.waitForTimeout(400);
  check('OCR unavailable: the report is still saved', (await p2.$$('.labc')).length === 2, `${(await p2.$$('.labc')).length}`);
  await ctx2.close();

  // 6. Offline: reload without network, the diary is still there
  await page.goto(`${BASE}#/oggi`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#add-food', { timeout: 8000 });
  const items = await page.$$('.item');
  check('offline reload still shows Oggi with the entries', items.length >= 9, `${items.length} entries`);
  await context.setOffline(false);

  // 6b. Backup with photos: download, delete everything, restore from the onboarding
  const beforeBackup = await state();
  const photoCount = () => page.evaluate(async () => (await (await import('./src/lib/photos.js')).allPhotos()).length);
  const nPhotos = await photoCount();
  await page.goto(`${BASE}#/profilo`);
  await page.click('button:has-text("Scarica backup")');
  await page.waitForSelector('.sheet :text("Il backup pesa circa")');
  check('backup sheet says how big the file is', /Il backup pesa circa [\d,]+ MB/.test(await page.textContent('.sheet')), await page.textContent('.sheet .sheet-body'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.sheet button:has-text("Scarica")')]);
  const dlPath = await dl.path();
  const backup = JSON.parse(readFileSync(dlPath, 'utf8'));
  const progPhoto = beforeBackup.progressPhotos[0]?.photoId;
  check('backup is version 2 with the photos', backup.version === 2 && backup.photos.length === nPhotos && backup.photos.some((x) => x.id === progPhoto), `${backup.version} ${backup.photos.length}/${nPhotos}`);
  await page.click('button:has-text("Cancella tutti i dati")');
  await page.click('.sheet button:has-text("Cancella tutto")');
  await page.waitForSelector('#p-age');
  check('"Cancella tutti i dati" also removes the photos', (await photoCount()) === 0);
  await page.click('button:has-text("Ripristina un backup")');
  await page.setInputFiles('input[aria-label="File di backup"]', dlPath);
  await page.click('.sheet button:has-text("Sostituisci")');
  await page.waitForSelector('#add-food');
  await page.waitForFunction(async (n) => (await (await import('./src/lib/photos.js')).allPhotos()).length === n, nPhotos, { timeout: 8000 }).catch(() => {});
  const restored = await state();
  check('restore brings back the pressure readings and the analyses', restored.pressure.length === beforeBackup.pressure.length && restored.labs.length === beforeBackup.labs.length, `${restored.pressure.length} ${restored.labs.length}`);
  check('restore brings back the photos', (await photoCount()) === nPhotos);
  await page.goto(`${BASE}#/profilo/progressi`);
  await page.click('.seg button:has-text("Foto")');
  await page.waitForSelector('.photos .ph img', { timeout: 8000 }).catch(() => {});
  check('the restored progress photo is shown', (await page.$$('.photos .ph img')).length === 1);

  // 6c. A version 1 backup file restores and gets the new lists
  const v1 = { app: 'diario-calorie', version: 1, exportedAt: '2026-11-30T10:00:00.000Z', state: {
    version: 1, profile: { sex: 'F', age: 35, height: 165, weight: 70, activity: 2, goal: { type: 'maintain' } }, foods: [], favorites: [], usage: {}, overrides: {},
    days: { '2026-11-30': [{ id: 'e1', foodId: 'mela', name: 'Mela', grams: 150, kcal: 78, carbs: 21, protein: 0, fat: 0, meal: 'spuntini', at: '2026-11-30T16:00:00' }] },
    likes: [], plan: null, planHistory: [], lastBackup: null, firstUse: '2026-11-01' } };
  const v1Path = join(tmpdir(), 'kcounter-backup-v1.json');
  writeFileSync(v1Path, JSON.stringify(v1));
  await page.goto(`${BASE}#/profilo`);
  await page.setInputFiles('input[aria-label="File di backup"]', v1Path);
  await page.click('.sheet button:has-text("Sostituisci")');
  await page.waitForSelector('#add-food');
  const fromV1 = await state();
  check('a version 1 backup restores (weight 70, one day, empty health lists)', fromV1.version === 2 && fromV1.profile.weight === 70 && fromV1.days['2026-11-30']?.length === 1 && fromV1.weights[0]?.kg === 70 && fromV1.pressure.length === 0, JSON.stringify({ v: fromV1.version, w: fromV1.weights }));

  // 6d. A version 1 blob left in storage by the old app opens Oggi
  const oldCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const oldPage = await oldCtx.newPage();
  await oldPage.addInitScript((st) => { if (!localStorage.getItem('diario-calorie:v1')) localStorage.setItem('diario-calorie:v1', JSON.stringify(st)); }, v1.state);
  await oldPage.goto(`${BASE}#/oggi`);
  await oldPage.waitForSelector('#add-food', { timeout: 8000 }).catch(() => {});
  check('a version 1 diary left by the old app opens on Oggi', !!(await oldPage.$('#add-food')));
  await oldCtx.close();

  // put the full data back for the rest of the run
  await page.goto(`${BASE}#/profilo`);
  await page.setInputFiles('input[aria-label="File di backup"]', dlPath);
  await page.click('.sheet button:has-text("Sostituisci")');
  await page.waitForSelector('#add-food');

  // 7. Voice on first use: the permission prompt takes 6 s, the app must keep listening
  const vpage = await context.newPage();
  await vpage.addInitScript(() => {
    navigator.permissions.query = async () => ({ state: 'prompt' });
    window.webkitSpeechRecognition = window.SpeechRecognition = class {
      start() {
        setTimeout(() => this.onaudiostart?.(), 6000);
        setTimeout(() => {
          this.onresult?.({ results: [Object.assign([{ transcript: 'una mela' }], { isFinal: true })] });
          this.onend?.();
        }, 6500);
      }
      stop() {}
      abort() {}
    };
  });
  await vpage.goto(`${BASE}#/oggi`);
  await vpage.waitForSelector('#add-food');
  await vpage.click('.voicebtn');
  await vpage.waitForSelector('text=Ho capito questo', { timeout: 12000 }).catch(() => {});
  const vtext = await vpage.textContent('body');
  check('voice waits for a slow microphone permission', vtext.includes('Ho capito questo') && vtext.includes('Mela'), vtext.includes('microfono non è disponibile') ? 'fell back to text' : '');
  await vpage.close();

  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  failures++;
  console.log(`FAIL  ${e.message.split('\n')[0]}`);
  await page.screenshot({ path: join(SHOTS, 'failure.png') }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}
await writeFile(join(SHOTS, 'README.md'), 'Schermate generate da `node tests/e2e/smoke.mjs` (390×844, @2x).\n');
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
