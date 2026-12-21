// Browser check for the v2 components (rings, gauge, tiles, chart). Run: node tests/e2e/components.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': extname(path) === '.js' ? 'text/javascript' : 'text/html' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failures++; };

const browser = await chromium.launch();
const page = await browser.newPage();
try {
  await page.goto(`${BASE}tests/e2e/blank.html`);
  const r = await page.evaluate(async () => {
    const c = await import('/src/ui/components.js');
    const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
    const cap = c.ring({ value: 142, max: 254, kind: 'cap', color: 'var(--carb)', label: 'Carboidrati' });
    const near = c.ring({ value: 4.6, max: 5, kind: 'cap', color: 'var(--salt)', label: 'Sale' });
    const over = c.ring({ value: 5.6, max: 5, kind: 'cap', color: 'var(--salt)', label: 'Sale' });
    const goal = c.ring({ value: 98, max: 120, kind: 'goal', color: 'var(--prot)', label: 'Proteine' });
    const done = c.ring({ value: 121, max: 120, kind: 'goal', color: 'var(--prot)', label: 'Proteine' });
    const g1 = c.gauge({ eaten: 1235, target: 1849, full: false });
    const g2 = c.gauge({ eaten: 1969, target: 1849, full: false });
    const g3 = c.gauge({ eaten: 1235, target: 1849, full: true });
    document.body.append(g3);
    const chart = c.lineChart({ series: [{ points: [{ x: 0, y: 84 }, { x: 7, y: 83.4 }, { x: 14, y: 82.9 }], color: '#2E9E4F' }], refLines: [{ y: 80, color: '#F28C28', label: 'obiettivo' }] });
    let picked = null;
    const tl = c.tiles([{ value: 'a', label: 'A', icon: 'leaf' }, { value: 'b', label: 'B' }], 'a', (v) => { picked = v; });
    tl.querySelectorAll('button')[1].click();
    let goalPicked = null;
    const gt = c.goalTiles('lose', (v) => { goalPicked = v; });
    gt.querySelector('[data-goal="gain"]').click();
    return {
      cap: [cap.className, text(cap)], near: near.className, over: [over.className, text(over)], goal: [goal.className, text(goal)], done: done.className,
      g1: text(g1), g2: [g2.querySelector('.gauge').className, text(g2)], g3: g3.className,
      ticks: g1.querySelectorAll('.tk').length, lit: g1.querySelectorAll('.tk.lit').length,
      chart: !!chart.querySelector('polyline.ln') && !!chart.querySelector('line.ref'),
      empty: c.lineChart({ series: [] }).childElementCount,
      tiles: [picked, tl.querySelectorAll('[aria-pressed="true"]').length, tl.querySelectorAll('button')[1].getAttribute('aria-pressed')],
      goalTiles: [goalPicked, gt.querySelectorAll('[aria-checked="true"]').length],
    };
  });
  check('cap ring under the limit shows "max 254 g"', r.cap[0] === 'macro' && r.cap[1].includes('142g') && r.cap[1].includes('max 254 g'), r.cap[1]);
  check('cap ring at 90-100% is "near"', r.near.includes('near'), r.near);
  check('cap ring over shows "+0,6 g" in red', r.over[0].includes('over') && r.over[1].includes('+0,6 g'), r.over[1]);
  check('goal ring shows "di 120 g"', r.goal[0] === 'macro' && r.goal[1].includes('di 120 g'), r.goal[1]);
  check('goal ring reached gets the check', r.done.includes('done'));
  check('gauge: 614 left, 1.235 eaten, 1.849 limit', ['614', '1.235', '1.849', 'rimaste', 'mangiate', 'il tuo limite'].every((x) => r.g1.includes(x)), r.g1);
  check('gauge over: "+120" and "kcal in più"', r.g2[0].includes('over') && r.g2[1].includes('+120') && r.g2[1].includes('in più'), r.g2[1]);
  check('gauge full sequence class', r.g3.includes('full'));
  check('gauge has 48 ticks, two thirds lit', r.ticks === 48 && r.lit === 33, `${r.lit}`);
  check('line chart draws the series and the reference line', r.chart);
  check('line chart with no data is empty', r.empty === 0);
  check('tiles: one pressed, onChange called', r.tiles[0] === 'b' && r.tiles[1] === 1 && r.tiles[2] === 'true');
  check('goal tiles: gain chosen', r.goalTiles[0] === 'gain' && r.goalTiles[1] === 1);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
