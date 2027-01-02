// All tools: every page with the question it answers, what you give it, what you get back, and its tabs.
import { h } from '../lib/ui.js';
import { icon } from '../lib/icons.js';
import { SECTIONS, ASK, GIVES, LOAD, tabsOf } from '../nav.js';
import { GUIDES } from '../lib/guides.js';

export const meta = { title: 'All tools', tabs: [['all', 'All tools']] };

export async function render(root) {
  const secs = SECTIONS.filter((s) => s.label);
  const metas = await Promise.all(secs.flatMap((s) => s.items).map((m) => (m.tabs ? null : LOAD[m.mod]().then((x) => x.meta).catch(() => null))));
  let k = 0;
  const cards = [];
  for (const s of secs) for (const m of s.items) {
    const tabs = tabsOf(m, metas[k++]);
    const gv = GIVES[m.id];
    const qs = tabs.map((t) => GUIDES[`${m.id}/${t.id}`]?.q).filter(Boolean);
    const card = h('article', { class: 'tl-c', 'data-sec': s.id },
      h('a', { class: 'tl-top', href: `#/${m.id}` }, h('span', { class: 'ic' }, icon(m.icon)), h('span', {}, h('b', {}, m.label), h('span', { class: 'q' }, ASK[m.id] || ''))),
      gv ? h('dl', { class: 'tl-io' }, h('dt', {}, 'You give'), h('dd', {}, gv[0]), h('dt', {}, 'You get'), h('dd', {}, gv[1])) : null,
      tabs.length > 1 ? h('div', { class: 'tl-tabs' }, ...tabs.map((t) => h('a', { href: `#/${m.id}/${t.id}`, title: GUIDES[`${m.id}/${t.id}`]?.q || '' }, t.label))) : null);
    card._hay = [m.label, m.sub, ASK[m.id], gv ? gv.join(' ') : '', ...tabs.map((t) => t.label), ...qs].join(' ').toLowerCase();
    cards.push(card);
  }
  let sec = 'all';
  const input = h('input', { type: 'search', placeholder: 'What do you want to do? For example: EMI, options, my portfolio risk', 'aria-label': 'Find a tool' });
  const chips = h('div', { class: 'seg' }, ...[['all', 'All'], ...secs.map((s) => [s.id, s.label])].map(([id, label]) => {
    const b = h('button', { type: 'button', class: id === sec ? 'on' : '' }, label);
    b.addEventListener('click', () => { sec = id; chips.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); filter(); });
    return b;
  }));
  const grid = h('div', { class: 'tl-g' }, ...cards);
  const none = h('p', { class: 'muted', style: { display: 'none' } }, 'No tool matches. Try a shorter word, or search for a stock with the box at the top.');
  const filter = () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    for (const c of cards) {
      const ok = (sec === 'all' || c.dataset.sec === sec) && words.every((w) => c._hay.includes(w));
      c.style.display = ok ? '' : 'none';
      if (ok) n++;
    }
    none.style.display = n ? 'none' : '';
  };
  input.addEventListener('input', filter);
  root.append(h('div', { class: 'tl-bar' }, h('div', { class: 'tl-find' }, icon('search'), input), chips), grid, none);
}
