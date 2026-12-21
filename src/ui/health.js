// "Salute": blood pressure and lab reports.
import { h, topbar } from './components.js';

export function render(root) {
  root.append(topbar('Salute', { left: true }), h('p', { class: 'lede' }, 'Pressione e analisi.'));
}
