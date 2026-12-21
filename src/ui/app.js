// Boot, router, tab bar, sheets and toasts.
import { createStore } from '../lib/store.js';
import { h, icon } from './components.js';

export const store = createStore();

// Tabs in the nav, then the screens reached from Oggi's header (calendar and profile).
export const TABS_NAV = ['oggi', 'piano', 'alimenti', 'salute'];
const TABS = [...TABS_NAV, 'storico', 'profilo'];
// Each tab's module is loaded on first use. Every module exports render(root, params).
const VIEWS = {
  oggi: () => import('./today.js'),
  piano: () => import('./plan.js'),
  alimenti: () => import('./foods.js'),
  salute: () => import('./health.js'),
  storico: () => import('./history.js'),
  profilo: () => import('./profile.js'),
  progressi: () => import('./progress.js'),
};
// Sub-pages with their own module.
const viewFor = (tab, params) => (tab === 'profilo' && params === 'progressi' ? 'progressi' : tab);

const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const sheets = document.getElementById('sheets');
let renderToken = 0;
let lastRoute = null;

// Where the new screen comes from: further right in the nav (or deeper in a tab) slides in from the right.
function enterClass(from, to) {
  if (!from) return 'view-enter';
  if (from.tab === to.tab && from.params === to.params) return null;
  const i = TABS.indexOf(to.tab) - TABS.indexOf(from.tab);
  if (i) return i > 0 ? 'view-enter-right' : 'view-enter-left';
  return (to.params || '').length >= (from.params || '').length ? 'view-enter-right' : 'view-enter-left';
}

export function navigate(tab, params) {
  const hash = `#/${tab}${params ? `/${params}` : ''}`;
  if (location.hash === hash) render();
  else location.hash = hash;
}

export function currentRoute() {
  const [, tab = 'oggi', ...rest] = location.hash.replace(/^#/, '').split('/');
  return { tab: TABS.includes(tab) ? tab : 'oggi', params: rest.join('/') || null };
}

// Re-render the current screen, keeping the scroll position.
export function rerender() {
  const y = window.scrollY;
  return render({ keepSheets: true }).then(() => window.scrollTo(0, y));
}

async function render({ keepSheets = false } = {}) {
  const token = ++renderToken;
  if (!keepSheets) closeAllSheets();
  const profileMod = await import('./profile.js');
  if (token !== renderToken) return;
  if (!store.state.profile) {
    tabbar.hidden = true;
    view.classList.add('no-tabs');
    view.replaceChildren();
    profileMod.renderOnboarding(view);
    return;
  }
  const { tab, params } = currentRoute();
  tabbar.hidden = false;
  view.classList.remove('no-tabs');
  for (const a of tabbar.querySelectorAll('.tab')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  let mod;
  try {
    mod = await VIEWS[viewFor(tab, params)]();
  } catch (err) {
    console.error(err);
    mod = null;
  }
  if (token !== renderToken) return;
  view.replaceChildren();
  const route = { tab, params };
  const enter = keepSheets ? null : enterClass(lastRoute, route);
  lastRoute = route;
  view.classList.remove('view-enter', 'view-enter-right', 'view-enter-left', 'has-hero');
  if (enter) {
    void view.offsetWidth;
    view.classList.add(enter);
  }
  if (!mod) {
    view.append(h('p', { class: 'lede', style: { padding: '40px 4px' } }, 'Questa sezione non si è caricata. Controlla la connessione e riapri l\u2019app.'));
    return;
  }
  mod.render(view, params);
}

// Apply a change to the state and save it. Shows the save error, if any.
export function commit(fn) {
  const r = store.update(fn);
  if (!r.ok) toast(r.error);
  return r;
}

let toastTimer;
export function toast(text, ms = 2800) {
  const box = document.getElementById('toast');
  box.replaceChildren(h('div', null, text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.replaceChildren(), ms);
}

// openSheet((sheet, close) => { fill sheet.head/body/foot }, { dark }) -> close()
export function openSheet(renderFn, { dark = false, label } = {}) {
  const sheet = h('div', { class: dark ? 'sheet dark' : 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': label || '' });
  const wrap = h('div', { class: 'sheet-wrap' }, sheet);
  const opener = document.activeElement;
  let closed = false;
  const onClose = [];
  function close() {
    if (closed) return;
    closed = true;
    for (const fn of onClose) { try { fn(); } catch { /* ignore */ } }
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    if (!sheets.children.length) document.body.style.overflow = '';
    if (opener && document.contains(opener)) opener.focus?.({ preventScroll: true });
  }
  close.onClose = (fn) => onClose.push(fn);
  function onKey(e) {
    if (e.key === 'Escape' && sheets.lastElementChild === wrap) close();
  }
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  sheets.append(wrap);
  document.body.style.overflow = 'hidden';
  renderFn(sheet, close);
  requestAnimationFrame(() => {
    const first = sheet.querySelector('[autofocus]') || sheet.querySelector('h2');
    if (first) { if (!first.hasAttribute('tabindex') && first.tagName === 'H2') first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
  });
  return close;
}

// Standard sheet layout: header with title and close button, scrolling body, optional footer.
export function sheetLayout(sheet, close, title, { back } = {}) {
  const head = h('div', { class: 'sheet-head' },
    h('h2', null, title),
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': back ? 'Indietro' : 'Chiudi', onclick: back || close },
      icon(back ? 'left' : 'close')));
  const body = h('div', { class: 'sheet-body' });
  const foot = h('div', { class: 'sheet-foot' });
  sheet.append(head, body, foot);
  return { head, body, foot };
}
function closeAllSheets() {
  sheets.replaceChildren();
  document.body.style.overflow = '';
}

// Ask yes/no in a small sheet. Resolves true when confirmed.
export function confirmSheet({ title, text, yes, no = 'Annulla', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet((sheet, close) => {
      sheet.style.height = 'auto';
      const { body, foot } = sheetLayout(sheet, close, title);
      body.append(h('p', { class: 'lede' }, text));
      foot.append(h('div', { class: 'stack' },
        h('button', { class: danger ? 'btn danger' : 'btn', type: 'button', onclick: () => { answered = true; close(); resolve(true); } }, yes),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, no)));
      close.onClose(() => { if (!answered) resolve(false); });
    }, { label: title });
  });
}

window.addEventListener('hashchange', () => render());
// The big add button in the middle of the nav: choose how to add a food.
document.getElementById('add-fab').addEventListener('click', async () => {
  const { dayKey } = await import('../lib/format.js');
  const { openAddChoice } = await import('./add.js');
  openAddChoice({ day: dayKey() });
});
// Ask the browser to keep the data even when space is low (best effort).
navigator.storage?.persist?.().catch(() => {});
render();

// Offline support: the service worker keeps a copy of the app on the phone.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
