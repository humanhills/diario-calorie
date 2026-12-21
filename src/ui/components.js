// Small DOM helpers and shared components.
import { parseNumber, fmtNum, fmtInt } from '../lib/format.js';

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
export function segmented(options, current, onChange, { small = false, label } = {}) {
  const el = h('div', { class: small ? 'seg small' : 'seg', role: 'group', 'aria-label': label });
  const buttons = options.map((o) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(o.value === current) }, o.label);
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
