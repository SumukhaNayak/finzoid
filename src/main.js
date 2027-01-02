import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/400.css';
import './styles.css';
import { h } from './lib/ui.js';
import { purgeAll } from './lib/chart.js';
import { wireExternalLinks } from './lib/native.js';
import { checkUpdate } from './lib/appupdate.js';
import { installButton } from './lib/install.js';
import { gateStart, gateCheck, gated, showGate, hideGate } from './lib/gate.js';
import { who, avatar, refreshUser } from './lib/profile.js';
import { openSearch } from './lib/search.js';
import { helpButton, openHelp, closeHelp } from './lib/helper.js';
import { addRecent } from './lib/store.js';
import { icon } from './lib/icons.js';
import { guideFor } from './lib/guides.js';
import { linkTerms, wireTerms, hidePop } from './lib/terms.js';
import { SECTIONS, ITEMS, LOAD, ALIAS, ASK, findItem, tabsOf } from './nav.js';
// read before the first page saves anything: has this browser used FinZoid before?
const WAS_HERE = (() => { try { return !!(localStorage.getItem('finzoid-visited') || localStorage.getItem('finzoid-me')); } catch (e) { return false; } })();

export const MODULES = ITEMS; // kept for code that still imports it

const top = document.getElementById('top');
const view = document.getElementById('view');
const MENU = SECTIONS.filter((s) => s.label);

// ------------------------------------------------------------------ the top bar and its menus
function megaItems(sec, here) {
  return h('div', { class: 'mega-g' }, ...sec.items.map((m) => h('a', { class: 'mega-i' + (m.id === here ? ' here' : ''), href: `#/${m.id}`, 'data-id': m.id },
    h('span', { class: 'ic' }, icon(m.icon)), h('b', {}, m.label), h('span', {}, ASK[m.id] || ''))));
}
function closeMenus() { document.querySelectorAll('.tb-m.open').forEach((x) => x.classList.remove('open')); }
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('skn-theme', t); } catch (e) { /* private mode */ }
  document.querySelectorAll('.tb-theme, .sheet-theme').forEach(paintThemeBtn);
  route(true);
}
function paintThemeBtn(b) {
  const light = document.documentElement.dataset.theme === 'light';
  b.innerHTML = '';
  b.append(icon(light ? 'moon' : 'sun'));
  if (b.classList.contains('sheet-theme')) b.append(h('span', {}, light ? 'Dark theme' : 'Light theme'));
  b.title = light ? 'Switch to the dark theme' : 'Switch to the light theme';
}
function themeBtn(cls) {
  const b = h('button', { type: 'button', class: cls, onclick: () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light') });
  paintThemeBtn(b);
  return b;
}
function paintMe() {
  const w = who();
  document.querySelectorAll('.tb-me').forEach((el) => { el.innerHTML = ''; el.append(avatar(w, 32)); el.title = w.signedIn ? (w.name || 'Your profile') : 'Sign in'; });
}
window.addEventListener('finzoid-me', paintMe);
window.addEventListener('finzoid-user', paintMe);

function openSheet() { document.body.classList.add('sheet-open'); }
function closeSheet() { document.body.classList.remove('sheet-open'); }

function buildTop() {
  const menus = h('nav', { class: 'tb-menus', 'aria-label': 'Main' }, ...MENU.map((sec) => {
    const m = h('div', { class: 'tb-m', 'data-sec': sec.id });
    const btn = h('button', { type: 'button', class: 'tb-mb', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, sec.label, icon('chev'));
    const panel = h('div', { class: 'mega', role: 'menu' },
      h('div', { class: 'mega-h' }, h('span', {}, `${sec.label}: ${sec.items.length} tools`), h('a', { href: '#/tools' }, 'All tools →')),
      megaItems(sec, null));
    btn.addEventListener('click', (e) => { e.stopPropagation(); const was = m.classList.contains('open'); closeMenus(); if (!was) { m.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); } });
    // a mouse can open the menu by resting on it
    let t = null;
    m.addEventListener('mouseenter', () => { if (!matchMedia('(hover: hover)').matches) return; clearTimeout(t); t = setTimeout(() => { closeMenus(); m.classList.add('open'); }, 120); });
    m.addEventListener('mouseleave', () => { clearTimeout(t); t = setTimeout(() => m.classList.remove('open'), 220); });
    panel.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenus(); });
    m.append(btn, panel);
    return m;
  }));
  const pill = h('a', { class: 'tb-pill', href: '#/today', id: 'mpill' }, h('span', { class: 'dot' }), h('span', {}, 'NIFTY 50'));
  top.append(h('div', { class: 'tb' },
    h('button', { type: 'button', class: 'tb-ic tb-menu-btn', 'aria-label': 'Open the menu', onclick: openSheet }, icon('menu')),
    h('a', { class: 'tb-brand', href: '#/', 'aria-label': 'FinZoid by Sumukha, home' },
      h('img', { class: 'brand-logo dark', src: './brand/logo-horizontal-dark.svg', alt: 'FinZoid by Sumukha', width: 147, height: 38 }),
      h('img', { class: 'brand-logo light', src: './brand/logo-horizontal-light.svg', alt: 'FinZoid by Sumukha', width: 147, height: 38 })),
    menus,
    h('button', { type: 'button', class: 'tb-search', onclick: () => openSearch(), title: 'Search (Ctrl K)' }, icon('search'), h('span', {}, 'Search a stock, or what you want to do'), h('kbd', {}, '/')),
    pill,
    h('button', { type: 'button', class: 'tb-ic tb-sx', 'aria-label': 'Search', onclick: () => openSearch(), style: { display: 'none' } }, icon('search')),
    themeBtn('tb-ic tb-theme'),
    h('a', { class: 'tb-me', href: '#/profile', 'aria-label': 'Your profile' })));
  document.addEventListener('click', (e) => { if (!e.target.closest('.tb-m')) closeMenus(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenus(); closeSheet(); } });

  // the phone menu: every page with its question, the market status, theme and install
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Menu' },
    h('div', { class: 'sheet-top' }, h('a', { href: '#/', onclick: closeSheet }, h('img', { class: 'brand-logo dark', src: './brand/logo-horizontal-dark.svg', alt: 'FinZoid', width: 124, height: 32 }), h('img', { class: 'brand-logo light', src: './brand/logo-horizontal-light.svg', alt: 'FinZoid', width: 124, height: 32 })),
      h('button', { type: 'button', class: 'tb-ic', 'aria-label': 'Close the menu', onclick: closeSheet }, icon('close'))),
    h('button', { type: 'button', class: 'tb-search sheet-search', style: { display: 'flex' }, onclick: () => { closeSheet(); openSearch(); } }, icon('search'), h('span', {}, 'Search a stock, or what you want to do')),
    h('div', { class: 'sheet-status', id: 'sstatus' }),
    h('a', { class: 'mega-i', href: '#/', onclick: closeSheet, style: { marginTop: '6px' } }, h('span', { class: 'ic' }, icon('home')), h('b', {}, 'Home'), h('span', {}, ASK[''])),
    ...MENU.map((sec) => h('div', { class: 'sheet-sec' }, h('h4', {}, sec.label), megaItems(sec, null))),
    h('div', { class: 'sheet-foot' }, themeBtn('btn sheet-theme'), installButton('btn'), h('a', { class: 'btn', href: '#/tools', onclick: closeSheet }, icon('grid'), 'All tools')));
  sheet.addEventListener('click', (e) => { if (e.target.closest('a')) closeSheet(); });
  document.body.append(sheet, helpButton(),
    h('nav', { class: 'bnav', 'aria-label': 'Main pages' }, ...[['', 'Home', 'home'], ['today', 'Market', 'today'], ['stock', 'Stocks', 'stock'], ['plab', 'Portfolio', 'plab'], ['paper', 'Trade', 'paper']].map(([id, l, ic]) =>
      h('a', { href: `#/${id}`, 'data-id': id }, icon(ic), h('span', {}, l)))));
  paintMe();
}

// which menu and item are active
function markHere(m) {
  document.querySelectorAll('.tb-mb').forEach((b) => b.classList.toggle('here', b.parentElement.dataset.sec === m.section?.id));
  document.querySelectorAll('.mega-i').forEach((a) => a.classList.toggle('here', a.dataset.id === m.id));
  document.querySelectorAll('.bnav a').forEach((a) => a.classList.toggle('active', a.dataset.id === m.id));
}

// ------------------------------------------------------------------ the guide strip
const GKEY = 'finzoid-guides';
const gState = () => { try { return JSON.parse(localStorage.getItem(GKEY) || '{}'); } catch (e) { return {}; } };
const gSave = (s) => { try { localStorage.setItem(GKEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
let curWalk = null;
const TARGET = {
  in: '.controls, .ctl, .seg, .wl-bar, .plab-presets, .pt-ticket, input[type="search"], input[type="text"], select, textarea',
  go: '.btn.primary, .pt-go, .lab-b .btn',
  out: '.kpis, .sd-head, .chart, .an-stand',
  tbl: '.tbl-wrap',
};
function guideEl(key, G, root) {
  const box = h('div');
  const paint = () => {
    box.innerHTML = '';
    const st = gState();
    if (st.off || (st.closed || {})[key]) {
      box.append(h('button', { type: 'button', class: 'guide-open', onclick: () => { const s = gState(); s.off = false; if (s.closed) delete s.closed[key]; gSave(s); paint(); } },
        h('i', {}, '?'), 'How to use this page'));
      return;
    }
    const steps = h('ol', { class: 'guide-steps' }, ...G.steps.map(([k, text]) => {
      const li = h('li', { 'data-k': k || '' }, h('span', {}, text));
      return li;
    }));
    box.append(h('section', { class: 'guide', 'aria-label': 'How to use this page' },
      h('div', { class: 'guide-in' },
        h('div', { class: 'guide-l' }, h('div', { class: 'guide-k' }, 'How to use this page'), h('p', { class: 'guide-q' }, G.q),
          G.read ? h('details', { class: 'guide-read', open: window.innerWidth > 860 }, h('summary', {}, 'What the numbers mean'), h('p', {}, G.read)) : null),
        steps,
        h('div', { class: 'guide-b' },
          h('button', { type: 'button', class: 'guide-x walk', onclick: () => walkPage() }, 'Walk me through'),
          h('button', { type: 'button', class: 'guide-x', onclick: () => { const s = gState(); s.closed = { ...(s.closed || {}), [key]: 1 }; gSave(s); paint(); } }, 'Got it')))));
    markSteps(box, root);
  };
  box.repaint = paint;
  paint();
  return box;
}
// Steps whose part of the page exists can be clicked to scroll to it.
function markSteps(box, root) {
  box.querySelectorAll('.guide-steps li').forEach((li) => {
    const sel = TARGET[li.dataset.k];
    const el = sel && root.querySelector(sel);
    if (!el || li.classList.contains('go')) return;
    li.classList.add('go');
    li.querySelector('span').append(h('span', { class: 'show' }, 'Show me'));
    li.addEventListener('click', () => {
      const t = root.querySelector(sel);
      if (!t) return;
      const y = t.getBoundingClientRect().top + window.scrollY - (window.innerHeight * 0.28);
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      t.classList.remove('spot'); void t.offsetWidth; t.classList.add('spot');
      setTimeout(() => t.classList.remove('spot'), 1900);
      const f = t.matches('input, select, textarea') ? t : t.querySelector('input, select');
      if (f && li.dataset.k === 'in') setTimeout(() => f.focus({ preventScroll: true }), 500);
    });
  });
}

// ------------------------------------------------------------------ option buttons that wrap
// A row of options in a box looks broken once it wraps onto two lines, so those rows
// are drawn as separate pills instead.
function fitSegs(root = view) {
  root.querySelectorAll('.seg').forEach((sg) => {
    if (!sg.offsetParent) return;
    sg.classList.remove('many');
    const b = sg.querySelectorAll(':scope > button');
    if (b.length > 1 && b[b.length - 1].offsetTop > b[0].offsetTop + 4) sg.classList.add('many');
  });
}
let segT = null;
const segSoon = () => { clearTimeout(segT); segT = setTimeout(() => fitSegs(), 60); };
new MutationObserver(segSoon).observe(view, { childList: true, subtree: true });
window.addEventListener('resize', segSoon);

// ------------------------------------------------------------------ routing
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  return { mod: parts[0] || '', tab: parts[1] || null, params, query };
}

let current = { key: null, cleanup: null };

let routeSeq = 0;
async function route(force = false) {
  const { mod, tab, params, query } = parseHash();
  // addresses from before the site was reorganised go to the tab's new place
  const old = tab ? `${mod}/${tab}` : mod;
  if (ALIAS[old] !== undefined && !(tab == null && findItem(mod))) {
    location.replace('#/' + ALIAS[old] + (query ? '?' + query : ''));
    return;
  }
  // sign-in page first, when sign-in is required (the legal page stays readable)
  if (gated() && mod !== 'legal') { routeSeq++; showGate(); current.key = ''; document.title = 'Sign in · FinZoid by Sumukha'; return; }
  hideGate();
  // the home page's own tab addresses (#//home) also open the home page
  if (mod && !findItem(mod) && tabsOf(ITEMS[0]).some((x) => x.id === mod)) { location.replace('#/' + (query ? '?' + query : '')); return; }
  const found = findItem(mod);
  const m = found || ITEMS[0];
  const key = `${m.id}/${tab || ''}?${new URLSearchParams(params).toString()}`; // a new symbol in the address is a new page
  if (!force && key === current.key && !params._) return;
  current.key = key;
  markHere(m);
  closeMenus(); closeSheet(); hidePop();
  if (current.cleanup) { try { current.cleanup(); } catch (e) { /* ignore */ } current.cleanup = null; }
  purgeAll(view);
  view.innerHTML = '';
  const seq = ++routeSeq;
  const own = await LOAD[m.mod]();
  if (seq !== routeSeq) return;
  const tabs = tabsOf(m, own.meta);
  const t = tabs.find((x) => x.id === tab) || tabs[0];
  const src = t.src === m.mod ? own : await LOAD[t.src]();
  if (seq !== routeSeq) return; // a newer navigation started while this page's code was loading
  const groups = [...new Set(tabs.map((x) => x.group).filter(Boolean))];
  let tabBar = null;
  if (groups.length) {
    const inG = tabs.filter((x) => x.group === t.group);
    tabBar = h('div', { class: 'tabbar' }, h('div', { class: 'wrap' },
      h('nav', { class: 'tabs', 'aria-label': 'Sections of this page' }, ...groups.map((g) => h('a', { href: `#/${m.id}/${tabs.find((x) => x.group === g).id}`, class: g === t.group ? 'active' : '' }, g))),
      inG.length > 1 ? h('nav', { class: 'subtabs' }, ...inG.map((x) => h('a', { href: `#/${m.id}/${x.id}`, class: x.id === t.id ? 'active' : '' }, x.label))) : null));
  } else if (tabs.length > 1) {
    tabBar = h('div', { class: 'tabbar' }, h('div', { class: 'wrap' }, h('nav', { class: 'tabs', 'aria-label': 'Sections of this page' }, ...tabs.map((x) => h('a', { href: `#/${m.id}/${x.id}`, class: x.id === t.id ? 'active' : '' }, x.label)))));
  }
  const isHome = m.id === '';
  const head = isHome ? null : h('header', { class: 'ph wrap' },
    h('div', { class: 'crumbs' }, h('a', { href: '#/' }, 'Home'), m.section?.label ? h('span', { class: 'sep' }, '›') : null, m.section?.label ? h('span', {}, m.section.label) : null,
      tabs.length > 1 ? h('span', { class: 'sep' }, '›') : null, tabs.length > 1 ? h('a', { href: `#/${m.id}` }, m.label) : null),
    h('div', { class: 'ph-title' }, h('h1', {}, m.label)),
    m.sub ? h('p', { class: 'ph-sub' }, m.sub) : null);
  const content = h('div', { class: 'content wrap' + (isHome ? ' home' : '') });
  const root = h('div', { class: 'mod' });
  const G = isHome ? null : guideFor(m.id, t.id);
  const gbox = G ? guideEl(`${m.id}/${t.id}`, G, root) : null;
  curWalk = G ? { G, root } : null;
  content.append(...(gbox ? [gbox] : []), root);
  const foot = h('footer', { class: 'site-foot' }, h('div', { class: 'wrap' },
    h('div', {}, h('b', {}, 'FinZoid'), ' · Made by ', h('b', {}, 'Sumukha K Nayak')),
    h('div', {}, 'Prices are delayed or end-of-day. For learning and research, not investment advice.'),
    h('div', { class: 'foot-links' },
      h('a', { href: '#/tools' }, 'All tools'),
      h('a', { href: '#/about' }, 'About'),
      h('a', { href: '#/about/glossary' }, 'Glossary'),
      h('a', { href: '#/legal' }, 'Disclaimer and privacy'),
      h('a', { href: 'https://github.com/SumukhaNayak/finzoid/issues', target: '_blank', rel: 'noopener' }, 'Report a problem'),
      h('button', { type: 'button', onclick: () => sharePage(m.label) }, 'Share this page'),
      h('button', { type: 'button', onclick: () => help() }, 'Keyboard shortcuts'),
      isHome ? null : h('button', { type: 'button', onclick: () => { const s = gState(); s.off = false; s.closed = {}; gSave(s); if (gbox) gbox.repaint(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Show all page guides again'))));
  view.append(...(head ? [head] : []), ...(tabBar ? [tabBar] : []), content, foot);
  if (!found && mod) root.append(h('div', { class: 'read' }, h('p', {}, `There is no page called "${mod}". Showing the home page instead. Press Ctrl+K to search.`)));
  if (!isHome) addRecent({ href: `#/${m.id}${tabs.length > 1 ? '/' + t.id : ''}`, title: m.label + (tabs.length > 1 ? ' · ' + t.label : '') });
  document.title = isHome ? 'FinZoid by Sumukha | Indian markets, portfolio and paper trading' : `${tabs.length > 1 ? t.label + ' · ' : ''}${m.label} | FinZoid`;
  window.scrollTo({ top: 0 });
  try {
    current.cleanup = await src.render(root, t.srcTab, params) || null;
  } catch (err) {
    console.error(err);
    root.append(h('div', { class: 'read' }, h('p', {}, 'Something went wrong while building this view: ' + err.message)));
  }
  if (seq !== routeSeq) return;
  // after the page has drawn: point the guide at real controls, and underline glossary terms
  const finish = () => { if (seq !== routeSeq) return; if (gbox) markSteps(gbox, root); const used = linkTerms(gbox || h('div')); linkTerms(root, used); };
  finish();
  setTimeout(finish, 1500);
}

// ------------------------------------------------------------------ market status in the top bar
async function marketPill() {
  const pill = document.getElementById('mpill');
  try {
    const { load } = await import('./lib/data.js');
    const [cal, news, px] = await Promise.all([load('portal/cal').catch(() => null), load('news').catch(() => null), load('portal/px/NIFTY50').catch(() => null)]);
    const nb = news?.built ? new Date(news.built) : null;
    const nt = nb && !isNaN(nb) ? nb.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : null;
    const L = await import('./lib/live.js');
    await L.ready();
    const paint = () => {
      const q = L.quote('NIFTY50'), n = L.nseNote(cal ? cal[cal.length - 1] : null);
      const open = n.state === 'open';
      let p = q?.p, c = q && q.prev ? q.p / q.prev - 1 : null;
      // the same rule as the home page: daily closes, with today's delayed price added while it is newer
      if (px && cal) {
        const all = px.c.map((v, i) => [cal[px.s + i], v]).filter((x) => x[0] && x[1] != null);
        if (q && q.date && q.date > all[all.length - 1][0]) all.push([q.date, q.p]);
        const n1 = all.length - 1;
        if (p == null || (q && q.date === all[n1][0] && !open) || !(q && q.date >= all[n1][0])) { p = all[n1][1]; c = all[n1][1] / all[n1 - 1][1] - 1; }
      }
      const when = open && q ? `delayed, ${L.timeLabel(q.ts, 'in')}` : n.lastText === 'today' ? 'today\'s close' : n.lastText ? `${n.lastText} close` : '';
      pill.innerHTML = '';
      pill.append(h('span', { class: 'dot' + (open ? ' on' : '') }), h('span', {}, 'NIFTY 50 '),
        p != null ? h('b', { class: 'num' }, p.toLocaleString('en-IN', { maximumFractionDigits: 0 })) : null,
        c != null ? h('span', { class: 'num ' + (c >= 0 ? 'pos' : 'neg') }, (c >= 0 ? '+' : '') + (c * 100).toFixed(2) + '%') : null,
        h('span', { class: 'wide muted' }, open ? 'NSE open' : 'NSE closed'));
      pill.title = [n.text, n.shutText].filter(Boolean).join(' · ') + `. Prices: ${when || '–'}. News: ${nt ? nt + ' IST' : '–'}. Prices come in every 5 minutes while NSE is open, about 15 minutes behind. Full closes, futures and options every weekday evening.`;
      const ss = document.getElementById('sstatus');
      if (ss) { ss.innerHTML = ''; ss.append(h('span', { class: 'dot' + (open ? ' on' : '') }), h('span', {}, [n.text, p != null ? `NIFTY 50 ${p.toLocaleString('en-IN', { maximumFractionDigits: 0 })}${c != null ? ` (${c >= 0 ? '+' : ''}${(c * 100).toFixed(2)}%)` : ''}` : ''].filter(Boolean).join(' · '))); }
    };
    paint();
    window.addEventListener('finzoid-live', paint);
    setInterval(paint, 60000);
    watchForNewData(news?.built, cal ? cal[cal.length - 1] : null);
  } catch (e) { if (pill) pill.remove(); }
}

// ------------------------------------------------------------------ first-visit tour of the shell
export function tour() {
  const wide = window.innerWidth > 980;
  const steps0 = tourSteps(wide);
  runSpot(steps0, 'Start using FinZoid', () => { try { localStorage.setItem('finzoid-toured', '1'); } catch (e) { /* private */ } });
}
function tourSteps(wide) {
  const steps = [
    [wide ? '.tb-menus' : '.tb-menu-btn', 'The menu', wide ? 'Tools are grouped in four menus. Each item says which question it answers.' : 'The menu lists every tool with the question it answers.'],
    [wide ? '.tb-search' : '.bnav', wide ? 'Search' : 'The main pages', wide ? 'Type a company, a fund, a term or what you want to do, for example "EMI" or "SIP".' : 'Home, the market, stocks, your portfolio and paper trading are always one tap away.'],
    ['.h-ask', 'Start with a question', 'Pick the question closest to yours. Each opens the right tool.'],
    [null, 'Every page explains itself', 'Each tool opens with "How to use this page": the question it answers and three steps. "Walk me through" goes through those steps on the page itself. Words with a dotted underline open a short definition when you tap them.'],
    ['.hp-fab', 'Help', 'Ask about a stock, a term or a task, for example "How is TCS doing?" or "What is VaR?". The answer links to the right tool.'],
  ];
  return steps;
}
// Walk through the steps of the current page's guide, pointing at each part of the page.
function walkPage() {
  if (!curWalk) { openHelp(); return; }
  const { G, root } = curWalk;
  const steps = [[null, 'This page', G.q], ...G.steps.map(([k, text], i) => [k && TARGET[k] ? { el: root.querySelector(TARGET[k]) } : null, `Step ${i + 1}`, text])];
  if (G.read) steps.push([null, 'Reading the numbers', G.read]);
  runSpot(steps, 'Done');
}
window.addEventListener('finzoid-walk', () => walkPage());
function runSpot(steps, lastLabel, onEnd) {
  let i = 0;
  const hole = h('div', { class: 'tour-hole' }), card = h('div', { class: 'tour-card', role: 'dialog', 'aria-label': 'A short tour' });
  document.body.classList.add('walking');
  const end = () => { document.body.classList.remove('walking'); hole.remove(); card.remove(); window.removeEventListener('resize', show); window.removeEventListener('keydown', key); onEnd && onEnd(); };
  const key = (e) => { if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft' && i > 0) { i--; show(); } };
  const next = () => { i++; if (i >= steps.length) end(); else show(); };
  const show = () => {
    const [sel, title, text] = steps[i];
    const el = sel && (typeof sel === 'string' ? document.querySelector(sel) : sel.el);
    card.innerHTML = '';
    card.append(h('div', { class: 'n' }, `${i + 1} of ${steps.length}`), h('h4', {}, title), h('p', {}, text),
      h('div', { class: 'row-flex' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: end }, i === steps.length - 1 ? 'Close' : 'Skip'),
        i > 0 ? h('button', { type: 'button', class: 'btn sm', onclick: () => { i--; show(); } }, 'Back') : null,
        h('button', { type: 'button', class: 'btn primary sm', onclick: next }, i === steps.length - 1 ? lastLabel : 'Next')));
    if (el) {
      if (el.getBoundingClientRect().top > window.innerHeight - 220 || el.getBoundingClientRect().top < 70) el.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.5 ? 'start' : 'center' });
      const r0 = el.getBoundingClientRect(), vh = window.innerHeight;
      // a part taller than the screen is outlined only where it shows
      const r = { left: r0.left, width: r0.width, top: Math.max(r0.top, 64), bottom: Math.min(r0.bottom, vh - 8) };
      Object.assign(hole.style, { display: 'block', left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: Math.max(0, r.bottom - r.top) + 12 + 'px' });
      const cw = Math.min(360, window.innerWidth - 24), ch = card.offsetHeight || 190;
      const top = r.bottom + 16 + ch < vh ? r.bottom + 16 : r.top - 16 - ch > 60 ? r.top - 16 - ch : vh - ch - 16;
      card.style.left = Math.min(Math.max(12, r.left), window.innerWidth - cw - 12) + 'px';
      card.style.top = top + 'px';
    } else {
      Object.assign(hole.style, { display: 'block', left: '50%', top: '40%', width: '0px', height: '0px' });
      card.style.left = Math.max(12, (window.innerWidth - Math.min(360, window.innerWidth - 24)) / 2) + 'px';
      card.style.top = Math.round(window.innerHeight * 0.3) + 'px';
    }
  };
  document.body.append(hole, card);
  window.addEventListener('resize', show);
  window.addEventListener('keydown', key);
  show();
}
window.addEventListener('finzoid-tour', () => tour());

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
async function sharePage(title) {
  const url = location.href;
  if (navigator.share) { try { await navigator.share({ title: title + ' | FinZoid', url }); return; } catch (e) { /* cancelled */ } }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { prompt('Copy this link', url); }
}
function help() {
  if (document.querySelector('.sx-overlay')) return;
  const rows = [['Ctrl K  or  /', 'Search stocks, funds, pages, terms and headlines'], ...ITEMS.filter((x) => x.key && !x.hidden).map((x) => [x.key.toUpperCase(), x.label]), ['?', 'Show this help'], ['Esc', 'Close a window']];
  const ov = h('div', { class: 'sx-overlay', onclick: (e) => { if (e.target === ov) ov.remove(); } },
    h('div', { class: 'sx-box help' }, h('h3', {}, 'Keyboard shortcuts'),
      h('table', { class: 'tbl' }, h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v))))),
      h('p', { class: 'sx-hint' }, 'Click outside or press Esc to close.')));
  document.body.append(ov);
  const esc = (e) => { if (e.key === 'Escape') { ov.remove(); window.removeEventListener('keydown', esc); } };
  window.addEventListener('keydown', esc);
}
// While a page stays open, look for fresh data every 10 minutes and offer a refresh when it arrives.
function watchForNewData(newsBuilt, lastDay) {
  setInterval(async () => {
    if (document.hidden || document.querySelector('.new-data')) return;
    try {
      const { fresh } = await import('./lib/data.js');
      const [n, c] = await Promise.all([fresh('news'), fresh('portal/cal')]);
      const changed = (n?.built && n.built !== newsBuilt) || (c && c[c.length - 1] !== lastDay);
      if (!changed) return;
      document.body.append(h('div', { class: 'toast new-data', role: 'status' }, 'New market data is available. ',
        h('button', { type: 'button', class: 'btn sm primary', onclick: () => location.reload() }, 'Refresh')));
    } catch (e) { /* offline */ }
  }, 10 * 60 * 1000);
}

// Optional extras switched on in config.js: a cookie-free visitor counter and cross-device sync.
async function extras() {
  const cfg = await import('./config.js');
  if (cfg.COUNTER_CODE && !window.Capacitor && location.protocol === 'https:') {
    const sc = document.createElement('script');
    sc.async = true; sc.src = 'https://gc.zgo.at/count.js';
    sc.dataset.goatcounter = `https://${cfg.COUNTER_CODE}.goatcounter.com/count`;
    sc.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
    sc.onload = () => { const c = () => window.goatcounter?.count({ path: '/' + (location.hash.replace(/^#\/?/, '').split('?')[0] || 'home') }); c(); window.addEventListener('hashchange', c); };
    document.head.append(sc);
  }
  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) import('./lib/cloud.js').then((m) => m.startSync()).catch(() => {});
  // delayed intraday prices: refresh while open; offer to redraw pages that use them when newer prices arrive
  import('./lib/live.js').then((L) => {
    L.startLive();
    window.addEventListener('finzoid-live', () => {
      const hash = location.hash.replace(/^#\/?/, '');
      const page = (hash.match(/^(\w+)/) || [])[1] || 'home';
      // pages that only show prices are redrawn at once, unless someone is typing on them
      const auto = page === 'home' || page === 'overview' || page === 'today' || /^stock(\/quote)?(\?|$)/.test(hash);
      if (auto && !(document.activeElement && document.activeElement.matches('input, textarea, select')) && !gated()) { window.dispatchEvent(new CustomEvent('finzoid-rerender')); return; }
      if (!['paper', 'tech', 'plab', 'algo', 'me'].includes(page) || document.querySelector('.live-toast')) return;
      const box = h('div', { class: 'toast live-toast', role: 'status' }, 'Newer delayed prices are in. ',
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); window.dispatchEvent(new CustomEvent('finzoid-rerender')); } }, 'Update this page'));
      document.body.append(box); setTimeout(() => box.remove(), 60000);
    });
  }).catch(() => {});
  // price alerts: checked now and again whenever newer delayed prices arrive
  const runAlerts = async () => { try {
    const { getMe } = await import('./lib/store.js');
    if ((getMe().alerts || []).some((a) => !a.hit)) {
      const { check, describe } = await import('./lib/alerts.js');
      const fired = await check();
      if (fired.length) {
        const box = h('div', { class: 'toast alert-toast', role: 'status' }, h('b', {}, fired.length === 1 ? 'Price alert' : `${fired.length} price alerts`),
          ...fired.map((a) => h('div', {}, `${describe(a)}: ${a.hit.px} on ${a.hit.d} (${a.hit.mv > 0 ? '+' : ''}${a.hit.mv}%)`)),
          h('div', {}, h('a', { href: '#/me/alerts' }, 'Manage alerts'), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
        document.body.append(box);
        try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) { /* no vibration */ }
      }
    }
  } catch (e) { /* alerts are optional */ } };
  await runAlerts();
  window.addEventListener('finzoid-live', () => setTimeout(runAlerts, 1500));
  // saved screens with alerts: companies that joined or left since the last evening update
  try {
    const { getMe } = await import('./lib/store.js');
    if (((getMe().desk || {}).scrSaved || []).some((x) => x.watch)) {
      const { checkScreens } = await import('./lib/screenrows.js');
      const ch = await checkScreens();
      if (ch.length) {
        const few = (a) => a.slice(0, 5).join(', ') + (a.length > 5 ? ` and ${a.length - 5} more` : '');
        const box = h('div', { class: 'toast alert-toast', role: 'status' }, h('b', {}, ch.length === 1 ? 'Screen alert' : `${ch.length} screen alerts`),
          ...ch.map((x) => h('div', {}, h('a', { href: '#/stock/screen?q=' + encodeURIComponent(x.q), onclick: () => box.remove() }, x.n), ': ', x.joined.length ? `joined ${few(x.joined)}` : '', x.joined.length && x.left.length ? '; ' : '', x.left.length ? `left ${few(x.left)}` : '', ` (data of ${x.date})`)),
          h('div', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
        document.body.append(box);
      }
    }
  } catch (e) { /* screen alerts are optional */ }
  // one short note per release for people who used FinZoid before it
  try {
    const REL = '2027-01-03c';
    const seen = localStorage.getItem('finzoid-release');
    localStorage.setItem('finzoid-release', REL);
    if (seen !== REL && WAS_HERE && !document.querySelector('.toast')) {
      const box = h('div', { class: 'toast alert-toast', role: 'status' }, h('b', {}, 'New on FinZoid'),
        h('div', {}, 'Help now understands what you mean, not only the exact words: try "are foreigners selling?" or "what would 5000 a month have become?". It also follows up, so after "Is TCS overvalued?" you can ask "and Infosys?". It runs on your device and sends nothing you type anywhere.'),
        h('div', {}, h('a', { href: '#/about/new', onclick: () => box.remove() }, "See what's new"), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
      document.body.append(box); setTimeout(() => box.remove(), 20000);
    }
    localStorage.setItem('finzoid-visited', '1');
  } catch (e) { /* storage blocked */ }
}

buildTop();
wireTerms();
extras();
checkUpdate();
marketPill();
wireExternalLinks();
window.addEventListener('hashchange', () => route());
// a module asks to redraw itself in place (keeps the scroll position)
window.addEventListener('finzoid-rerender', async () => { const y = window.scrollY; await route(true); window.scrollTo(0, y); });
window.addEventListener('keydown', (e) => {
  if (gated()) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  if (e.target.matches('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (e.key === '?') { help(); return; }
  if (e.key === 'Escape') { closeSheet(); closeHelp(); }
  const m = ITEMS.find((x) => x.key && x.key === e.key.toLowerCase());
  if (m) location.hash = `#/${m.id}`;
});
gateStart();
route();
gateCheck().then((changed) => { if (changed) route(true); }).catch(() => {}).finally(() => refreshUser().catch(() => {}));
// signed in or out (app: back from Google; any device: Sign out)
window.addEventListener('finzoid-auth', async (e) => {
  await gateCheck().catch(() => {});
  refreshUser().catch(() => {});
  if (e.detail && e.detail.error && gated()) showGate(e.detail.error); else route(true);
});
import('./lib/cloud.js').then((c) => c.listenAppSignIn()).catch(() => {});
