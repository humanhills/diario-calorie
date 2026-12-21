# Diario Calorie v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the published Diario Calorie PWA into version 2. Version 2 adds:
- salt tracking and four macro rings with limits;
- a Health tab for blood pressure and lab reports, with on-device OCR;
- progress tracking (weight and photos) in the Profile;
- gain/lose/maintain goals in a clearer onboarding;
- vegetarian and vegan foods;
- "eaten" and "variants" buttons on plan meals;
- the new light green style with motion, and a new egg app icon.

**Architecture:** Same static PWA as v1, with no build step and ES modules. The pure logic in `src/lib/` grows new modules (`health.js`, `limits` in `needs.js`, `photos.js`, `ocr.js`), and planner and store gain features. The UI in `src/ui/` gets a new style sheet, a new shell (nav with a centre add button, route transitions) and new screens (`health.js`, `progress.js`, `add-choice` in `add.js`). Structured data stays in localStorage; photos go to IndexedDB. Tesseract.js and the Italian language data are vendored and loaded on first use.

**Tech Stack:**
- vanilla HTML/CSS/JS (ES modules), Node 22 `node --test`, Playwright smoke;
- Tesseract.js 7 (vendored), the Plus Jakarta Sans font (vendored woff2), IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-22-diario-calorie-v2-design.md`. Version 1 is `docs/superpowers/specs/2026-12-21-diario-calorie-design.md` and still holds for anything v2 does not change. The mockup is `design/mockup-v2.html`.

## Global Constraints

- **No build step.** Relative URLs only: the app is served from `https://humanhills.github.io/diario-calorie/`.
- **All UI copy is in Italian.** Numbers use the comma for decimals and the dot for thousands (`fmtInt` / `fmtDec` from `src/lib/format.js`).
- **Data stays on the phone.** No request goes anywhere except Open Food Facts (search and barcode) and the app's own origin. Tesseract files are served from the app's own origin.
- **Light theme only:** `color-scheme: light`. Remove every `prefers-color-scheme: dark` block. The theme colour is `#2E9E4F`.
- **Colours:**
  - base: `--bg #F2F4F3`, `--card #FFFFFF`, `--line #E8ECEA`, `--ink #17201A`, `--ink-2 #69736C`;
  - green: `--green #2E9E4F`, `--green-d #1E7A3A`, `--green-50 #E7F5EC`;
  - accents: `--orange #F28C28`, `--red #E5484D`;
  - rings: `--carb #F2B01E`, `--prot #2E9E4F`, `--fat #8B5CD6`, `--salt #2F9BD6`.
- **Font:** Plus Jakarta Sans 400/500/600/700/800, vendored as woff2 in `fonts/`.
- **Daily limits:**
  - carbs max = round(0.55 × target ÷ 4) g;
  - fat max = round(0.35 × target ÷ 9) g;
  - salt max = 5 g;
  - protein goal = round(1.5 × target weight) g.
- **Goals:**
  - `lose`: rates 0.25 / 0.5 / 0.75 kg a week, or a date; the v1 rules apply.
  - `gain`: rates 0.25 / 0.5 kg a week, or a date. A date that needs more than 0.5 kg a week gives the warning `too-fast` and uses 0.5. The surplus is rate × 7700 ÷ 7.
  - `maintain`: no extra fields.
- **Salt:** values are per 100 g, rounded to 2 decimals. A missing value counts as 0 and is shown as "non indicato". From Open Food Facts, use `salt_100g`, else `sodium_100g` × 2.5.
- **Blood pressure categories (ESC/ESH; the higher of the two values wins):**

  | Category | Systolic | Diastolic |
  |---|---|---|
  | Ottimale | < 120 | < 80 |
  | Normale | 120–129 | 80–84 |
  | Normale-alta | 130–139 | 85–89 |
  | Alta (grado 1) | 140–159 | 90–99 |
  | Alta (grado 2) | 160–179 | 100–109 |
  | Molto alta (grado 3) | ≥ 180 | ≥ 110 |

- **Validation:**
  - blood pressure: systolic 70–250, diastolic 40–150, systolic > diastolic, pulse 30–220 (optional);
  - dates and times: never in the future.
- **Motion:**
  - route change: slide 16 px plus fade, 220 ms, `cubic-bezier(.2,.8,.2,1)`;
  - sheets: spring of 320 ms, `cubic-bezier(.34,1.4,.64,1)`;
  - tap: scale .96;
  - calorie gauge: full sequence of about 1.6 s on the first view of the day, at most 0.6 s on later views;
  - under `prefers-reduced-motion: reduce`, only short fades remain.
- **Photos:** stored in IndexedDB `diario-calorie`, store `photos`. Lab pages are resized to at most 2000 px on the long side, progress photos to 1280 px; both are JPEG at quality 0.85.
- **Storage key** stays `diario-calorie:v1`, while `state.version` becomes 2. v1 data must load without loss.
- **App icon:** the egg on a green background (`#2E9E4F`), drawn as the `logo` symbol of `design/mockup-v2.html`.

## Review Focus

1. **v1 data on a real phone:** foods and entries without `salt`, a profile with `goal.type` `lose` or `maintain`, and no `pressure`, `labs`, `weights` or `progressPhotos` keys. The app must open on Oggi with salt shown as 0 and every new section empty. It must never land on onboarding or crash.
2. **IndexedDB unavailable or failing** (private browsing, quota). Saving a progress photo or lab pages shows an Italian error toast. Pressure, weights and lab text still save.
3. **OCR not available:** offline on first use, a download failure, or a worker error. The lab flow still lets the user save the photos and type the text by hand, and never loses the pages already taken.
4. **Restoring backups:** a v1 backup restores. A v2 backup with photos restores them into IndexedDB. A file that is not a backup is refused without touching the data.
5. **Planner limits that cannot be met** (few liked foods, salty favourites, very low or high targets). The planner stops within its loop bounds, reports a problem message, and still returns a full week. `mealVariants` returns fewer than 3 variants rather than looping.

---

### Task 1: Salt in nutrition math and Open Food Facts

**Files:**
- Modify: `src/lib/nutrition.js`, `src/lib/off.js`
- Test: `tests/nutrition.test.js`, `tests/search.test.js`

**Interfaces:**
- Produces:
  - `valuesFor(food, grams) -> {kcal, carbs, protein, fat, salt}`, with salt rounded to 2 decimals and missing salt counting as 0;
  - `sumValues(list) -> {kcal, carbs, protein, fat, salt}`;
  - `mapProduct(p)` adds `salt` (number, or `null` when OFF has neither `salt_100g` nor `sodium_100g`).

- [ ] **Step 1: Write the failing tests**

```js
test('valuesFor includes salt, rounded to 2 decimals', () => {
  assert.deepEqual(valuesFor({ kcal: 250, carbs: 50, protein: 8, fat: 1, salt: 1.27 }, 150), { kcal: 375, carbs: 75, protein: 12, fat: 1.5, salt: 1.91 });
});
test('valuesFor treats missing salt as 0', () => {
  assert.equal(valuesFor({ kcal: 100, carbs: 0, protein: 0, fat: 0 }, 100).salt, 0);
});
test('sumValues adds salt', () => {
  assert.equal(sumValues([{ kcal: 1, salt: 0.333 }, { kcal: 1, salt: 0.334 }]).salt, 0.67);
});
// search.test.js
test('mapProduct reads salt_100g, else sodium x 2.5, else null', () => {
  const base = { code: '1', product_name: 'X', nutriments: { 'energy-kcal_100g': 100 } };
  assert.equal(mapProduct({ ...base, nutriments: { ...base.nutriments, salt_100g: 1.2 } }).salt, 1.2);
  assert.equal(mapProduct({ ...base, nutriments: { ...base.nutriments, sodium_100g: 0.4 } }).salt, 1);
  assert.equal(mapProduct(base).salt, null);
});
```

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL in the 4 new tests (salt is undefined).
- [ ] **Step 3: Implement.** Add `salt: r2(...)` to `valuesFor`/`sumValues`, with `const r2 = (n) => Math.round(n * 100) / 100`. Add `salt` to `mapProduct`.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass. Existing `deepEqual` assertions on `valuesFor`/`sumValues` need `salt: 0` added; that is an expected test update, not a ruling.
- [ ] **Step 5: Commit.** `git commit -m "Count salt in nutrition values and read it from Open Food Facts"`

### Task 2: Base foods get salt, diet and vegetarian/vegan additions

**Files:**
- Modify: `src/data/foods.js`
- Test: `tests/foods.test.js`

**Interfaces:**
- Produces: every `BASE_FOODS` item has:
  - `salt: number` (g per 100 g, ≥ 0);
  - `diet: 'vegano' | 'vegetariano' | null`.
- Also produces `export const DIETS = [{ id: 'vegano', label: 'Vegani' }, { id: 'vegetariano', label: 'Vegetariani' }]`.
- **Filter rule:** the "Vegetariani" filter shows `diet === 'vegano' || diet === 'vegetariano'`.

- [ ] **Step 1: Write the failing tests**

```js
test('every base food has salt and a diet value', () => {
  for (const f of BASE_FOODS) {
    assert.ok(typeof f.salt === 'number' && f.salt >= 0 && f.salt <= 100, f.id);
    assert.ok(['vegano', 'vegetariano', null].includes(f.diet), f.id);
  }
});
test('meat and fish are not vegetarian', () => {
  for (const f of BASE_FOODS.filter((x) => x.group === 'carne' || x.group === 'pesce')) assert.equal(f.diet, null, f.id);
});
test('dairy and eggs are vegetarian, legumes and vegetables vegan', () => {
  const by = Object.fromEntries(BASE_FOODS.map((f) => [f.id, f]));
  assert.equal(by['yogurt-greco'].diet, 'vegetariano');
  assert.equal(by.tofu.diet, 'vegano');
  for (const f of BASE_FOODS.filter((x) => x.group === 'verdura' || x.group === 'frutta' || x.group === 'legumi')) assert.equal(f.diet, 'vegano', f.id);
});
test('new plant-protein foods exist with the proteine role', () => {
  const ids = ['tempeh', 'seitan', 'tofu-affumicato', 'soia-gialla', 'granulare-soia', 'lupini', 'mopur', 'burger-vegetale', 'polpette-vegetali', 'falafel'];
  for (const id of ids) {
    const f = BASE_FOODS.find((x) => x.id === id);
    assert.ok(f, id); assert.ok(f.roles.includes('proteine'), id); assert.equal(f.diet, 'vegano', id);
  }
  for (const id of ['yogurt-soia', 'lievito-alimentare', 'tahina', 'semi-chia', 'semi-lino', 'semi-zucca', 'bevanda-riso', 'bevanda-mandorla', 'panna-soia', 'formaggio-vegetale'])
    assert.ok(BASE_FOODS.find((x) => x.id === id), id);
});
test('salty foods carry realistic salt', () => {
  const by = Object.fromEntries(BASE_FOODS.map((f) => [f.id, f]));
  assert.ok(by['prosciutto-crudo'].salt > 4);
  assert.ok(by['pane-comune'].salt > 0.8);
  assert.ok(by['mela'].salt < 0.05);
});
```

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL. The ids in the assertions must match ids already in the file; check them with grep first. If an id differs (for example `prosciutto-crudo` or `mela`), use the existing id. That is a test-data fix, not a ruling.
- [ ] **Step 3: Implement.**
  - **`f()` options:** give `f()` the options `salt` and `diet`.
  - **Diet by default** (an explicit `diet` overrides it):
    - groups `carne` and `pesce` → `null`;
    - `uova-latticini`, honey, biscuits and cakes with egg or butter → `'vegetariano'`;
    - everything else → `'vegano'`.
  - **Salt for existing foods:** fill it through a `SALT` map `{ id: grams }` applied in `f()` (default 0.0x for fresh foods). Values are CREA-style means, salt = sodium × 2.5.
  - **New foods:** add the 20 foods in the groups `legumi` (plant proteins), `uova-latticini` or `dolci-bevande` (drinks and yogurt) and `frutta-secca` (seeds). Give them CREA/USDA-style values, portions and synonyms ('tempe', 'muscolo di grano', 'soia texturizzata', 'bistecca di soia', 'burger veg'…). Mark the plant proteins with role `proteine` and `lim: [80, 200, 10]`.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass. The existing voice and search tests must stay green.
- [ ] **Step 5: Commit.** `git commit -m "Add salt and diet to base foods, plus 20 vegetarian and vegan foods"`

### Task 3: Goals (lose / maintain / gain) and daily limits

**Files:**
- Modify: `src/lib/needs.js`
- Test: `tests/needs.test.js`

**Interfaces:**
- Produces:
  - `GAIN_RATES = [0.25, 0.5]`;
  - `computeNeeds(profile, todayKey)` accepts `goal: {type: 'gain', kg, rate | by}` and returns `{…, surplus, ratePerWeek, reachDate, targetWeight}`. `targetWeight` is now returned for every goal type: weight − kg for lose, weight + kg for gain, weight for maintain.
  - `dayLimits(needs) -> { protein, carbsMax, fatMax, saltMax }`.

- [ ] **Step 1: Write the failing tests**

```js
const man = { sex: 'M', age: 40, height: 176, weight: 84, activity: 2 };
test('gain adds rate x 7700 / 7 and protein uses target weight', () => {
  const n = computeNeeds({ ...man, goal: { type: 'gain', kg: 4, rate: 0.5 } }, '2026-12-22');
  assert.equal(n.target, n.tdee + 550);
  assert.equal(n.protein, Math.round(88 * 1.5));
  assert.equal(n.targetWeight, 88);
  assert.equal(n.reachDate, '2027-02-16');
});
test('gain by a date faster than 0.5 kg/week warns and uses 0.5', () => {
  const n = computeNeeds({ ...man, goal: { type: 'gain', kg: 10, by: '2027-01-22' } }, '2026-12-22');
  assert.ok(n.warnings.includes('too-fast'));
  assert.equal(n.target, n.tdee + 550);
});
test('lose example from the mockup', () => {
  const n = computeNeeds({ ...man, goal: { type: 'lose', kg: 4, rate: 0.5 } }, '2026-12-22');
  assert.deepEqual([n.bmr, n.tdee, n.target, n.protein, n.targetWeight], [1745, 2399, 1849, 120, 80]);
});
test('dayLimits', () => {
  assert.deepEqual(dayLimits({ target: 1849, protein: 120 }), { protein: 120, carbsMax: 254, fatMax: 72, saltMax: 5 });
});
```

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the `gain` branch, `targetWeight` and `dayLimits` in `needs.js`. The lose branch stays as it is.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Support weight gain goals and compute daily macro limits"`

### Task 4: Store v2 (health, progress, migration, backup with photos)

**Files:**
- Modify: `src/lib/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Produces:
  - `emptyState()` adds `version: 2`, `pressure: []`, `labs: []`, `weights: []`, `progressPhotos: []` and `gaugeSeen: null`.
  - `migrate(state) -> state` is pure. When `version !== 2` and a profile exists, it sets version 2, adds the missing arrays, and seeds `weights` with `{id, date: firstUse || today, kg: profile.weight}` if the list is empty. `createStore` and `parseBackup` call it.
  - `addPressure(state, {at, sys, dia, pulse, note})`, `addWeight(state, {date, kg})` → returns `{latest: boolean}`, `removeById(state, listName, id)`.
  - `exportBackup(state, photos = []) -> string` with version 2. `photos` is `[{id, type, data}]`, where `data` is base64.
  - `parseBackup(text) -> {ok, state, photos}` accepts versions 1 and 2. For version 1, `photos` is `[]`.

- [ ] **Step 1: Write the failing tests**

```js
test('v1 state migrates without loss and seeds the first weight', () => {
  const v1 = { ...emptyStateV1Fixture, profile: { weight: 84 }, firstUse: '2026-12-21', days: { '2026-12-21': [{ id: 'e1' }] } };
  const s = migrate(structuredClone(v1));
  assert.equal(s.version, 2);
  assert.deepEqual(s.days, v1.days);
  assert.deepEqual(s.pressure, []); assert.deepEqual(s.labs, []); assert.deepEqual(s.progressPhotos, []);
  assert.equal(s.weights.length, 1); assert.equal(s.weights[0].kg, 84); assert.equal(s.weights[0].date, '2026-12-21');
});
test('createStore loads a v1 blob from storage and returns v2', () => { /* memory storage holding JSON of the v1 fixture */ });
test('addWeight reports when it is the latest', () => {
  const s = migrate({ ...emptyState(), profile: { weight: 84 }, firstUse: '2026-12-01' });
  assert.equal(addWeight(s, { date: '2026-12-22', kg: 83 }).latest, true);
  assert.equal(addWeight(s, { date: '2026-12-10', kg: 83.5 }).latest, false);
});
test('backup v2 round-trips photos; v1 backups still restore', () => {
  const st = migrate({ ...emptyState(), profile: { weight: 80 } });
  const r = parseBackup(exportBackup(st, [{ id: 'p1', type: 'image/jpeg', data: 'AAAA' }]));
  assert.ok(r.ok); assert.equal(r.photos[0].id, 'p1'); assert.equal(r.state.version, 2);
  const v1text = JSON.stringify({ app: 'diario-calorie', version: 1, state: { ...emptyStateV1Fixture, profile: { weight: 70 } } });
  const r1 = parseBackup(v1text);
  assert.ok(r1.ok); assert.deepEqual(r1.photos, []); assert.equal(r1.state.version, 2);
});
test('a non-backup file is refused', () => assert.equal(parseBackup('{"a":1}').ok, false));
```

`emptyStateV1Fixture` is the v1 `emptyState()` shape, copied literally into the test file.

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** in `store.js`.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Store v2: health and progress data, migration from v1, backups with photos"`

### Task 5: Health logic

**Files:**
- Create: `src/lib/health.js`
- Test: `tests/health.test.js`

**Interfaces:**
- Produces:
  - `bpCategory(sys, dia) -> {id, label, level}`:
    - `id` is one of `ottimale | normale | normale-alta | grado1 | grado2 | grado3`;
    - `label` is the Italian label from the Global Constraints table;
    - `level` is `ok | warn | bad`: ottimale and normale are `ok`, normale-alta is `warn`, grado 1–3 are `bad`.
  - `validateBp({sys, dia, pulse, at}, now) -> {ok, errors: {field: message}}`.
  - `bpAverage(list, fromKey, toKey) -> {sys, dia, n} | null`.
  - `groupByDay(list, keyFn) -> [{day, items}]`, newest first.
  - `searchLabs(labs, query) -> labs` (accent- and case-insensitive, via `normalize`).
  - `weightChange(weights) -> {latest, first, delta}`.

- [ ] **Step 1: Write the failing tests**

```js
test('bpCategory boundaries; the higher category wins', () => {
  const c = (s, d) => bpCategory(s, d).id;
  assert.equal(c(119, 79), 'ottimale'); assert.equal(c(120, 79), 'normale'); assert.equal(c(118, 84), 'normale');
  assert.equal(c(130, 70), 'normale-alta'); assert.equal(c(125, 85), 'normale-alta');
  assert.equal(c(140, 80), 'grado1'); assert.equal(c(128, 90), 'grado1');
  assert.equal(c(160, 95), 'grado2'); assert.equal(c(150, 110), 'grado3'); assert.equal(c(180, 70), 'grado3');
  assert.equal(bpCategory(134, 86).label, 'Normale-alta'); assert.equal(bpCategory(134, 86).level, 'warn');
});
test('validateBp', () => {
  const now = new Date('2026-12-22T09:00');
  assert.ok(validateBp({ sys: 128, dia: 82, at: '2026-12-22T08:15' }, now).ok);
  assert.ok(validateBp({ sys: 80, dia: 90, at: '2026-12-22T08:15' }, now).errors.dia);
  assert.ok(validateBp({ sys: 260, dia: 90, at: '2026-12-22T08:15' }, now).errors.sys);
  assert.ok(validateBp({ sys: 120, dia: 80, pulse: 10, at: '2026-12-22T08:15' }, now).errors.pulse);
  assert.ok(validateBp({ sys: 120, dia: 80, at: '2026-12-22T10:00' }, now).errors.at);
});
test('bpAverage over a range', () => {
  const l = [{ at: '2026-12-21T08:00', sys: 120, dia: 80 }, { at: '2026-12-22T08:00', sys: 130, dia: 84 }, { at: '2026-12-01T08:00', sys: 200, dia: 100 }];
  assert.deepEqual(bpAverage(l, '2026-12-16', '2026-12-22'), { sys: 125, dia: 82, n: 2 });
  assert.equal(bpAverage([], '2026-12-16', '2026-12-22'), null);
});
test('searchLabs ignores case and accents', () => {
  const labs = [{ id: 'a', title: 'Esami del sangue', text: 'COLESTEROLO TOTALE 196' }, { id: 'b', title: 'Urine', text: 'pH 6' }];
  assert.deepEqual(searchLabs(labs, 'colesterolo').map((l) => l.id), ['a']);
  assert.deepEqual(searchLabs(labs, '').map((l) => l.id), ['a', 'b']);
});
test('weightChange', () => {
  assert.deepEqual(weightChange([{ date: '2026-11-10', kg: 84 }, { date: '2026-12-22', kg: 81.6 }]), { latest: { date: '2026-12-22', kg: 81.6 }, first: { date: '2026-11-10', kg: 84 }, delta: -2.4 });
});
```

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `src/lib/health.js`.**
  - Italian error messages:
    - "La massima va da 70 a 250";
    - "La minima va da 40 a 150";
    - "La minima deve essere più bassa della massima";
    - "I battiti vanno da 30 a 220";
    - "La data non può essere nel futuro".
  - Round `weightChange.delta` to 1 decimal.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Add blood pressure categories, validation, averages and lab search"`

### Task 6: Planner respects fat, carbs and salt; meal variants

**Files:**
- Modify: `src/lib/planner.js`
- Test: `tests/planner.test.js`

**Interfaces:**
- Consumes: `dayLimits` (Task 3) and food `salt` (Task 2).
- Produces:
  - **`targets`** passed to every planner function becomes `{ target, protein, carbsMax, fatMax, saltMax }`. When the caps are missing (older callers), they are treated as Infinity.
  - **`dayTotals`** now includes `salt`.
  - **`PROBLEM_LIMITS`** = 'Con i cibi scelti alcuni giorni superano grassi, carboidrati o sale: aggiungi altri cibi.'
  - **`mealVariants(week, date, meal, likedFoods, targets, rng = Math.random, n = 3) -> [{ items: [{foodId, role, grams}], kcal, protein, dayKcal, dayPct }]`:**
    - up to `n` variants;
    - none equal to the current meal, and all different from each other (compared by sorted foodIds);
    - only the meal's own items are re-solved; the other meals keep their grams;
    - each variant keeps the day at 95–100% kcal, protein ≥ goal (if the current day reaches it), and fat, carbs and salt within their caps.
  - **`applyMealVariant(week, date, meal, items) -> week`** (clone, replaces the meal).

- [ ] **Step 1: Write the failing tests**

```js
test('weeks respect fat, carbs and salt caps on the usual liked lists', () => {
  // reuse the existing sweep fixture: 8 targets x 40 seeds; caps from dayLimits({target, protein})
  // expect 0 days with fat > fatMax, carbs > carbsMax or salt > 5, and kcal/protein rules still met
});
test('mealVariants returns 3 distinct variants that keep the day within all rules', () => {
  const { week } = buildWeek(targets, liked, '2026-12-22', seeded(3));
  const day = week.days[2];
  const before = JSON.stringify({ c: day.meals.colazione, s: day.meals.spuntini, x: day.meals.cena });
  const vs = mealVariants(week, day.date, 'pranzo', liked, targets, seeded(5));
  assert.equal(vs.length, 3);
  const sig = (items) => items.map((i) => i.foodId).sort().join();
  assert.equal(new Set([sig(day.meals.pranzo), ...vs.map((v) => sig(v.items))]).size, 4);
  for (const v of vs) {
    const w = applyMealVariant(week, day.date, 'pranzo', v.items);
    const d = w.days[2]; const t = dayTotals(d, byId);
    assert.ok(t.kcal <= targets.target && t.kcal >= 0.95 * targets.target);
    assert.ok(t.fat <= targets.fatMax && t.carbs <= targets.carbsMax && t.salt <= 5);
    assert.equal(JSON.stringify({ c: d.meals.colazione, s: d.meals.spuntini, x: d.meals.cena }), before);
  }
});
test('mealVariants with too few foods returns fewer variants and stops', () => {
  const few = liked.filter((f) => !f.roles.includes('proteine')).concat(liked.filter((f) => f.roles.includes('proteine')).slice(0, 1));
  const { week } = buildWeek(targets, few, '2026-12-22', seeded(1));
  assert.ok(mealVariants(week, week.days[0].date, 'pranzo', few, targets, seeded(2)).length < 3);
});
```

- [ ] **Step 2: Run them and see them fail.** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Day caps.** In `correctDay`, after the kcal/protein loop, add a bounded caps pass (at most 60 steps):
    - when salt is over, swap the saltiest non-condimento item for the least salty liked food of the same role, then re-solve;
    - when fat is over, shrink condimento/frutta-secca/topping, then swap the fattiest protein;
    - when carbs are over, shrink the carbs and grow the protein foods;
    - in every case keep kcal at 95–100%.
  - **Problem flag.** `solveDay` returns `limitsOk`; `buildWeek` adds `PROBLEM_LIMITS`.
  - **Variants.** For `mealVariants`:
    - give `correctDay` a `movable` meals parameter, defaulting to all meals;
    - build each candidate by drawing different liked foods for the meal's roles;
    - solve that meal with a budget of target − the other meals' totals;
    - try at most 40 attempts in total.
- [ ] **Step 4: Run.** Run `npm test`. Expected: all pass. If the caps sweep cannot reach 0 bad days, the ruling is to allow at most 1% of days, those days to raise `PROBLEM_LIMITS`, and the ledger to record the measured rate.
- [ ] **Step 5: Commit.** `git commit -m "Planner keeps fat, carbs and salt under their caps; add meal variants"`

### Task 7: Photos (IndexedDB) and OCR (Tesseract, vendored)

**Files:**
- Create: `src/lib/photos.js`, `src/lib/ocr.js`, `vendor/tesseract/` (worker, core wasm/js, `ita.traineddata.gz`, LICENSE), `tests/e2e/ocr.mjs`
- Modify: `sw.js` (runtime cache `dc-ocr` for `vendor/tesseract/`)

**Interfaces:**
- Produces:
  - `photos.js`:
    - `savePhoto(blob) -> id`;
    - `getPhoto(id) -> Blob|null`;
    - `deletePhoto(id)`;
    - `allPhotos() -> [{id, type, blob}]`;
    - `clearPhotos()`;
    - `resizeImage(file, maxSide) -> Blob` (JPEG 0.85);
    - `blobToBase64(blob)`, `base64ToBlob(data, type)`.

    Every function rejects with `Error('photos-unavailable')` when IndexedDB cannot open.
  - `ocr.js`: `readPages(blobs, onProgress({page, pages, pct})) -> Promise<string>`, with pages joined by `\n\n`. It loads `vendor/tesseract/tesseract.min.js` with `workerPath`, `corePath` and `langPath` pointing at `vendor/tesseract/`, language `ita`. It rejects with `Error('ocr-unavailable')` on any load error.

- [ ] **Step 1: Write the failing e2e check.** In `tests/e2e/ocr.mjs`, serve the repo with the smoke server. In the page:
  - draw on a canvas the lines "GLICEMIA 92 mg/dL" and "COLESTEROLO TOTALE 196 mg/dL" (black on white, 28 px);
  - call `readPages([blob])`;
  - assert that the text contains `GLICEMIA` and `196`;
  - also `savePhoto` → `getPhoto` round-trips a blob.

  Run `node tests/e2e/ocr.mjs`. Expected: FAIL (modules missing).
- [ ] **Step 2: Vendor the libraries.** `npm pack tesseract.js@7 tesseract.js-core@6 @tesseract.js-data/ita` in the scratchpad. Copy these into `vendor/tesseract/`:
  - `tesseract.min.js` and `worker.min.js`;
  - the core files Tesseract.js selects at runtime (`tesseract-core*.wasm.js` / `.wasm` for the simd-lstm and lstm variants);
  - `ita.traineddata.gz` (the LSTM-only "fast" or "4.0.0_best_int" data, whichever the package provides);
  - the Apache-2.0 LICENSE.

  Read each file's header before vendoring.
- [ ] **Step 3: Implement `photos.js` and `ocr.js`.** Add the `dc-ocr` cache-first rule for `vendor/tesseract/` to `sw.js`. Tesseract files stay out of the `FILES` precache list, and `tests/sw.test.js` excludes `vendor/tesseract/`.
- [ ] **Step 4: Run.** Run `node tests/e2e/ocr.mjs` and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Store photos in IndexedDB and read lab pages on the phone with Tesseract"`

### Task 8: New style, font, shell, motion and icon

**Files:**
- Modify: `styles/app.css` (rewritten to the v2 tokens and components), `index.html` (sprite with the v2 icons from the mockup, nav with the centre add button, the font preload, theme-color `#2E9E4F`), `src/ui/app.js`, `src/ui/components.js`, `manifest.webmanifest`, `icons/*`, `sw.js` (`VERSION = 'dc-v2'`, plus fonts and new files)
- Create: `fonts/plus-jakarta-sans-{400,500,600,700,800}.woff2` and `fonts/LICENSE-OFL.txt`

**Interfaces:**
- Produces:
  - **Routes and tabs.**
    - Tabs in the nav: `TABS_NAV = ['oggi', 'piano', 'alimenti', 'salute']`.
    - Routable tabs: those plus `storico` and `profilo`.
    - Routes: `#/salute` and `#/salute/analisi`; `#/profilo/progressi` and `#/profilo/progressi/foto`.
  - **Centre button.** `#add-fab` in the nav calls `openAddChoice({ day: today })` from `add.js`.
  - **Route transitions.** Moving to a tab further right slides in from the right (and the reverse); the class is `view-enter-right` / `view-enter-left`.
  - **Components in `components.js`:**
    - `ring({ value, max, kind: 'cap'|'goal', color, label, unitText, delay }) -> el` (SVG; cap over max → red with "+x g"; goal reached → check);
    - `gauge({ eaten, target, full: boolean }) -> el` (centred calorie gauge with side cards, sequence per spec);
    - `tiles(options, value, onChange)` (category tiles);
    - `goalTiles(value, onChange)`;
    - `lineChart({ series: [{points:[{x,y}], color}], refLines: [{y, color, label}], height })`.
  - **Icon.** `icons/icon.svg` is the egg on green. The PNGs `icon-192.png`, `icon-512.png` (purpose "any maskable") and `apple-touch-icon.png` (180) are rendered with Playwright from the SVG.

- [ ] **Step 1: Write the failing checks.** Extend `tests/sw.test.js` so `fonts/*.woff2` and every new `src/` file are in `FILES` (except `vendor/tesseract/`), and assert `VERSION === 'dc-v2'`. Add a smoke check in `tests/e2e/smoke.mjs`: `getComputedStyle(document.body).fontFamily` starts with "Plus Jakarta Sans", the nav has 4 tabs and `#add-fab`, and no CSS rule mentions `prefers-color-scheme: dark`. Run them. Expected: FAIL.
- [ ] **Step 2: Implement the style sheet and shell.** Port from `design/mockup-v2.html`; follow its class names where they fit. Download the woff2 files from `@fontsource/plus-jakarta-sans` (latin subset).
- [ ] **Step 3: Render the icons** from `icons/icon.svg` with a small Playwright script (kept in the scratchpad) at 192, 512 and 180. Look at the PNGs.
- [ ] **Step 4: Run.** Run `npm test` and `node tests/e2e/smoke.mjs`. Expected: the new checks pass. Old smoke steps that depend on removed tabs are updated in Task 15, so mark them skipped here with a comment naming Task 15.
- [ ] **Step 5: Commit.** `git commit -m "New light green style, font, nav with add button, motion and egg icon"`

### Task 9: Oggi (gauge, four rings, add button, header links)

**Files:**
- Modify: `src/ui/today.js`

**Interfaces:**
- Consumes: `gauge`, `ring` (Task 8), `dayLimits` (Task 3), `sumValues` with salt (Task 1).
- Produces:
  - The Oggi screen as in the mockup.
  - The header holds:
    - `#open-history` → `#/storico`;
    - `#open-profile` → `#/profilo`;
    - `#add-food` → `openAddChoice({ day })`.
  - The full gauge sequence runs when `state.gaugeSeen !== today`, which is then set to today; otherwise it runs the short version.
  - Each meal's `+` → `openAddChoice({ day, meal })`.

- [ ] **Step 1: Write the failing smoke checks.** On Oggi after onboarding:
  - `#add-food` is visible above the fold;
  - there are 4 `.ring` elements labelled Carboidrati, Proteine, Grassi, Sale;
  - after adding 100 g of prosciutto crudo plus enough salty food to exceed 5 g, the Sale ring has class `over` and its text contains "oltre 5".

  Expected: FAIL.
- [ ] **Step 2: Implement** `today.js` with the new layout. Keep the day nav, the backup banner and the voice entry point; voice is now also in the add choice.
- [ ] **Step 3: Run** the smoke checks. Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Oggi: centred calorie gauge, four limit rings and the add button"`

### Task 10: Add choice, grams sheet with two columns, salt everywhere

**Files:**
- Modify: `src/ui/add.js`, `src/ui/foods.js` (editor salt field and diet filters), `src/ui/scan.js`, `src/ui/voice.js` (entry from the choice)

**Interfaces:**
- Produces:
  - `openAddChoice({ day, meal? })`:
    - a sheet titled "Aggiungi a <Meal>", with the meal pills;
    - 4 `.method` tiles with `data-method` = `voce | barcode | cerca | mano`;
    - the last used method is highlighted (`state.lastAddMethod`);
    - each tile opens the existing flow with the chosen meal.
  - The grams sheet gets a table with the columns "per 100 g" and "per N g" (live) and the rows Calorie, Carboidrati, Proteine, Grassi, Sale. Missing salt shows "non indicato".
  - The manual sheet and the food editor get an optional "Sale (g)" field.
  - The Alimenti filter tiles are: Tutti, Preferiti, Vegani, Vegetariani, Miei, Dal web.
  - The plan likes picker gets the same Vegani / Vegetariani filter chips.

- [ ] **Step 1: Write the failing smoke checks.**
  - The FAB opens the sheet with 4 tiles.
  - "Cerca" → "yogurt greco" → the grams sheet shows the headers `per 100 g` and `per 150 g` after 150 is chosen, and a row "Sale".
  - The Alimenti "Vegani" tile lists Tempeh and no "Petto di pollo".

  Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Add method choice, per-100 g columns, salt fields and diet filters"`

### Task 11: Onboarding with goals, profile, results with limits

**Files:**
- Modify: `src/ui/profile.js`

**Interfaces:**
- Consumes: `computeNeeds` gain, `GAIN_RATES`, `dayLimits` (Task 3), `goalTiles` (Task 8).
- Produces:
  - Onboarding in 2 steps:
    - `#/` step 1: sex, age, height, weight, activity → "Avanti";
    - step 2: goal tiles with live preview → "Calcola il mio fabbisogno".
  - The results screen (`#/profilo/risultati`) shows the 3 needs plus 4 limit cards.
  - The Profilo screen uses the same goal tiles and adds a "Progressi" card → `#/profilo/progressi`.

- [ ] **Step 1: Write the failing smoke checks.**
  - Onboarding: 40 years old, 176 cm, 84 kg, "Poco attivo", "Perdere peso" 4 kg at 0,5 → the preview shows `1.849` and "16 febbraio".
  - Results show `120 g`, `254 g`, `72 g` and `5 g`.
  - Switching to "Prendere peso" 4 kg at 0,5 shows `2.949`; the 0,75 option is absent.

  Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Clearer onboarding with lose, maintain or gain goals and daily limits"`

### Task 12: Progressi (weight and photos)

**Files:**
- Create: `src/ui/progress.js`
- Modify: `src/ui/app.js` (route), `src/ui/profile.js`

**Interfaces:**
- Consumes: `addWeight`, `weightChange`, `photos.js`, `lineChart`, `refreshPlanTargets` (plan.js).
- Produces:
  - **Peso.** Shows the latest weight, the change since the first entry, a chart with the target line, the list of entries, and "Nuovo peso" (kg and date, never future).
  - **When the new weight is the latest:**
    - it updates `profile.weight`;
    - it shows the toast "Fabbisogno aggiornato: N kcal";
    - it calls `refreshPlanTargets()`.
  - **Foto.** "Aggiungi foto" uses `input type=file accept=image/* capture=user`, then asks for the date and an optional note. Photos show in a grid with their date and the weight of that date (if any). A tap opens a full-screen viewer with swipe/arrows and "Elimina" (confirm). Errors from `photos-unavailable` show "Non riesco a salvare la foto su questo telefono."

- [ ] **Step 1: Write the failing smoke checks.**
  - Add weight 83 kg today → the profile weight is 83, the toast contains "Fabbisogno aggiornato".
  - Add a photo from a generated PNG file → the grid shows 1 item with today's date. Reload → it is still there (IndexedDB).

  Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Progress: weight history with chart and dated progress photos"`

### Task 13: Salute (blood pressure and lab reports)

**Files:**
- Create: `src/ui/health.js`
- Modify: `src/ui/app.js` (VIEWS.salute)

**Interfaces:**
- Consumes: Task 5 helpers, `photos.js`, `ocr.js`, `lineChart`.
- Produces:
  - **Pressione.**
    - Shows the latest card with its category pill, the 7-day average, a chart of the last 30 readings with the 140/90 reference lines, and a list grouped by day (tap to edit or delete).
    - "Nuova misura" opens a sheet with a live category, Italian validation messages, and date/time defaulting to now.
    - The disclaimer is always shown. For grado 3, the 112 line is shown too.
  - **Analisi.**
    - Shows the search, "Nuove analisi", and the list by date with the number of pages.
    - The new-lab flow:
      1. "Fotografa i fogli" (`capture=environment`) or "Scegli dalle foto" (multiple);
      2. progress "Sto leggendo la pagina i di n…"; on first use a note says the Italian language is being downloaded;
      3. the review screen: page thumbnails, an "Aggiungi pagina" button, an editable textarea, a title (default "Esami del sangue"), a date (required, never future) and a note;
      4. "Salva analisi".
    - If OCR fails, the textarea is empty with the message "Non sono riuscito a leggere il testo: scrivilo tu o salva solo le foto." and saving is still allowed.
    - The detail view shows the text, tap-to-zoom pages, "Modifica" and "Elimina" (confirm, also deletes the photos).

- [ ] **Step 1: Write the failing smoke checks.**
  - Add a reading of 134/86 → the list shows "Normale-alta". 80/90 shows the diastolic error.
  - New lab with the generated text image (from Task 7) → the review textarea contains "GLICEMIA". Set the date and save → the list shows the entry. Searching "glicemia" finds it and "ferritina" does not.
  - With `ocr.js` blocked (route abort), the flow shows the fallback message and still saves.

  Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Health tab: blood pressure log and lab reports read from photos"`

### Task 14: Plan meal actions and variants

**Files:**
- Modify: `src/ui/plan.js`

**Interfaces:**
- Consumes: `mealVariants`, `applyMealVariant`, `PROBLEM_LIMITS` (Task 6), `dayLimits`.
- Produces:
  - **Meal card buttons.** Each meal card has 2 buttons:
    - `.eat` "L'ho mangiato": for days ≤ today it adds the meal to that day; for future days it reads "Aggiungi a oggi" and adds the meal to today. Either way it marks `day.eaten[meal]` and turns into "Nel diario" ✓.
    - `.var` "Varianti": opens a sheet with the current meal plus up to 3 variants. "Usa questa" applies the variant. "Altre varianti" gives a new set. "Usa questa" is disabled on meals already in the diary.
  - **Day summary.** Shows Carb. x/max, Grassi x/max and Sale x/5.
  - **`planTargets()`** now includes the caps from `dayLimits`.

- [ ] **Step 1: Write the failing smoke checks.**
  - On today's lunch, "L'ho mangiato" → Oggi lunch shows the plan's foods; the button reads "Nel diario".
  - "Varianti" on dinner shows ≥ 2 `.variant` cards with "Usa questa". Using one changes the dinner foods, and the day stays ≤ target.

  Expected: FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run.** Expected: PASS.
- [ ] **Step 4: Commit.** `git commit -m "Plan: eaten and variants buttons on every meal, limits in the day summary"`

### Task 15: Backup with photos, smoke update, screenshots, publish

**Files:**
- Modify: `src/ui/profile.js` (backup and restore with photos; "Cancella tutti i dati" also clears the photos), `tests/e2e/smoke.mjs` (the full v2 flow; remove the Task 8 skips), `README.md`, `design/screenshots/`

**Interfaces:**
- Consumes: `exportBackup(state, photos)`, `parseBackup`, `allPhotos`, `clearPhotos`, `base64ToBlob`.

- [ ] **Step 1: Write the failing smoke checks.**
  - The backup download contains `"version": 2` and the photo added in Task 12.
  - "Cancella tutti i dati" then restoring the downloaded file → the photo and the pressure readings are back.
  - Restoring the v1 fixture backup works.
  - A v1 localStorage blob seeded before boot opens Oggi (Review Focus 1).

  Expected: FAIL.
- [ ] **Step 2: Implement.** Before downloading, show the estimated size ("Il backup pesa circa N MB").
- [ ] **Step 3: Run** `npm test` and `node tests/e2e/smoke.mjs` (the full flow, offline reload included). Expected: all PASS. Write the new screenshots to `design/screenshots/` and update its README.
- [ ] **Step 4: Update `README.md`** (Italian): the new sections, the privacy of health data, and the OCR download on first use.
- [ ] **Step 5: Commit, merge to main, push.** Watch the Pages workflow run. Run the smoke against `SMOKE_URL=https://humanhills.github.io/diario-calorie/`. Expected: PASS.

## Self-review notes

- **Spec coverage:**
  - Salute → Tasks 5, 7, 13.
  - Salt and limits → Tasks 1, 2, 3, 9.
  - Style and motion → Tasks 8, 9.
  - Add button → Tasks 9, 10.
  - Vegetarian foods → Tasks 2, 10.
  - Plan buttons and variants → Tasks 6, 14.
  - Progress → Tasks 4, 12.
  - Onboarding and goals → Tasks 3, 11.
  - Icon → Task 8.
  - Backup and migration → Tasks 4, 15.
- **The UI tasks (8–14) are tested through the Playwright smoke**, like v1. The logic tasks (1–7) use unit tests.
