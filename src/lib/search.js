// Site-wide search: pages, tabs, the 108 data series and recent headlines. Opens with Ctrl+K or "/".
import { h } from './ui.js';
import { load } from './data.js';
import { GLOSSARY } from './glossary.js';

let index = null, overlay = null;

async function buildIndex(modules) {
  const out = [];
  const metas = await Promise.all(modules.map((m) => m.load().then((x) => x.meta).catch(() => null)));
  modules.forEach((m, i) => {
    const meta = metas[i];
    out.push({ kind: 'Page', title: m.label, sub: meta?.sub || '', href: `#/${m.id}` });
    if (meta?.tabs?.length > 1) for (const [id, label] of meta.tabs) out.push({ kind: m.label, title: label, sub: '', href: `#/${m.id}/${id}` });
  });
  out.push({ kind: 'Page', title: 'Disclaimer, privacy and data terms', sub: 'Legal', href: '#/legal' });
  for (const [t, a, d] of GLOSSARY) out.push({ kind: 'Term', title: t, sub: d.slice(0, 90) + (d.length > 90 ? '…' : ''), href: `#/about/glossary?q=${encodeURIComponent(t.split(' (')[0])}` });
  try {
    const uni = await load('portal/universe');
    for (const u of uni.series) {
      out.push({ kind: 'Series', title: `${u.t} · ${u.n}`, sub: `${u.s} · volatility models`, href: `#/data/vol?t=${encodeURIComponent(u.t)}` });
      out.push({ kind: 'Series', title: `${u.t} prices and returns`, sub: 'Download CSV or JSON', href: `#/data/builder?t=${encodeURIComponent(u.t)}`, hidden: true });
    }
    for (const u of uni.series) if (u.t !== 'USDINR') out.push({ kind: 'Quote', title: `${u.t} quote`, sub: `${u.n} · price, ratios, peers, news, options`, href: `#/stock/quote?s=${encodeURIComponent(u.t)}`, hidden: true });
    for (const u of uni.series) if (u.t !== 'USDINR') out.push({ kind: 'Chart', title: `Chart ${u.t}`, sub: `${u.n} · technical chart and rule check`, href: `#/tech/chart?s=${encodeURIComponent(u.t)}`, hidden: true });
    for (const u of uni.series) if (u.g !== 'Index' && u.t !== 'USDINR') out.push({ kind: 'Trade', title: `Trade ${u.t}`, sub: `${u.n} · paper trading, India`, href: `#/paper/trade?m=in&s=${encodeURIComponent(u.t)}`, hidden: true });
  } catch (e) { /* portal data missing */ }
  try {
    const us = await load('us/index');
    for (const r of us.rows) out.push({ kind: 'US stock', title: `${r.t} · ${r.n}`, sub: `${r.s} · paper trading, US`, href: `#/paper/trade?m=us&s=${encodeURIComponent(r.t)}` });
  } catch (e) { /* US data missing */ }
  try {
    const news = await load('news');
    for (const it of news.items.slice().sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 400)) {
      out.push({ kind: 'News', title: it.title, sub: `${it.source} · ${String(it.time).slice(0, 10)}`, href: `#/news/feed?q=${encodeURIComponent(it.title.slice(0, 60))}` });
    }
  } catch (e) { /* news missing */ }
  for (const x of out) x.hay = (x.title + ' ' + x.sub + ' ' + x.kind).toLowerCase();
  return out;
}

function score(x, words) {
  let s = 0;
  for (const w of words) {
    const i = x.hay.indexOf(w);
    if (i < 0) return -1;
    s += i === 0 ? 3 : x.hay.includes(' ' + w) ? 2 : 1;
  }
  return s + (x.kind === 'Page' ? 2 : x.kind === 'Series' ? 1 : 0);
}

export function openSearch(modules) {
  if (overlay) { overlay.querySelector('input').focus(); return; }
  const input = h('input', { type: 'search', placeholder: 'Search pages, stocks, indices, headlines…', 'aria-label': 'Search FinZoid', autocomplete: 'off' });
  const list = h('div', { class: 'sx-list', role: 'listbox' });
  const hint = h('div', { class: 'sx-hint' }, '↑ ↓ to move · Enter to open · Esc to close');
  const box = h('div', { class: 'sx-box', role: 'dialog', 'aria-label': 'Search' }, input, list, hint);
  overlay = h('div', { class: 'sx-overlay', onclick: (e) => { if (e.target === overlay) close(); } }, box);
  document.body.append(overlay);
  input.focus();
  let shown = [], sel = 0;
  const close = () => { overlay?.remove(); overlay = null; };
  const go = (x) => { if (!x) return; close(); location.hash = x.href; };
  const paint = () => {
    list.innerHTML = '';
    if (!index) { list.append(h('div', { class: 'sx-empty' }, 'Loading the search index…')); return; }
    const q = input.value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    shown = words.length
      ? index.map((x) => [score(x, words), x]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, x]) => x)
      : index.filter((x) => x.kind === 'Page');
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    if (!shown.length) list.append(h('div', { class: 'sx-empty' }, 'Nothing found. Try a ticker such as INFY, or a word such as repo.'));
    shown.forEach((x, i) => list.append(h('a', { class: 'sx-item' + (i === sel ? ' on' : ''), href: x.href, onclick: (e) => { e.preventDefault(); go(x); } },
      h('span', { class: 'sx-k' }, x.kind), h('span', { class: 'sx-t' }, x.title), x.sub ? h('span', { class: 'sx-s' }, x.sub) : null)));
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { sel = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); paint(); e.preventDefault(); }
    else if (e.key === 'Enter') go(shown[sel]);
  });
  paint();
  if (!index) buildIndex(modules).then((ix) => { index = ix; if (overlay) paint(); });
}
