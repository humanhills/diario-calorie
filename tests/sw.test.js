import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const listed = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]);
const dir = (d) => readdirSync(new URL(d, root)).map((f) => `${d}${f}`);

test('service worker precaches every app file, and only existing ones', () => {
  const needed = ['index.html', 'manifest.webmanifest', 'styles/app.css', 'vendor/zxing.min.js',
    ...dir('src/lib/'), ...dir('src/ui/'), ...dir('src/data/'), ...dir('icons/')];
  for (const f of needed) assert.ok(listed.includes(f), `missing from sw.js: ${f}`);
  for (const f of listed) if (f !== './') assert.ok(existsSync(new URL(f, root)), `listed but missing: ${f}`);
  assert.match(sw, /const VERSION = 'dc-v\d+';/);
});
