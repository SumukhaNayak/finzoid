// Site-wide search: pages, tabs, the 108 data series and recent headlines. Opens with Ctrl+K or "/".
import { h } from './ui.js';
import { load } from './data.js';
import { GLOSSARY } from './glossary.js';
import { GUIDES } from './guides.js';

let index = null, overlay = null;
// shown before anything is typed: common things to do
const START = ['#/stock/quote', '#/plab/build', '#/paper/trade', '#/today/brief', '#/plan/loans', '#/plab/goal', '#/options/builder', '#/news/feed'];

async function buildIndex() {
  const out = [];
  const { ITEMS, LOAD, tabsOf } = await import('../nav.js');
  const items = ITEMS.filter((m) => !m.hidden);
  const metas = await Promise.all(items.map((m) => (m.tabs ? Promise.resolve(null) : LOAD[m.mod]().then((x) => x.meta).catch(() => null))));
  items.forEach((m, i) => {
    out.push({ kind: m.section?.label || 'Page', page: true, title: m.label, sub: m.sub || '', href: `#/${m.id}` });
    const tabs = tabsOf(m, metas[i]);
    if (tabs.length > 1) for (const t of tabs) out.push({ kind: m.label, title: t.label, sub: t.group && t.group !== t.label ? t.group : '', href: `#/${m.id}/${t.id}` });
  });
  // questions the tools answer, so a search for what you want to do finds the right tab
  items.forEach((m, i) => {
    const tabs = tabsOf(m, metas[i]);
    for (const t of tabs) {
      const g = GUIDES[`${m.id}/${t.id}`] || (tabs.length === 1 ? GUIDES[m.id] : null);
      if (g && m.id) out.push({ kind: 'Do', act: m.section?.id === 'research' ? 1.1 : 1.8, title: g.q, sub: tabs.length > 1 ? `${m.label} → ${t.label}` : m.label, href: `#/${m.id}${tabs.length > 1 ? '/' + t.id : ''}` });
    }
  });
  out.push({ kind: 'Page', title: 'All tools', sub: 'Every tool and the question it answers', href: '#/tools' });
  out.push({ kind: 'Page', title: 'Disclaimer, privacy and data terms', sub: 'Legal', href: '#/legal' });
  for (const [t, a, d] of GLOSSARY) out.push({ kind: 'Term', title: t, sub: d.slice(0, 90) + (d.length > 90 ? '…' : ''), href: `#/about/glossary?q=${encodeURIComponent(t.split(' (')[0])}` });
  try {
    const uni = await load('portal/universe');
    for (const u of uni.series) {
      if (u.t !== 'USDINR') out.push({ kind: u.g === 'Index' ? 'Index' : u.g === 'ETF' ? 'ETF' : 'Stock', main: true, title: `${u.t} · ${u.n}`, sub: `${u.s} · price, chart, ratios, news, options`, href: `#/stock/quote?s=${encodeURIComponent(u.t)}` });
      out.push({ kind: 'Data', title: `${u.t} volatility models`, sub: `${u.n} · seven volatility estimates`, href: `#/data/vol?t=${encodeURIComponent(u.t)}`, hidden: true });
      out.push({ kind: 'Series', title: `${u.t} prices and returns`, sub: 'Download CSV or JSON', href: `#/data/builder?t=${encodeURIComponent(u.t)}`, hidden: true });
    }
    for (const u of uni.series) if (u.t !== 'USDINR') out.push({ kind: 'Chart', title: `Chart ${u.t}`, sub: `${u.n} · technical chart and rule check`, href: `#/tech/chart?s=${encodeURIComponent(u.t)}`, hidden: true });
    for (const u of uni.series) if (u.g !== 'Index' && u.t !== 'USDINR') out.push({ kind: 'Trade', title: `Trade ${u.t}`, sub: `${u.n} · paper trading, India`, href: `#/paper/trade?m=in&s=${encodeURIComponent(u.t)}`, hidden: true });
  } catch (e) { /* portal data missing */ }
  try {
    const mf = await load('insights/mf/index');
    for (const f of mf.funds) out.push({ kind: 'Mutual fund', main: true, title: f.name.replace(/ - Direct Plan - Growth Option| - Direct Plan - Growth| Direct Growth| - Direct - Growth/i, ''), sub: `${f.cat} · ${f.house} · returns, risk, rolling returns`, href: `#/data/mf?f=${f.code}` });
  } catch (e) { /* fund data missing */ }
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

const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole words count more than parts of words, and the title more than the description,
// so "emi" finds the EMI question before "emissions".
function score(x, words) {
  let s = 0;
  const t = (x.tl ||= String(x.title || '').toLowerCase());
  for (const w of words) {
    if (!x.hay.includes(w)) return -1;
    const whole = new RegExp('(^|[^a-z0-9])' + esc(w) + '(e?s)?($|[^a-z0-9])'), start = new RegExp('(^|[^a-z0-9])' + esc(w));
    s += whole.test(t) ? 7 : start.test(t) ? 4 : whole.test(x.hay) ? 3.5 : start.test(x.hay) ? 2 : 0.5;
    if (t.startsWith(w)) s += 1;
  }
  return s + (x.page ? 2 : x.act ? x.act : x.main ? 1.5 : 0);
}

export function openSearch(modules) {
  if (overlay) { overlay.querySelector('input').focus(); return; }
  const input = h('input', { type: 'search', placeholder: 'A stock, a fund, a term, or what you want to do (for example EMI)', 'aria-label': 'Search FinZoid', autocomplete: 'off' });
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
      : [...START.map((href) => index.find((x) => x.act && x.href === href)).filter(Boolean), ...index.filter((x) => x.kind === 'Page')];
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    if (!shown.length) list.append(h('div', { class: 'sx-empty' }, 'Nothing found. Try a ticker such as INFY, or a word such as repo.'));
    if (!words.length) list.append(h('div', { class: 'sx-g' }, 'Things you can do'));
    shown.forEach((x, i) => list.append(!words.length && x.kind === 'Page' && shown[i - 1]?.kind !== 'Page' ? h('div', { class: 'sx-g' }, 'Pages') : '', h('a', { class: 'sx-item' + (i === sel ? ' on' : ''), href: x.href, onclick: (e) => { e.preventDefault(); go(x); } },
      h('span', { class: 'sx-k' }, x.kind === 'Do' ? 'Question' : x.kind), h('span', { class: 'sx-t' }, x.title), x.sub ? h('span', { class: 'sx-s' }, x.sub) : null)));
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
  if (!index) buildIndex().then((ix) => { index = ix; if (overlay) paint(); });
}

// The same index and ranking, for the help panel.
export async function searchIndex() { if (!index) index = await buildIndex(); return index; }
export function rankIndex(ix, q, n = 8) {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  return ix.map((x) => [score(x, words), x]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).slice(0, n).map(([s, x]) => ({ ...x, s }));
}
