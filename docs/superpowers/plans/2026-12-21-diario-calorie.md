# Diario Calorie Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable, offline-first Italian web app (PWA) to compute calorie and protein needs, log food by search, barcode or voice, and follow a rule-generated weekly meal plan.

**Architecture:** Static site, no build step. Pure logic lives in ES modules under `src/lib/` and is unit-tested with Node's built-in test runner; UI modules under `src/ui/` render into `index.html` with plain DOM code and read/write one state object persisted in `localStorage`. Online calls go only to Open Food Facts; the service worker caches the app shell for offline use.

**Tech Stack:** HTML, CSS, JavaScript (ES2022 modules), Node 22 `node --test` for unit tests, Playwright (pre-installed) for one smoke test, `@zxing/library` UMD build vendored for barcode fallback.

**Spec:** `docs/superpowers/specs/2026-12-21-diario-calorie-design.md`. Visual reference: `design/mockup.html` (tokens, components and the 10 screens).

## Global Constraints

- Language: Italian only, all UI copy in Italian. Numbers formatted Italian style (`2.190`, `5,1 g`).
- No framework, no bundler, no runtime dependency except the vendored barcode library. Must run when served as static files from a GitHub Pages subpath (all URLs relative).
- Mifflin-St Jeor: man `10w + 6.25h − 5a + 5`, woman `… − 161`. Activity factors 1.2 / 1.375 / 1.55 / 1.725 / 1.9.
- Deficit per day = kg/week × 7700 ÷ 7. Rates 0.25 / 0.5 / 0.75 kg/week, or derived from a target date.
- Calorie floor: 1200 kcal (woman), 1500 kcal (man); target never below. Warn when a date implies > 1 kg/week.
- Protein target = 1.5 g × target weight (current weight when maintaining), rounded to the gram.
- Input ranges: age 18–100, height 120–230 cm, weight 35–300 kg (one decimal).
- Meal split for the plan: colazione 20%, pranzo 35%, spuntino 10%, cena 35%. Day calories 95%–100% of target, never above; protein ≥ target.
- Meal auto-pick by hour: < 11 colazione, 11–15 pranzo, 15–18 spuntini, ≥ 18 cena.
- Data never leaves the phone except search terms and barcodes sent to Open Food Facts. No analytics.
- Design tokens and components from `design/mockup.html` (colors `--accent #2343D8`, meal tints `#A9B8FF #5672F2 #2343D8 #14257F`, over `#F06A26`/text `#C2410C`, system font stack, tabular numerals); dark theme via `prefers-color-scheme`.
- Disclaimer copy (results and plan): "Stima calcolata con la formula Mifflin-St Jeor. Non sostituisce il parere di un medico o di un nutrizionista." / plan: "Questo piano è un esempio costruito con regole generali e non sostituisce un nutrizionista, soprattutto in caso di patologie, gravidanza o terapie."

## Review Focus

1. **Italian decimal input:** "80,5" or "84,3" typed in any number field must be read as 80.5 / 84.3, never NaN or 805. (Task 1 `parseNumber` test.)
2. **Day boundary:** an entry added at 00:30 Italian time belongs to that local day, not yesterday's UTC date. (Task 1 `dayKey` test.)
3. **Open Food Facts gaps:** products with only kJ, with energy missing, or with empty names must be converted (kJ ÷ 4.184) or skipped, never shown as 0 kcal. (Task 5 `mapProduct` tests.)
4. **Storage failure:** if `localStorage` throws (full, private mode), the app shows an error and keeps the in-memory state, never silently drops data. (Task 4 test.)
5. **Bad backup file:** restoring a file that is not a valid backup is refused with a message and the current data stays untouched. (Task 4 test.)

---

## File Structure

```
diario-calorie/
  index.html                 app shell, tab bar, <main id="view">, sheets container
  manifest.webmanifest       PWA manifest (name "Diario Calorie", start_url ".", display standalone)
  sw.js                      cache-first app shell, network-only for openfoodfacts
  icons/                     icon-192.png, icon-512.png, apple-touch-icon.png, icon.svg
  styles/app.css             tokens + components from the mockup, light and dark
  vendor/zxing.min.js        @zxing/library UMD, loaded lazily
  src/lib/format.js          parseNumber, fmtInt, fmtDec, dayKey, addDays, fmtDayLong, mealForHour
  src/lib/nutrition.js       valuesFor, sumValues, normalize
  src/lib/needs.js           computeNeeds
  src/data/foods.js          BASE_FOODS
  src/lib/store.js           createStore, exportBackup, parseBackup
  src/lib/search.js          searchFoods
  src/lib/off.js             searchOFF, fetchBarcode, mapProduct
  src/lib/voice-parse.js     parseUtterance
  src/lib/planner.js         buildWeek, proposeVariations, applyVariations, swapItem, dayTotals
  src/ui/app.js              boot, router, tab bar, toast, sheet open/close
  src/ui/components.js       ruler(), mealDot(), icons, numberField()
  src/ui/profile.js          onboarding form, results screen, profile tab (backup, delete)
  src/ui/today.js            Oggi screen, entry edit sheet
  src/ui/add.js              search sheet (local + web), grams sheet, manual entry
  src/ui/scan.js             barcode camera sheet
  src/ui/voice.js            listening sheet, text fallback, confirm sheet
  src/ui/foods.js            Alimenti screen, food editor
  src/ui/plan.js             likes picker, week view, swap sheet, variations screen
  src/ui/history.js          Storico screen
  tests/*.test.js            node --test unit tests
  tests/e2e/smoke.mjs        Playwright smoke script
  package.json               { "type": "module", "scripts": { "test": "node --test tests/" } }
```

### Shared data shapes (used by every task)

```js
// Food (base list, web, or user-made). Values per 100 g.
{ id: 'pasta-semola', name: 'Pasta di semola, cruda', group: 'cereali', roles: ['carbo'],
  kcal: 353, carbs: 79.1, protein: 10.9, fat: 1.4,
  portion: { label: 'porzione', grams: 80 } | null,
  min: 50, max: 140, step: 10,            // plan portion limits (grams); null when no plan role
  synonyms: ['pasta', 'spaghetti', 'penne'],
  source: 'base' | 'web' | 'user', barcode?: '8001234567890' }
// groups: colazione, cereali, carne, pesce, uova-latticini, legumi, verdura, frutta, frutta-secca, condimenti, dolci-bevande
// roles: carbo, carbo-colazione, proteine, latticino, verdura, frutta, condimento, frutta-secca

// Entry in the diary
{ id, foodId, name, grams, kcal, carbs, protein, fat, meal: 'colazione'|'pranzo'|'spuntini'|'cena', at: ISOString }

// Profile
{ sex: 'M'|'F', age, height, weight, activity: 1..5,
  goal: { type: 'maintain' } | { type: 'lose', kg, rate: 0.25|0.5|0.75 } | { type: 'lose', kg, by: 'YYYY-MM-DD' },
  createdAt: 'YYYY-MM-DD' }

// State (localStorage key 'diario-calorie:v1')
{ version: 1, profile: Profile|null, foods: Food[] /* web + user only */, favorites: string[],
  usage: { [foodId]: number }, overrides: { [baseFoodId]: Partial<Food> },
  days: { 'YYYY-MM-DD': Entry[] }, likes: string[], plan: Week|null, planHistory: Week[], lastBackup: ISOString|null }

// Plan
Week = { start: 'YYYY-MM-DD', number: 1, days: Day[7] }
Day  = { date, meals: { colazione: Item[], pranzo: Item[], spuntini: Item[], cena: Item[] }, eaten: { [meal]: boolean } }
Item = { foodId, role, grams }
Variation = { id, date, meal, role, fromFoodId, toFoodId, grams /* new grams */, accepted: true }
```

---

### Task 1: Project scaffold, formatting and nutrition helpers

**Files:**
- Create: `package.json`, `.gitignore`, `src/lib/format.js`, `src/lib/nutrition.js`
- Test: `tests/format.test.js`, `tests/nutrition.test.js`

**Interfaces:**
- Produces:
  - `parseNumber(text: string) -> number|NaN` (accepts `,` or `.` decimal, trims, strips spaces and thousands dots only when followed by 3 digits and no other separator: "2.190" → 2190, "84,3" → 84.3, "80.5" → 80.5)
  - `fmtInt(n) -> string` ("2.190"), `fmtDec(n, digits=1) -> string` ("5,1")
  - `dayKey(date: Date) -> 'YYYY-MM-DD'` in local time; `addDays(key, n) -> key`; `fmtDayLong(key) -> 'lunedì 21 dicembre'`; `fmtDayShort(key) -> 'Lun 21 dic'`
  - `mealForHour(hour: number) -> 'colazione'|'pranzo'|'spuntini'|'cena'`
  - `valuesFor(food, grams) -> {kcal, carbs, protein, fat}` (kcal rounded to integer, others to 1 decimal)
  - `sumValues(list) -> {kcal, carbs, protein, fat}`
  - `normalize(text) -> string` (lowercase, no accents, apostrophes and punctuation to spaces, collapsed spaces)

- [ ] **Step 1: `git init`, write `package.json` (`"type":"module"`, test script `node --test tests/`) and `.gitignore` (`node_modules`, `.DS_Store`).**
- [ ] **Step 2: Write failing tests**

```js
// tests/format.test.js
test('parseNumber reads Italian decimals', () => {
  assert.equal(parseNumber('84,3'), 84.3); assert.equal(parseNumber('80.5'), 80.5);
  assert.equal(parseNumber(' 170 '), 170); assert.equal(parseNumber('2.190'), 2190);
  assert.ok(Number.isNaN(parseNumber('abc'))); assert.ok(Number.isNaN(parseNumber('')));
});
test('fmtInt / fmtDec use Italian separators', () => {
  assert.equal(fmtInt(2190), '2.190'); assert.equal(fmtInt(913), '913'); assert.equal(fmtDec(5.1), '5,1');
});
test('dayKey uses local time near midnight', () => {
  process.env.TZ = 'Europe/Rome';
  assert.equal(dayKey(new Date('2026-12-20T23:30:00Z')), '2026-12-21'); // 00:30 in Rome
});
test('addDays crosses months and years', () => { assert.equal(addDays('2026-12-31', 1), '2027-01-01'); });
test('fmtDayLong', () => { assert.equal(fmtDayLong('2026-12-21'), 'lunedì 21 dicembre'); });
test('mealForHour boundaries', () => {
  assert.equal(mealForHour(10), 'colazione'); assert.equal(mealForHour(11), 'pranzo');
  assert.equal(mealForHour(15), 'spuntini'); assert.equal(mealForHour(18), 'cena');
});
// tests/nutrition.test.js
const yog = { kcal: 54, carbs: 3, protein: 10, fat: 0 };
test('valuesFor scales per 100 g', () => {
  assert.deepEqual(valuesFor(yog, 170), { kcal: 92, carbs: 5.1, protein: 17, fat: 0 });
});
test('sumValues', () => { assert.equal(sumValues([{kcal:92,carbs:5.1,protein:17,fat:0},{kcal:8,carbs:1,protein:1,fat:1}]).kcal, 100); });
test('normalize strips accents and case', () => { assert.equal(normalize("Caffè d'orzo"), 'caffe d orzo'); });
```
Note: set `TZ` before importing in the date test file (`process.env.TZ` at the top, dynamic `import()` after).

- [ ] **Step 3: Run `npm test`. Expected: FAIL (modules missing).**
- [ ] **Step 4: Implement both modules. `fmtDayLong` via `Intl.DateTimeFormat('it-IT', {weekday:'long', day:'numeric', month:'long'})` on a date built with local `new Date(y, m-1, d)`.**
- [ ] **Step 5: Run `npm test`. Expected: PASS.**
- [ ] **Step 6: Commit** `git add -A && git commit -m "Scaffold project with formatting and nutrition helpers"`

---

### Task 2: Calorie and protein needs

**Files:**
- Create: `src/lib/needs.js`
- Test: `tests/needs.test.js`

**Interfaces:**
- Consumes: `addDays` from `format.js`
- Produces: `computeNeeds(profile, todayKey) -> { bmr, tdee, target, protein, ratePerWeek, deficit, reachDate: key|null, floor, flooredAt: boolean, warnings: string[] }` — all kcal integers. `warnings` codes: `'floor'` (target raised to floor), `'too-fast'` (date implies > 1 kg/week), `'date-past'`.

- [ ] **Step 1: Write failing tests**

```js
const base = { sex: 'M', age: 38, height: 178, weight: 84, activity: 3 };
test('example from the design', () => {
  const r = computeNeeds({ ...base, goal: { type: 'lose', kg: 6, rate: 0.5 } }, '2026-12-21');
  assert.equal(r.bmr, 1768); assert.equal(r.tdee, 2740); assert.equal(r.target, 2190);
  assert.equal(r.protein, 117); assert.equal(r.reachDate, '2027-03-15'); assert.deepEqual(r.warnings, []);
});
test('maintain: target = tdee, protein on current weight', () => {
  const r = computeNeeds({ ...base, goal: { type: 'maintain' } }, '2026-12-21');
  assert.equal(r.target, 2740); assert.equal(r.protein, 126); assert.equal(r.reachDate, null);
});
test('woman formula', () => {
  const r = computeNeeds({ sex: 'F', age: 30, height: 165, weight: 60, activity: 1, goal: { type: 'maintain' } }, '2026-12-21');
  assert.equal(r.bmr, 1320); assert.equal(r.tdee, 1584);
});
test('floor raises target and moves the date', () => {
  const r = computeNeeds({ sex: 'F', age: 50, height: 155, weight: 58, activity: 1, goal: { type: 'lose', kg: 5, rate: 0.75 } }, '2026-12-21');
  assert.equal(r.target, 1200); assert.ok(r.flooredAt); assert.ok(r.warnings.includes('floor'));
  assert.ok(r.reachDate > addDays('2026-12-21', Math.ceil(5 / 0.75 * 7)));
});
test('target date sets the rate and warns above 1 kg/week', () => {
  const r = computeNeeds({ ...base, goal: { type: 'lose', kg: 10, by: '2027-01-18' } }, '2026-12-21'); // 4 weeks
  assert.ok(r.warnings.includes('too-fast'));
  const ok = computeNeeds({ ...base, goal: { type: 'lose', kg: 6, by: '2027-03-15' } }, '2026-12-21');
  assert.equal(ok.target, 2190);
});
```

- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement.** Round `bmr` and `tdee` with `Math.round`; `deficit = round(rate × 7700 / 7)`; `target = max(tdee − deficit, floor)`; when floored, real rate = `(tdee − target) × 7 / 7700` and `reachDate = addDays(today, ceil(kg / realRate × 7))` (null if real rate ≤ 0). Date mode: `rate = kg / (days / 7)`.
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `git commit -am "Add calorie and protein needs calculation"` (add new files first).

---

### Task 3: Base food list

**Files:**
- Create: `src/data/foods.js`
- Test: `tests/foods.test.js`

**Interfaces:**
- Produces: `export const BASE_FOODS: Food[]` (shape above, `source: 'base'`), `export const GROUPS: {id, label}[]` in display order with Italian labels.

Content: about 150 common Italian foods with mean values per 100 g from Italian food composition tables (CREA). Pasta, rice, farro, legumes "secchi" marked "cruda/secchi" in the name. Every food with a plan role has `min/max/step`. Typical portions (e.g. uovo 60 g "1 uovo", mela 150 g "1 mela", fetta di pane 30 g, vasetto yogurt 125 g, cucchiaio d'olio 10 g). Synonyms cover voice phrases used in Task 6 tests (`insalata` → lattuga, `pomodoro` → passata di pomodoro, `uova` → uovo, `crostini` intentionally absent).

- [ ] **Step 1: Write failing tests**

```js
test('about 150 foods with unique ids', () => { assert.ok(BASE_FOODS.length >= 140); assert.equal(new Set(BASE_FOODS.map(f=>f.id)).size, BASE_FOODS.length); });
test('every food is complete', () => { for (const f of BASE_FOODS) {
  assert.ok(f.name && GROUPS.some(g=>g.id===f.group), f.id);
  for (const k of ['kcal','carbs','protein','fat']) assert.ok(Number.isFinite(f[k]) && f[k] >= 0, f.id+k);
  if (f.roles.length) assert.ok(f.min > 0 && f.max >= f.min && f.step > 0, f.id); } });
test('energy roughly matches macros (except drinks with alcohol)', () => { for (const f of BASE_FOODS) {
  const est = f.carbs*4 + f.protein*4 + f.fat*9; if (f.kcal > 40) assert.ok(Math.abs(est - f.kcal) / f.kcal < 0.2, f.id); } });
test('every plan role has at least 3 foods', () => { for (const r of ['carbo','carbo-colazione','proteine','latticino','verdura','frutta','condimento','frutta-secca'])
  assert.ok(BASE_FOODS.filter(f=>f.roles.includes(r)).length >= 3, r); });
test('foods used in the design exist', () => { for (const id of ['pasta-semola','passata-pomodoro','lattuga','olio-evo','mela','yogurt-greco-0','uovo','petto-pollo','tonno-naturale','salmone','fiocchi-avena','banana','merluzzo','lenticchie-secche','mandorle'])
  assert.ok(BASE_FOODS.find(f=>f.id===id), id); });
```
- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Write `src/data/foods.js`.**
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `"Add base list of Italian foods"`.

---

### Task 4: State store, backup and restore

**Files:**
- Create: `src/lib/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Consumes: `BASE_FOODS`
- Produces:
  - `createStore(storage = globalThis.localStorage) -> { state, allFoods(): Food[], food(id): Food|undefined, save(): {ok: boolean, error?: string}, update(fn: (state)=>void): {ok, error?}, subscribe(fn): unsubscribe, replace(newState) }` — `allFoods()` merges `BASE_FOODS` with `overrides`, then appends `state.foods`. Deleting a base food = override `{ hidden: true }`.
  - `addEntry(state, entry)`, `removeEntry(state, dayKey, id)`, `updateEntry(state, dayKey, id, patch)` — mutate helpers, also bump `usage[foodId]`.
  - `exportBackup(state) -> string` (JSON with `{ app: 'diario-calorie', version: 1, exportedAt, state }`)
  - `parseBackup(text) -> { ok: true, state } | { ok: false, error: 'Il file non è un backup di Diario Calorie.' }`
  - `emptyState() -> State`

- [ ] **Step 1: Write failing tests** with an in-memory fake storage object (`getItem/setItem`).

```js
test('starts empty and persists updates', () => { const s = createStore(fake()); assert.equal(s.state.profile, null);
  s.update(st => { st.profile = { sex:'M' }; }); assert.equal(createStore(s._storage).state.profile.sex, 'M'); });
test('save failure keeps state in memory and reports it', () => {
  const s = createStore({ getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } });
  const r = s.update(st => { st.likes = ['mela']; }); assert.equal(r.ok, false); assert.deepEqual(s.state.likes, ['mela']); });
test('backup round trip', () => { const st = emptyState(); st.likes = ['uovo'];
  const r = parseBackup(exportBackup(st)); assert.ok(r.ok); assert.deepEqual(r.state.likes, ['uovo']); });
test('invalid backup is refused', () => { for (const t of ['', 'ciao', '{"app":"altro"}', '{"app":"diario-calorie","version":1}'])
  assert.equal(parseBackup(t).ok, false); });
test('addEntry bumps usage', () => { const st = emptyState(); addEntry(st, { id:'e1', foodId:'mela', grams:150, kcal:80, carbs:0, protein:0, fat:0, meal:'spuntini', at:'2026-12-21T10:00:00' });
  assert.equal(st.days['2026-12-21'].length, 1); assert.equal(st.usage.mela, 1); });
test('allFoods hides overridden base foods and appends user foods', () => { /* override {hidden:true} on 'mela', add a user food, check */ });
```
Entry day = `dayKey(new Date(entry.at))`.
- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement.** Corrupt JSON in storage on load → start from `emptyState()` but keep the raw text under key `diario-calorie:corrupt` so nothing is destroyed.
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `"Add persistent store with backup and restore"`.

---

### Task 5: Local search and Open Food Facts

**Files:**
- Create: `src/lib/search.js`, `src/lib/off.js`
- Test: `tests/search.test.js`, `tests/off.test.js`, `tests/fixtures/off-search.json`, `tests/fixtures/off-product.json`

**Interfaces:**
- Consumes: `normalize`
- Produces:
  - `searchFoods(query, foods, { favorites, usage }) -> Food[]` — empty query: favorites then most used (max 20). Otherwise every query word must prefix-match a word of name or synonyms (normalized); rank: favorite, starts-with name, usage count, shorter name.
  - `mapProduct(p) -> Food|null` — name `product_name_it || product_name`, append ` · ${brands first}` when present; kcal from `energy-kcal_100g`, else `energy_100g / 4.184` (kJ), else null; null when no name or no energy; macros default 0; `portion` from `serving_quantity` (grams) when numeric; `id: 'off-' + code`; `source: 'web'`; `barcode: code`; `group: 'altro'`, `roles: []`.
  - `searchOFF(query, { fetch = globalThis.fetch, signal }) -> Promise<Food[]>` — GET `https://world.openfoodfacts.org/cgi/search.pl?search_terms=<q>&search_simple=1&action=process&json=1&page_size=20&lc=it&cc=it&fields=code,product_name,product_name_it,brands,nutriments,serving_quantity`; maps and drops nulls; throws `Error('offline')` on network failure.
  - `fetchBarcode(code, { fetch }) -> Promise<Food|null>` — GET `https://world.openfoodfacts.org/api/v2/product/<code>.json?fields=…same`; `status !== 1` → null.

Add `GROUPS` entry `{ id: 'altro', label: 'Altro' }` in Task 3's file if not present.

- [ ] **Step 1: Write failing tests**

```js
test('search matches word prefixes and synonyms, accent-insensitive', () => {
  assert.equal(searchFoods('yogurt gr', BASE_FOODS, {favorites:[],usage:{}})[0].id.startsWith('yogurt-greco'), true);
  assert.equal(searchFoods('caffe', BASE_FOODS, {favorites:[],usage:{}})[0].name.toLowerCase().includes('caff'), true); });
test('favorites first', () => { const r = searchFoods('yogurt', BASE_FOODS, { favorites:['yogurt-greco-0'], usage:{} }); assert.equal(r[0].id, 'yogurt-greco-0'); });
test('mapProduct converts kJ and skips products without energy or name', () => {
  assert.equal(mapProduct({ code:'1', product_name:'X', nutriments:{ energy_100g: 418.4 } }).kcal, 100);
  assert.equal(mapProduct({ code:'2', product_name:'Y', nutriments:{} }), null);
  assert.equal(mapProduct({ code:'3', product_name:'', nutriments:{ 'energy-kcal_100g': 50 } }), null); });
test('searchOFF uses the fixture through an injected fetch', async () => { /* fake fetch returns fixture; expect mapped Food[] with source 'web' */ });
test('searchOFF reports offline', async () => { await assert.rejects(searchOFF('x', { fetch: () => Promise.reject(new TypeError('fail')) }), /offline/); });
test('fetchBarcode returns null for unknown products', async () => { /* fake fetch → {status:0} */ });
```
- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement both modules; write the two small fixtures by hand (3 products, one with kJ only, one with no energy).**
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `"Add local food search and Open Food Facts client"`.

---

### Task 6: Voice sentence parser

**Files:**
- Create: `src/lib/voice-parse.js`
- Test: `tests/voice-parse.test.js`

**Interfaces:**
- Consumes: `normalize`, `mealForHour`, `searchFoods`
- Produces: `parseUtterance(text: string, foods: Food[], hour: number) -> { meal, items: Array<{ food, grams, how: 'detto'|'porzione', phrase }>, unknown: string[] }`

Rules (from the spec): split on `,`, ` e `, ` poi `, ` più `, ` con ` (keep "con" pieces as separate items). Meal words: "colazione", "pranzo", "cena", "spuntino", "merenda" (→ spuntini); otherwise `mealForHour(hour)`. Strip filler: "ho mangiato", "ho preso", "ho bevuto", "a pranzo", "di", "del", "della", "dello", "dei", "degli", "delle", "un", "uno", "una", "un'" (as article). Number words 1–100 and "mezzo/mezza"; "un etto" = 100 g, "un etto e mezzo" = 150 g, "mezzo chilo" = 500 g. Units: grammi/g/gr, etto/etti, chilo/chili/kg, ml/millilitri, litro/litri (×1000), cucchiaio/cucchiai (10 g if food group condimenti else 15 g), cucchiaino/i (5 g), bicchiere (200 g), tazza/tazzina (250 g / 30 g), fetta/fette, vasetto/i, pezzo/i, or a bare count ("due uova") → count × `food.portion.grams`. No quantity → `food.portion.grams`, else 100 g, `how: 'porzione'`. Food match: `searchFoods` on the remaining words, trying singular/plural variants (`-e→-a`, `-i→-o`, `-i→-e`); multi-food synonyms are allowed via a synonym on one food that maps to several: "pasta al pomodoro" → pasta (grams said) + passata (portion).

- [ ] **Step 1: Write failing tests** (foods = `BASE_FOODS`)

```js
test('design sentence', () => {
  const r = parseUtterance("A pranzo ho mangiato ottanta grammi di pasta al pomodoro, un'insalata con un cucchiaio d'olio, una mela e due crostini", BASE_FOODS, 13);
  assert.equal(r.meal, 'pranzo');
  assert.deepEqual(r.items.map(i => [i.food.id, i.grams, i.how]), [
    ['pasta-semola', 80, 'detto'], ['passata-pomodoro', 100, 'porzione'], ['lattuga', 80, 'porzione'],
    ['olio-evo', 10, 'detto'], ['mela', 150, 'detto']]);
  assert.deepEqual(r.unknown, ['due crostini']); });
test('counts and plurals', () => { const r = parseUtterance('due uova e tre mele', BASE_FOODS, 9);
  assert.equal(r.meal, 'colazione'); assert.deepEqual(r.items.map(i=>[i.food.id,i.grams]), [['uovo',120],['mela',450]]); });
test('etti and digits', () => { assert.equal(parseUtterance('un etto e mezzo di petto di pollo', BASE_FOODS, 20).items[0].grams, 150);
  assert.equal(parseUtterance('200 g di yogurt greco', BASE_FOODS, 20).items[0].grams, 200); });
test('merenda maps to spuntini', () => { assert.equal(parseUtterance('a merenda una banana', BASE_FOODS, 9).meal, 'spuntini'); });
test('empty text', () => { assert.deepEqual(parseUtterance('  ', BASE_FOODS, 9).items, []); });
```
- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `"Add rule-based voice sentence parser"`.

---

### Task 7: Weekly meal planner

**Files:**
- Create: `src/lib/planner.js`
- Test: `tests/planner.test.js`

**Interfaces:**
- Consumes: `valuesFor`, `sumValues`, `addDays`
- Produces:
  - `MEAL_SHARE = { colazione: .20, pranzo: .35, spuntini: .10, cena: .35 }`
  - `checkLikes(likedFoods) -> { ok: boolean, missing: Array<'proteine'|'carbo'|'verdura'|'frutta'> }` — needs ≥3 foods with role proteine or latticino-with-protein≥8g/100g, ≥2 carbo (carbo or carbo-colazione), ≥3 verdura, ≥2 frutta.
  - `buildWeek({ target, protein }, likedFoods, startKey, rng = Math.random, previous = null) -> { week: Week, problems: string[] }`
  - `dayTotals(day, foodsById) -> { kcal, carbs, protein, fat }`
  - `swapItem(week, date, meal, index, newFoodId, targets, foodsById) -> Week` (new week; portions of that meal re-solved)
  - `proposeVariations(week, likedFoods, targets, rng) -> { next: Week, variations: Variation[] }` — `next` starts the day after `week`'s last day, `number + 1`; about one third of items with roles proteine/carbo/carbo-colazione/frutta/frutta-secca/latticino change to a liked food of the same role used least in `week`.
  - `applyVariations(next, variations, targets, foodsById) -> Week` — rejected variations revert to the previous food.

Templates per meal (role list, in order): colazione `[latticino, carbo-colazione, frutta]`; pranzo `[carbo, proteine, verdura, condimento, (latticino as cheese topping only if liked parmigiano)]`; spuntini `[frutta, latticino|frutta-secca]`; cena `[proteine, verdura, carbo, condimento]`. Fixed starting grams: verdura 200, frutta 150, condimento 10, parmigiano 10; frutta-secca 20. Solve carbo grams `c` and protein-source grams `p` from the 2×2 system `kcal_c·c + kcal_p·p = mealKcal − fixedKcal`, `prot_c·c + prot_p·p = mealProtein − fixedProtein` (meal protein = day protein × MEAL_SHARE), clamp to `[min,max]`, round to `step`; if the system has no positive solution, keep `p` at max protein-feasible and fill kcal with `c`. Then day-level correction loop: while day kcal > target, reduce the largest carbo by one step; while day kcal < 0.95 × target, increase the carbo of pranzo/cena by one step (never above max, never pushing kcal above target); while protein < target and any proteine item < max, raise it by one step and lower a carbo by one step if that pushes kcal above target. Variety: avoid the same proteine food at pranzo and cena of one day; no proteine food more than 2 times as main in the week; at least 2 legumes and 2 fish meals when liked.

- [ ] **Step 1: Write failing tests** (seeded rng: tiny mulberry32 in the test file)

```js
const targets = { target: 2190, protein: 117 };
const liked = BASE_FOODS.filter(f => DESIGN_LIKES.includes(f.id)); // the 24 foods of the mockup
test('checkLikes', () => { assert.deepEqual(checkLikes(liked), { ok: true, missing: [] });
  assert.deepEqual(checkLikes(liked.filter(f => !f.roles.includes('verdura'))).missing, ['verdura']); });
test('every day within 95–100% of target and protein reached', () => {
  for (const seed of [1,2,3,4,5]) { const { week } = buildWeek(targets, liked, '2026-12-22', rng(seed));
    for (const d of week.days) { const t = dayTotals(d, byId);
      assert.ok(t.kcal <= 2190 && t.kcal >= 0.95*2190, `${seed} ${d.date} ${t.kcal}`); assert.ok(t.protein >= 117, `${seed} ${d.date} ${t.protein}`); } } });
test('only liked foods are used', () => { /* every item.foodId in liked ids, except none */ });
test('variety rules', () => { /* no same proteine at pranzo and cena; each proteine food ≤ 2 times as main; legumes ≥ 2, fish ≥ 2 */ });
test('portions respect limits and steps', () => { /* min ≤ grams ≤ max and grams % step === 0 */ });
test('variations keep limits and start next week', () => { const { week } = buildWeek(targets, liked, '2026-12-22', rng(7));
  const { next, variations } = proposeVariations(week, liked, targets, rng(8));
  assert.equal(next.days[0].date, '2026-12-29'); assert.equal(next.number, 2); assert.ok(variations.length >= 4);
  /* same kcal/protein assertions as above on next */ });
test('rejecting a variation restores the old food', () => { /* set accepted=false on one, applyVariations, check foodId === fromFoodId */ });
test('low-calorie target still respects the floor case', () => { /* targets {target:1200, protein:90} with liked; days within range */ });
```
- [ ] **Step 2: Run `npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement.** If constraints cannot be met for a day after the loop, still return the closest day and push `'Con i cibi scelti non riesco a raggiungere le proteine: aggiungi carne, pesce, uova o legumi.'` to `problems` (test with a likes set of only fruit, veg and pasta).
- [ ] **Step 4: Run `npm test`. Expected: PASS.**
- [ ] **Step 5: Commit** `"Add rule-based weekly meal planner"`.

---

### Task 8: App shell, styles, onboarding and needs results

**Files:**
- Create: `index.html`, `styles/app.css`, `src/ui/app.js`, `src/ui/components.js`, `src/ui/profile.js`

**Interfaces:**
- Consumes: `createStore`, `computeNeeds`, format helpers
- Produces:
  - `app.js`: `export const store`; `navigate(tab: 'oggi'|'piano'|'alimenti'|'storico'|'profilo', params?)`; `openSheet(renderFn) -> close()`; `toast(text)`; hash routing `#/oggi`, `#/oggi/2026-12-20`, etc. Shows the onboarding when `state.profile` is null.
  - `components.js`: `ruler(segments: Array<{kcal, meal}>, target, { thin, targetMark }) -> HTMLElement` (overflow segment colored `--over-fill`), `icon(name) -> SVGElement` (icons from the mockup sprite), `numberField({ label, value, unit, min, max, decimals }) -> { el, value(): number }` using `inputmode="decimal"` and `parseNumber`.
  - `profile.js`: `renderOnboarding(root)`, `renderResults(root)`, `renderProfile(root)`.

UI per spec sections "Primo avvio" and "Profilo" and mockup screen 1: form fields with validation messages in Italian (e.g. "Inserisci un'età tra 18 e 100 anni"), activity as 5 radio cards with the spec's descriptions, goal as maintain/lose with kg and either rate (segmented 0,25/0,5/0,75) or date. Results screen exactly as mockup screen 1 (with protein row), warnings shown inline: floor → "Per sicurezza non scendiamo sotto 1.500 kcal: arriverai al tuo peso intorno al …"; too-fast → "Perdere più di 1 kg a settimana è troppo veloce: prova una data più lontana." Disclaimer copy from Global Constraints. Install hint on first run when not standalone (iPhone: "Condividi → Aggiungi alla schermata Home"; Android: "Menu ⋮ → Installa app").

- [ ] **Step 1: Build `index.html` (tab bar with 5 tabs, `<main id="view">`, `<div id="sheets">`), `app.css` ported from the mockup tokens and components plus dark theme, and `app.js` router.**
- [ ] **Step 2: Build onboarding, results and profile (data part; backup/delete come in Task 13).**
- [ ] **Step 3: Verify in the browser:** serve with `npx --yes http-server -p 8080 -c-1 .` (or `python3 -m http.server 8080`), open with Playwright at 390×844, fill the design example (M, 38, 178, 84, moderatamente attivo, perdere 6 kg a 0,5) and check the results show 1.768 / 2.740 / 117 / 2.190 and "15 marzo 2027"; screenshot and compare with mockup screen 1.
- [ ] **Step 4: Commit** `"Add app shell, onboarding and needs results"`.

---

### Task 9: Oggi, search sheet, grams sheet and manual entry

**Files:**
- Create: `src/ui/today.js`, `src/ui/add.js`

**Interfaces:**
- Consumes: store helpers, `searchFoods`, `searchOFF`, `valuesFor`, `ruler`, `computeNeeds`, `mealForHour`
- Produces: `renderToday(root, dayKey)`; `openAddSheet({ day, meal, query? })`; `openGramsSheet({ food, day, meal, entry? })` (entry → edit mode with Elimina); `openManualSheet({ day, meal, name? })`.

Per spec "Schermata Oggi", "Aggiungere un alimento", "Ricerca su internet" and mockup screens 2–4: day arrows (next disabled on today), totals and ruler (overflow orange + "X kcal in più"), macros with protein "42 / 117 g", meal groups with kcal, tap entry → grams sheet in edit mode. Add sheet: search field (debounced 300 ms) with local results; when online and query ≥ 3 chars, "Dal web" section via `searchOFF` with an `AbortController` per keystroke, a skeleton while loading, and the line "Ricerca sul web non disponibile: controlla la connessione." on error. Choosing a web food saves it into `state.foods` (dedupe by id). Grams sheet: stepper (± food.step or 10 g), portion chips (portion, 100 g, 200 g), nutrition table per grams and per 100 g, meal segmented control, "Dopo questo" thin ruler, button "Aggiungi · N kcal". Manual entry: name, kcal, optional macros, checkbox "Salva tra i miei alimenti" (then values per 100 g + grams).

- [ ] **Step 1: Implement `today.js` and `add.js`.**
- [ ] **Step 2: Verify in the browser (Playwright, 390×844):** add "yogurt greco 0%" 170 g to Spuntini → total increases by 92 and Proteine shows 17 more; type "80,5" grams → saved as 80.5; edit then delete the entry; with network blocked (`page.route('**/openfoodfacts.org/**', r => r.abort())`) the web section shows the offline line and local results still work.
- [ ] **Step 3: Commit** `"Add today screen and food logging"`.

---

### Task 10: Alimenti screen

**Files:**
- Create: `src/ui/foods.js`

**Interfaces:**
- Consumes: `allFoods`, `searchFoods`, store
- Produces: `renderFoods(root)`; `openFoodEditor(food|null)`.

Per spec "I miei alimenti": search field, filter chips (Tutti, Preferiti, Miei, Dal web), list grouped by `GROUPS` with kcal/100 g and star toggle; editor with name, group, kcal/carbs/protein/fat per 100 g (decimal comma), portion label+grams, synonyms (comma separated); editing a base food writes `overrides[id]`; delete = hidden override for base, removal for others; note "I valori sono medi: puoi correggerli con l'etichetta del prodotto che compri." Past entries keep their own copied values (already guaranteed by Entry shape).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify in the browser:** star a food → it appears first in the add sheet with empty query; edit kcal of "Mela" → new entries use the new value, old entries unchanged.
- [ ] **Step 3: Commit** `"Add foods screen and editor"`.

---

### Task 11: Voice entry

**Files:**
- Create: `src/ui/voice.js`

**Interfaces:**
- Consumes: `parseUtterance`, `allFoods`, `openAddSheet`, `openGramsSheet`, `addEntry`
- Produces: `openVoice({ day })`.

Per spec "Inserimento a voce" and mockup screens 6–7. Use `window.SpeechRecognition || window.webkitSpeechRecognition` with `lang = 'it-IT'`, `interimResults = true`, `continuous = false`; show interim text live; "Fine" stops; auto-stop on `onend`. If unavailable, or on `not-allowed`/`service-not-allowed`/`audio-capture` errors, show the same sheet with a focused `<textarea>` and the line "Il microfono non è disponibile qui: tocca il microfono della tastiera e parla." One-time note under the button: "Il riconoscimento vocale del telefono può inviare l'audio a Google o Apple." Confirm sheet: meal segmented control preselected from the parse, rows tappable (opens grams sheet in a "voice item" mode that returns the edited grams or a different food), swipe-free delete button per row, unknown phrases with "Cerca" → `openAddSheet({ query: phrase })`, button "Aggiungi N alimenti · K kcal" adds all with one `store.update`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify in the browser:** in Playwright (no speech API) the text fallback appears; type the design sentence → confirm sheet lists the 5 items and "«due crostini»" as unknown, total 500 kcal; "Aggiungi" adds 5 entries to Pranzo.
- [ ] **Step 3: Commit** `"Add voice entry with text fallback"`.

---

### Task 12: Barcode scanning

**Files:**
- Create: `src/ui/scan.js`, `vendor/zxing.min.js` (copied from `npm pack @zxing/library` → `umd/index.min.js`, with its license header kept)

**Interfaces:**
- Consumes: `fetchBarcode`, `openGramsSheet`, `openManualSheet`
- Produces: `openScan({ day, meal })`.

Use `BarcodeDetector` (formats ean_13, ean_8, upc_a, upc_e) when available, otherwise load `vendor/zxing.min.js` once via a `<script>` tag and use `ZXing.BrowserMultiFormatReader` on the `<video>` from `getUserMedia({ video: { facingMode: 'environment' } })`. Stop camera tracks on close. Found code → known food with same `barcode` in state? use it; else `fetchBarcode` → save in `state.foods` and open grams sheet; not found → "Prodotto non trovato" with "Inseriscilo a mano". Camera denied → "Consenti l'uso della fotocamera nelle impostazioni del telefono per leggere il codice a barre."

- [ ] **Step 1: Vendor the library and implement.**
- [ ] **Step 2: Verify in the browser:** Playwright with `--use-fake-device-for-media-stream` cannot show a real barcode, so verify (a) camera-denied message with permissions blocked and (b) the code path after detection by calling the exported `handleCode('8000000000000')` with a mocked `fetchBarcode` via `page.route` returning a fixture product → grams sheet opens with its name.
- [ ] **Step 3: Commit** `"Add barcode scanning"`.

---

### Task 13: Piano, Storico and backup

**Files:**
- Create: `src/ui/plan.js`, `src/ui/history.js`
- Modify: `src/ui/profile.js` (backup section)

**Interfaces:**
- Consumes: planner functions, `computeNeeds`, `exportBackup`, `parseBackup`, `ruler`, `addEntry`
- Produces: `renderPlan(root)`, `renderHistory(root)`.

Plan per spec "Piano" and mockup screens 8–10: empty state "Crea il tuo piano settimanale" → likes picker (all base and user foods with a plan role, grouped, chips, live `checkLikes` message naming missing groups, button "Crea il piano · N cibi"); week view (7 day pills, day summary with kcal and protein check, ruler, 4 meals with items and grams, "Mangiato" → adds each item as entry on that date and marks `eaten`, then shows "Nel diario"); tap item → swap sheet listing liked foods of the same role with new grams via `swapItem`; "Nuova settimana" (also offered automatically when today is after the last plan day) → variations screen with checkboxes, week average, "Altre proposte" (new rng) and "Applica N cambi"; plan disclaimer copy; "Modifica cibi" link back to the picker (rebuilds the week). Problems from `buildWeek` are shown above the week. When the profile changes, the plan is rebuilt for the remaining days with the new targets.

History per spec and mockup screen 5: average of the last 7 complete days (only days with entries count; hidden when fewer than 2), difference vs target in green/orange, 30 rows with a thin ruler whose track is `max(1.2 × target, dayKcal)` kcal long, target mark at `target / track` (83,3% in the usual case, as in the mockup), part above target in orange, tap → `#/oggi/<date>`.

Backup in profile: "Scarica backup" (download `diario-calorie-YYYY-MM-DD.json`, set `lastBackup`), "Ripristina backup" (file input → `parseBackup` → confirm "Sostituire i dati attuali con quelli del backup?" → `replace`), reminder banner on Oggi when `lastBackup` is null after 7 days of use or older than 30 days, "Cancella tutti i dati" with confirm.

- [ ] **Step 1: Implement plan, history and backup.**
- [ ] **Step 2: Verify in the browser:** pick the 24 design foods → week shows 7 days each within the limits shown; "Mangiato" on Colazione adds 3 entries to that day; "Nuova settimana" shows ≥ 4 variations, untick one, apply → week 2 has the old food there; download a backup, wipe data, restore it → same days; restore a `.txt` → error message and data unchanged.
- [ ] **Step 3: Commit** `"Add weekly plan, history and backup"`.

---

### Task 14: PWA, offline and smoke test

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `icons/*`, `tests/e2e/smoke.mjs`, `README.md`
- Modify: `index.html` (manifest link, theme-color, apple-touch-icon, SW registration)

**Interfaces:**
- Consumes: everything.

Manifest: name/short_name "Diario Calorie", `start_url: "./"`, `scope: "./"`, `display: "standalone"`, `background_color: "#F1F2F4"`, `theme_color: "#2343D8"`, icons 192/512 (maskable). Icons: authored SVG (blue rounded square with a white ruler bar) rendered to PNG with Playwright. SW: versioned cache name `dc-v1`; precache all app files listed in an array; cache-first for same-origin, network-only for openfoodfacts; delete old caches on activate. Call `navigator.storage.persist?.()` on first save. README in Italian: what it is, how to install on iPhone/Android, how to publish on GitHub Pages, privacy note.

Smoke test (`node tests/e2e/smoke.mjs`): serve the folder, open at 390×844, complete onboarding with the design example, add a food via search, add via voice text fallback, create a plan from the design likes, mark a meal eaten, reload the page offline (`context.setOffline(true)` after SW is active) and check Oggi still renders with the entries; take screenshots of the 10 screens into `design/screenshots/` for the user.

- [ ] **Step 1: Implement manifest, icons, SW and README.**
- [ ] **Step 2: Write and run the smoke test. Expected: all checks pass, screenshots written.**
- [ ] **Step 3: Run `npm test`. Expected: PASS.**
- [ ] **Step 4: Commit** `"Make the app installable and offline, add smoke test"`.

---

### Task 15: Publish on GitHub Pages

- [ ] **Step 1: Offer the user a new repository (`offer_new_repository`, name `diario-calorie`), wait for it.**
- [ ] **Step 2: Add the remote, push `main`.**
- [ ] **Step 3: Enable Pages from `main` / root (`gh api -X POST repos/<owner>/diario-calorie/pages -f source[branch]=main -f source[path]=/`), wait for the build, open the URL with Playwright and run the smoke flow against it.**
- [ ] **Step 4: Give the user the link and the install instructions.**
