// Small DOM helpers and shared components.
import { parseNumber, fmtNum, fmtInt, fmtDec } from '../lib/format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// h('div', { class: 'x', onclick: fn }, child, 'text', [more]) -> HTMLElement
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

// Append children, skipping null/false (the native append would print "null").
export function put(el, ...children) {
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `i ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Icon and colours of each meal (spec: sun yellow, plate green, apple orange, moon purple).
export const MEAL_LOOK = {
  colazione: { icon: 'sun', bg: '#FDF4DC', fg: '#B47F06' },
  pranzo: { icon: 'plate', bg: 'var(--green-50)', fg: 'var(--green-d)' },
  spuntini: { icon: 'apple', bg: 'var(--orange-50)', fg: 'var(--orange-d)' },
  cena: { icon: 'moon', bg: '#EFE8FA', fg: '#6B3FB8' },
};

// Small round icon of a meal, in its colours.
export function mealIcon(meal) {
  const look = MEAL_LOOK[meal];
  const el = h('span', { class: 'gico' }, icon(look.icon));
  el.style.background = look.bg;
  el.style.color = look.fg;
  return el;
}

export const MEAL_COLOR = {
  colazione: 'var(--m-colazione)',
  pranzo: 'var(--m-pranzo)',
  spuntini: 'var(--m-spuntini)',
  cena: 'var(--m-cena)',
};

export function mealDot(meal) {
  return h('i', { class: 'dot', style: { background: MEAL_COLOR[meal] } });
}

// The day as one measured length. segments: [{ kcal, meal }] in meal order.
// scale: length of the full bar in kcal (default: max(target, total)).
// The part beyond the target is drawn in the over colour.
export function ruler(segments, target, { thin = false, targetMark = false, scale, label } = {}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.kcal), 0);
  const full = Math.max(scale ?? 0, target, total, 1);
  const el = h('div', { class: thin ? 'ruler thin' : 'ruler' });
  if (label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); } else el.setAttribute('aria-hidden', 'true');
  let used = 0;
  let over = 0;
  for (const s of segments) {
    let k = Math.max(0, s.kcal);
    if (!k) continue;
    const room = Math.max(0, target - used);
    const inside = Math.min(k, room);
    if (inside > 0) el.append(h('span', { style: { width: pct(inside / full), background: MEAL_COLOR[s.meal] || 'var(--accent)' } }));
    used += k;
    over += k - inside;
  }
  if (over > 0) el.append(h('span', { style: { width: pct(over / full), background: 'var(--over-fill)' } }));
  if (targetMark) el.append(h('i', { class: 'target', style: { left: `calc(${pct(target / full)} - 1px)` } }));
  return el;
}
const pct = (x) => `${Math.max(0, Math.min(1, x)) * 100}%`;

// Number input that accepts Italian decimals ("84,3").
export function numberField({ label, value, unit, min, max, decimals = 0, hint, placeholder, id, error }) {
  const fid = id || `f-${Math.random().toString(36).slice(2, 8)}`;
  const input = h('input', {
    id: fid,
    type: 'text',
    inputmode: decimals ? 'decimal' : 'numeric',
    autocomplete: 'off',
    enterkeyhint: 'next',
    placeholder: placeholder ?? '',
    value: value == null || Number.isNaN(value) ? '' : fmtNum(value).replace(/\./g, ''),
  });
  const box = h('div', { class: 'input' }, input, unit ? h('span', { class: 'unit' }, unit) : null);
  const err = h('p', { class: 'err', hidden: true, id: `${fid}-err` });
  const el = h('label', { class: 'field', for: fid }, h('span', { class: 'lbl' }, label), box, hint ? h('p', { class: 'hint' }, hint) : null, err);
  input.addEventListener('input', () => setError(null));

  function read() {
    return parseNumber(input.value);
  }
  function setError(msg) {
    err.hidden = !msg;
    err.textContent = msg || '';
    box.classList.toggle('invalid', !!msg);
    if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (msg) input.setAttribute('aria-describedby', err.id); else input.removeAttribute('aria-describedby');
  }
  // Returns the number when valid, otherwise shows the message and returns null.
  function check() {
    const v = read();
    const tooPrecise = Number.isFinite(v) && Math.abs(v * 10 ** decimals - Math.round(v * 10 ** decimals)) > 1e-6;
    if (!Number.isFinite(v) || (min != null && v < min) || (max != null && v > max) || tooPrecise) {
      setError(error || `Inserisci un numero tra ${fmtInt(min)} e ${fmtInt(max)}`);
      return null;
    }
    setError(null);
    return v;
  }
  return { el, input, value: read, check, setError };
}

// Segmented control. options: [{ value, label }]
export function segmented(options, current, onChange, { small = false, label, cls = '' } = {}) {
  const el = h('div', { class: `seg${small ? ' small' : ''}${cls ? ` ${cls}` : ''}`, role: 'group', 'aria-label': label });
  const buttons = options.map((o) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(o.value === current) }, o.icon ? icon(o.icon) : null, o.label);
    b.addEventListener('click', () => {
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
      onChange(o.value);
    });
    return b;
  });
  el.append(...buttons);
  return el;
}

// Radio cards. options: [{ value, title, text }]
export function choices(options, current, onChange, { label } = {}) {
  const el = h('div', { role: 'radiogroup', 'aria-label': label });
  const buttons = options.map((o) => {
    const b = h('button', { type: 'button', class: 'choice', role: 'radio', 'aria-checked': String(o.value === current), 'aria-pressed': String(o.value === current) },
      h('i', { class: 'radio' }), h('div', null, h('b', null, o.title), o.text ? h('span', null, o.text) : null));
    b.addEventListener('click', () => {
      for (const x of buttons) { x.setAttribute('aria-pressed', String(x === b)); x.setAttribute('aria-checked', String(x === b)); }
      onChange(o.value);
    });
    return b;
  });
  el.append(...buttons);
  return el;
}

export function topbar(title, { back, right, left = false } = {}) {
  return h('div', { class: 'topbar' },
    back ? h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Indietro', onclick: back }, icon('left')) : (left ? null : h('span', { class: 'spacer' })),
    h(left ? 'h1' : 'h2', { class: left ? 'left' : null }, title),
    right || (left ? null : h('span', { class: 'spacer' })));
}

// ---------- v2 components ----------
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  return el;
}
// Grams: one decimal under 10 (salt), whole numbers above.
const fmtG = (g) => (Math.abs(g) < 10 && Math.round(g * 10) % 10 !== 0 ? fmtDec(g, 1) : fmtInt(Math.round(g)));

// Count a number up from 0 (used by the gauge on its first view of the day).
function countUp(el, end, delay, fmt = fmtInt) {
  if (reduceMotion()) { el.textContent = fmt(end); return; }
  const t0 = performance.now() + delay;
  const dur = 900;
  el.textContent = fmt(0);
  const step = (t) => {
    if (!el.isConnected && t - t0 > 2000) return;
    const k = Math.max(0, Math.min(1, (t - t0) / dur));
    el.textContent = fmt(Math.round(end * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// A macro ring. kind 'cap': a maximum (over it the ring turns red and shows "+x g oltre max");
// kind 'goal': a target to reach (reached: a check appears).
export function ring({ value, max, kind = 'cap', color, label, unitText = 'g', delay = 0 }) {
  const v = Math.max(0, value || 0);
  const over = kind === 'cap' && v > max;
  const done = kind === 'goal' && v >= max;
  const near = kind === 'cap' && !over && max > 0 && v >= 0.9 * max;
  const p = max > 0 ? Math.min(1, v / max) : 0;
  const el = h('div', { class: `macro${over ? ' over' : ''}${done ? ' done' : ''}${near ? ' near' : ''}`, role: 'img' });
  const r = h('div', { class: 'ring' });
  r.style.setProperty('--p', p.toFixed(3));
  r.style.setProperty('--c', over ? 'var(--red)' : color);
  r.style.setProperty('--d', `${delay}s`);
  const svg = svgEl('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' });
  svg.append(svgEl('circle', { class: 'trk', cx: 32, cy: 32, r: 24 }), svgEl('circle', { class: 'val', cx: 32, cy: 32, r: 24 }));
  r.append(svg, h('b', { class: 'num' }, fmtG(v), h('small', null, unitText)));
  const lim = over
    ? `+${fmtG(v - max)} ${unitText} oltre ${fmtG(max)}`
    : `${kind === 'cap' ? 'max' : 'di'} ${fmtG(max)} ${unitText}`;
  el.append(r, h('span', { class: 'lab' }, label), h('span', { class: 'lim num' }, lim));
  el.setAttribute('aria-label', `${label}: ${fmtG(v)} ${unitText}, ${lim}`);
  return el;
}

// The calorie gauge: remaining kcal in the middle, eaten and limit at the sides.
// full: the whole sequence (about 1.6 s, first view of the day); otherwise a short one (0.6 s).
export function gauge({ eaten, target, full = false }) {
  const e = Math.max(0, Math.round(eaten || 0));
  const left = target - e;
  const over = left < 0;
  const p = target > 0 ? Math.min(1, e / target) : 0;
  const wrap = h('div', { class: `gauge-wrap ${full ? 'full' : 'quick'}` });
  const g = h('div', { class: `gauge${over ? ' over' : ''}` });
  g.style.setProperty('--p', p.toFixed(3));
  const svg = svgEl('svg', { viewBox: '0 0 132 132', 'aria-hidden': 'true' });
  const ticks = svgEl('g', { class: 'ticks' });
  const n = 48;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    const l = svgEl('line', { x1: 66 + 59 * Math.cos(a), y1: 66 + 59 * Math.sin(a), x2: 66 + 64 * Math.cos(a), y2: 66 + 64 * Math.sin(a), class: i / n < p ? 'tk lit' : 'tk' });
    l.style.setProperty('--i', i);
    l.style.setProperty('--on', `${(0.45 + 1.1 * Math.sqrt(p ? (i / n) / p : 0) * 0.9).toFixed(2)}s`);
    ticks.append(l);
  }
  const head = svgEl('g', { class: 'head' });
  head.append(svgEl('circle', { cx: 114, cy: 66, r: 6.5 }));
  svg.append(ticks, svgEl('circle', { class: 'trk', cx: 66, cy: 66, r: 48 }), svgEl('circle', { class: 'val', cx: 66, cy: 66, r: 48 }), head);
  const fmtMid = (n) => (over ? `+${fmtInt(n)}` : fmtInt(n));
  const mid = h('b', { class: 'num' }, fmtMid(Math.abs(left)));
  g.append(svg, h('div', { class: 'mid' }, mid, h('span', null, 'kcal', h('br'), over ? 'in più' : 'rimaste')));
  const eatenB = h('b', { class: 'num' }, fmtInt(e));
  const targetB = h('b', { class: 'num' }, fmtInt(target));
  wrap.append(h('div', { class: 'gauge-row' },
    h('div', { class: 'side side-l' }, h('span', { class: 'sic' }, icon('fork')), eatenB, h('span', null, 'mangiate')),
    g,
    h('div', { class: 'side side-r' }, h('span', { class: 'sic' }, icon('target')), targetB, h('span', null, 'il tuo limite'))));
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', `${fmtInt(e)} kcal mangiate su ${fmtInt(target)}: ${over ? `${fmtInt(-left)} in più` : `ne restano ${fmtInt(left)}`}`);
  if (full) {
    countUp(mid, Math.abs(left), 550, fmtMid);
    countUp(eatenB, e, 1050);
    countUp(targetB, target, 1150);
  }
  return wrap;
}

// Category tiles in a horizontal strip. options: [{ value, label, icon }]
export function tiles(options, value, onChange, { label } = {}) {
  const el = h('div', { class: 'tiles', role: 'group', 'aria-label': label });
  const buttons = options.map((o) => {
    const b = h('button', { type: 'button', class: 'tile', 'data-value': o.value, 'aria-pressed': String(o.value === value) }, o.icon ? icon(o.icon) : null, o.label);
    b.addEventListener('click', () => {
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
      onChange(o.value);
    });
    return b;
  });
  el.append(...buttons);
  return el;
}

export const GOAL_TILES = [
  { value: 'lose', icon: 'down', label: ['Perdere', 'peso'] },
  { value: 'maintain', icon: 'equal', label: ['Mantenere', 'il peso'] },
  { value: 'gain', icon: 'trend', label: ['Prendere', 'peso'] },
];

// The three goal tiles: lose, maintain, gain.
export function goalTiles(value, onChange) {
  const el = h('div', { class: 'gtiles stag', role: 'radiogroup', 'aria-label': 'Obiettivo' });
  const buttons = GOAL_TILES.map((o) => {
    const b = h('button', { type: 'button', class: 'gtile', role: 'radio', 'aria-checked': String(o.value === value), 'aria-pressed': String(o.value === value), 'data-goal': o.value },
      h('span', { class: 'gi' }, icon(o.icon)), o.label[0], h('br'), o.label[1]);
    b.addEventListener('click', () => {
      for (const x of buttons) { x.setAttribute('aria-pressed', String(x === b)); x.setAttribute('aria-checked', String(x === b)); }
      onChange(o.value);
    });
    return b;
  });
  el.append(...buttons);
  return el;
}

// A small line chart. series: [{ points: [{x, y}], color }]; refLines: [{ y, color, label }];
// xLabels: [{ x, label }]. x and y are plain numbers (e.g. days and kg).
export function lineChart({ series = [], refLines = [], xLabels = [], height = 150, yFmt = fmtInt, label }) {
  const W = 320;
  const H = height;
  const pad = { l: 30, r: 10, t: 10, b: xLabels.length ? 20 : 8 };
  const pts = series.flatMap((s) => s.points);
  const svg = svgEl('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label || '' });
  if (!pts.length) return svg;
  const ys = [...pts.map((p) => p.y), ...refLines.map((r) => r.y)];
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
  const span = y1 - y0;
  y0 -= span * 0.12;
  y1 += span * 0.12;
  const xs = pts.map((p) => p.x);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x1 === x0) { x0 -= 1; x1 += 1; }
  const X = (x) => pad.l + ((x - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const Y = (y) => pad.t + (1 - (y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  for (let i = 0; i <= 2; i++) {
    const v = y0 + ((y1 - y0) * i) / 2;
    svg.append(svgEl('line', { class: 'grid', x1: pad.l, x2: W - pad.r, y1: Y(v), y2: Y(v) }));
    const t = svgEl('text', { x: pad.l - 6, y: Y(v) + 3, 'text-anchor': 'end' });
    t.textContent = yFmt(v);
    svg.append(t);
  }
  for (const r of refLines) {
    svg.append(svgEl('line', { class: 'ref', x1: pad.l, x2: W - pad.r, y1: Y(r.y), y2: Y(r.y), stroke: r.color }));
    if (r.label) {
      const t = svgEl('text', { x: W - pad.r, y: Y(r.y) - 4, 'text-anchor': 'end', fill: r.color });
      t.textContent = r.label;
      svg.append(t);
    }
  }
  for (const xl of xLabels) {
    const t = svgEl('text', { x: X(xl.x), y: H - 4, 'text-anchor': 'middle' });
    t.textContent = xl.label;
    svg.append(t);
  }
  for (const s of series) {
    const p = [...s.points].sort((a, b) => a.x - b.x);
    if (!p.length) continue;
    let len = 0;
    for (let i = 1; i < p.length; i++) len += Math.hypot(X(p[i].x) - X(p[i - 1].x), Y(p[i].y) - Y(p[i - 1].y));
    if (p.length > 1) {
      const line = svgEl('polyline', { class: 'ln', points: p.map((q) => `${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join(' '), stroke: s.color });
      line.style.setProperty('--len', Math.ceil(len + 2));
      svg.append(line);
    }
    const last = p[p.length - 1];
    svg.append(svgEl('circle', { class: 'pt', cx: X(last.x), cy: Y(last.y), r: 4.5, fill: s.color }));
  }
  return svg;
}
