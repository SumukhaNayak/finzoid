import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';
import { h } from './lib/ui.js';
import { purgeAll } from './lib/chart.js';
import { wireExternalLinks } from './lib/native.js';
import { checkUpdate } from './lib/appupdate.js';
import { installButton } from './lib/install.js';
import { openSearch } from './lib/search.js';
import { addRecent } from './lib/store.js';
// read before the first page saves anything: has this browser used FinZoid before?
const WAS_HERE = (() => { try { return !!(localStorage.getItem('finzoid-visited') || localStorage.getItem('finzoid-me')); } catch (e) { return false; } })();

const ICON = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  vol: 'M3 17l4-6 3 3 4-8 3 5 4-4',
  credit: 'M3 7h18v10H3zM3 11h18M7 15h3',
  risk: 'M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7z',
  corp: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  invest: 'M12 3v18M3 12h18M5.5 5.5l13 13M18.5 5.5l-13 13',
  news: 'M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v10a2 2 0 0 1-2 2M8 9h5M8 13h5M8 17h3',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  today: 'M3 12h4l3-8 4 16 3-8h4',
  plab: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  paper: 'M4 19h16M6 16V9M10 16V5M14 16v-6M18 16V7',
  tech: 'M7 4v4M7 16v4M5 8h4v8H5zM17 3v5M17 14v7M15 8h4v6h-4zM12 6v3M12 15v3M10 9h4v6h-4z',
  stock: 'M4 20V4M4 20h16M8 16l3-4 3 2 5-6M17 8h2v2',
  algo: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M6 6h12v12H6zM10 10h4v4h-4z',
  me: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3-4.3-4.3',
  about: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
};
const icon = (k) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICON[k]); s.append(p);
  return s;
};

export const MODULES = [
  { id: '', label: 'Overview', icon: 'home', key: '1', code: 'HOME', load: () => import('./modules/overview.js') },
  { id: 'today', label: 'Market Today', icon: 'today', code: 'TODAY', load: () => import('./modules/today.js') },
  { id: 'plab', label: 'Portfolio Lab', icon: 'plab', key: 'p', code: 'PLAB', load: () => import('./modules/plab.js') },
  { id: 'algo', label: 'Algo Trader', icon: 'algo', key: 'a', code: 'ALGO', load: () => import('./modules/algo.js') },
  { id: 'paper', label: 'Paper Trading', icon: 'paper', key: 'x', code: 'PAPER', load: () => import('./modules/paper.js') },
  { id: 'tech', label: 'Technical Lab', icon: 'tech', key: 'c', code: 'TECH', load: () => import('./modules/tech.js') },
  { id: 'stock', label: 'Stock Desk', icon: 'stock', key: 'q', code: 'DESK', load: () => import('./modules/stock.js') },
  { id: 'vol', label: 'Volatility Lab', icon: 'vol', key: '2', code: 'VOL', load: () => import('./modules/vol.js') },
  { id: 'credit', label: 'Credit Risk India', icon: 'credit', key: '3', code: 'CRDT', load: () => import('./modules/credit.js') },
  { id: 'risk', label: 'Market Risk Desk', icon: 'risk', key: '4', code: 'MRSK', load: () => import('./modules/risk.js') },
  { id: 'corp', label: 'Corporate Finance', icon: 'corp', key: '5', code: 'CORP', load: () => import('./modules/corp.js') },
  { id: 'invest', label: 'Investments', icon: 'invest', key: '6', code: 'INVS', load: () => import('./modules/invest.js') },
  { id: 'news', label: 'News & Sentiment', icon: 'news', key: '7', code: 'NEWS', load: () => import('./modules/news.js') },
  { id: 'data', label: 'Data Portal', icon: 'data', key: '8', code: 'DATA', load: () => import('./modules/portal.js') },
  { id: 'me', label: 'My FinZoid', icon: 'me', key: '0', code: 'ME', load: () => import('./modules/me.js') },
  { id: 'about', label: 'About', icon: 'about', key: '9', code: 'ABOUT', load: () => import('./modules/about.js') },
  { id: 'legal', label: 'Disclaimer and privacy', hidden: true, code: 'LEGAL', load: () => import('./modules/legal.js') },
];

const sidebar = document.getElementById('sidebar');
const view = document.getElementById('view');

function buildSidebar() {
  const nav = h('nav', { class: 'nav' }, ...MODULES.filter((m) => !m.hidden).map((m) =>
    h('a', { href: `#/${m.id}`, 'data-id': m.id }, icon(m.icon), h('span', { class: 't' }, m.label), h('span', { class: 'k' }, m.key || 'T'))));
  const themeBtn = h('button', { class: 'theme-btn', type: 'button', title: 'Switch between dark and light theme' });
  const setLabel = () => { themeBtn.textContent = document.documentElement.dataset.theme === 'light' ? 'Dark theme' : 'Light theme'; };
  setLabel();
  themeBtn.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('skn-theme', t); } catch (e) { /* private mode */ }
    setLabel();
    route(true);
  });
  sidebar.append(
    h('a', { class: 'brand', href: '#/', title: 'FinZoid by Sumukha', 'aria-label': 'FinZoid by Sumukha, home' },
      h('img', { class: 'brand-logo dark', src: './brand/logo-horizontal-dark.svg', alt: 'FinZoid by Sumukha', width: 178, height: 46 }),
      h('img', { class: 'brand-logo light', src: './brand/logo-horizontal-light.svg', alt: 'FinZoid by Sumukha', width: 178, height: 46 }),
      h('img', { class: 'brand-icon', src: './brand/mark-dark.svg', alt: 'FinZoid', width: 34, height: 30 })),
    h('button', { type: 'button', class: 'search-btn', onclick: () => openSearch(MODULES), title: 'Search pages, stocks and headlines' }, icon('search'), h('span', {}, 'Search'), h('kbd', {}, 'Ctrl K')),
    h('div', { class: 'nav-label' }, 'Modules'),
    nav,
    h('div', { class: 'side-foot' }, h('div', { class: 'fresh', id: 'fresh' }), installButton('theme-btn install-btn'), themeBtn, h('div', { class: 'made' }, 'Made by ', h('b', {}, 'Sumukha K Nayak'))),
  );
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  return { mod: parts[0] || '', tab: parts[1] || null, params };
}

let current = { key: null, cleanup: null };

let routeSeq = 0;
async function route(force = false) {
  const { mod, tab, params } = parseHash();
  const found = MODULES.find((x) => x.id === mod);
  const m = found || MODULES[0];
  const key = `${m.id}/${tab || ''}?${new URLSearchParams(params).toString()}`; // a new symbol in the address is a new page
  if (!force && key === current.key && !params._) return;
  current.key = key;
  sidebar.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.id === m.id));
  if (current.cleanup) { try { current.cleanup(); } catch (e) { /* ignore */ } current.cleanup = null; }
  purgeAll(view);
  view.innerHTML = '';
  const seq = ++routeSeq;
  const mod_ = await m.load();
  if (seq !== routeSeq) return; // a newer navigation started while this page's code was loading
  const meta = mod_.meta;
  const tabId = tab && meta.tabs?.some((t) => t[0] === tab) ? tab : meta.tabs?.[0]?.[0];
  const tabMeta = meta.tabs?.find((t) => t[0] === tabId);
  const head = h('header', { class: 'page-head' },
    h('div', { class: 'crumbs' }, h('span', { class: 'cmd' }, m.code), h('span', {}, (tabMeta && meta.tabs.length > 1 ? tabMeta[0].toUpperCase() : 'MAIN')), h('span', { class: 'go' }, '<GO>'), h('span', {}, 'FinZoid · ' + meta.title + (tabMeta && meta.tabs.length > 1 ? ' · ' + tabMeta[1] : ''))),
    h('div', { class: 'page-title' }, h('h1', {}, meta.title), meta.sub ? h('p', {}, meta.sub) : null),
    meta.tabs && meta.tabs.length > 1
      ? h('nav', { class: 'tabs' }, ...meta.tabs.map(([id, label]) => h('a', { href: `#/${m.id}/${id}`, class: id === tabId ? 'active' : '' }, label)))
      : h('div', { style: { height: '10px' } }));
  const content = h('div', { class: 'content' });
  const foot = h('footer', { class: 'site-foot' },
    h('div', {}, h('b', {}, 'FinZoid'), ' · Made by ', h('b', {}, 'Sumukha K Nayak'), ' · BITS Pilani'),
    h('div', {}, 'All models run in your browser. Labels show which numbers come from project outputs and which are simulated. Not investment advice.'),
    h('div', { class: 'foot-links' },
      h('a', { href: '#/legal' }, 'Disclaimer and privacy'),
      h('a', { href: 'https://github.com/SumukhaNayak/finzoid/issues', target: '_blank', rel: 'noopener' }, 'Report a problem'),
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); sharePage(meta.title); } }, 'Share this page'),
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Back to top')));
  view.append(head, content, foot);
  if (!found && mod) content.append(h('div', { class: 'read' }, h('p', {}, `There is no page called "${mod}". Showing the overview instead. Press Ctrl+K to search.`)));
  if (m.id !== '' || tab) addRecent({ href: `#/${m.id}${tabId && meta.tabs?.length > 1 ? '/' + tabId : ''}`, title: meta.title + (tabMeta && meta.tabs.length > 1 ? ' · ' + tabMeta[1] : '') });
  document.title = `${meta.title} | FinZoid by Sumukha`;
  window.scrollTo({ top: 0 });
  try {
    current.cleanup = await mod_.render(content, tabId, params) || null;
  } catch (err) {
    console.error(err);
    content.append(h('div', { class: 'read' }, h('p', {}, 'Something went wrong while building this view: ' + err.message)));
  }
}

async function buildTape() {
  const tape = h('div', { class: 'tape', 'aria-label': 'Market tape' });
  document.getElementById('main').prepend(tape);
  try {
    const { load } = await import('./lib/data.js');
    const mk = await load('market');
    const short = { 'NIFTY 50': 'NIFTY', 'NIFTY BANK': 'BANKNIFTY', 'NIFTY IT': 'IT', 'NIFTY PHARMA': 'PHARMA', 'NIFTY FMCG': 'FMCG', 'NIFTY METAL': 'METAL', 'NIFTY AUTO': 'AUTO', 'NIFTY ENERGY': 'ENERGY', 'NIFTY REALTY': 'REALTY', 'NIFTY PSU BANK': 'PSUBANK', 'NIFTY FIN SERVICE': 'FINSERV', 'NIFTY MIDCAP 100': 'MIDCAP100', 'NIFTY SMLCAP 100': 'SMLCAP100', 'NIFTY INFRA': 'INFRA', 'NIFTY MEDIA': 'MEDIA', 'NIFTY GS 10YR': 'GSEC10Y', 'INDIA VIX': 'INDIAVIX', 'GOLD (GOLDBEES)': 'GOLDBEES', 'S&P 500 (INR)': 'SPX(INR)' };
    const lastDate = mk.date[mk.date.length - 1];
    const items = Object.entries(mk.series).filter(([n]) => !mk.last || mk.last[n] === lastDate).map(([n, v]) => {
      let i = v.length - 1; while (i > 0 && v[i] === v[i - 1]) i--;
      const ch = v[i] / v[i - 1] - 1;
      return h('span', { class: 'tape-item' }, h('span', { class: 'n' }, short[n] || n), h('span', { class: 'p' }, v[i].toLocaleString('en-IN', { maximumFractionDigits: 2 })),
        h('span', { class: ch >= 0 ? 'pos' : 'neg' }, (ch >= 0 ? '▲ ' : '▼ ') + (ch * 100).toFixed(2) + '%'));
    });
    // delayed intraday prices replace the closes for the series that have them, when they are newer
    let tag = 'CLOSE ' + lastDate;
    try {
      const L = await import('./lib/live.js');
      await L.ready();
      const ids = { 'NIFTY 50': 'NIFTY50', 'NIFTY BANK': 'BANKNIFTY', 'NIFTY IT': 'NIFTYIT', 'INDIA VIX': 'INDIAVIX', 'GOLD (GOLDBEES)': 'GOLDBEES' };
      const names = Object.keys(mk.series).filter((n) => !mk.last || mk.last[n] === lastDate);
      let lab = null;
      names.forEach((n, j) => {
        const q = ids[n] && L.quote(ids[n]);
        if (!q || !(q.date > lastDate)) return;
        const ch = q.p / q.prev - 1;
        items[j] = h('span', { class: 'tape-item live' }, h('span', { class: 'n' }, short[n] || n), h('span', { class: 'p' }, q.p.toLocaleString('en-IN', { maximumFractionDigits: 2 })),
          h('span', { class: ch >= 0 ? 'pos' : 'neg' }, (ch >= 0 ? '▲ ' : '▼ ') + (ch * 100).toFixed(2) + '%'));
        lab = (q.open ? 'LIVE ' : '') + L.timeLabel(q.ts, 'in').replace(' IST', '') + ' IST (DELAYED)';
      });
      if (lab) tag = lab;
    } catch (e) { /* live prices are optional */ }
    const track = h('div', { class: 'tape-track' }, ...items, ...items.map((x) => x.cloneNode(true)));
    tape.append(track, h('div', { class: 'tape-tag', title: 'Index, VIX and gold prices from Yahoo Finance, delayed by up to about 15 minutes; others are closing values' }, tag));
  } catch (e) { tape.remove(); }
}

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
  const rows = [['Ctrl K  or  /', 'Search pages, stocks, indices and headlines'], ['1 to 9, 0', 'Open a module (0 is My FinZoid)'], ['T  P  A  X  C  Q', 'Market Today, Portfolio Lab, Algo Trader, Paper Trading, Technical Lab'], ['?', 'Show this help'], ['Esc', 'Close a window']];
  const ov = h('div', { class: 'sx-overlay', onclick: (e) => { if (e.target === ov) ov.remove(); } },
    h('div', { class: 'sx-box help' }, h('h3', {}, 'Keyboard shortcuts'),
      h('table', { class: 'tbl' }, h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v))))),
      h('p', { class: 'sx-hint' }, 'Click outside or press Esc to close.')));
  document.body.append(ov);
  const esc = (e) => { if (e.key === 'Escape') { ov.remove(); window.removeEventListener('keydown', esc); } };
  window.addEventListener('keydown', esc);
}
async function freshness() {
  const el = document.getElementById('fresh');
  try {
    const { load } = await import('./lib/data.js');
    const [cal, news] = await Promise.all([load('portal/cal').catch(() => null), load('news').catch(() => null)]);
    const nb = news?.built ? new Date(news.built) : null;
    const nt = nb && !isNaN(nb) ? nb.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : null;
    el.append(h('span', { class: 'dot' }), h('span', {}, 'Prices: close of ', h('b', {}, cal ? cal[cal.length - 1] : '–')), h('br'), h('span', { style: { paddingLeft: '14px' } }, 'News: ', h('b', {}, nt ? nt + ' IST' : '–')));
    el.title = 'Prices, futures and options refresh every weekday evening. News refreshes every 3 hours.';
    watchForNewData(news?.built, cal ? cal[cal.length - 1] : null);
  } catch (e) { el.remove(); }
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
      const page = (location.hash.match(/^#\/(\w+)/) || [])[1];
      if (!['paper', 'tech', 'plab', 'algo', 'me'].includes(page) || document.querySelector('.live-toast')) return;
      const box = h('div', { class: 'toast live-toast', role: 'status' }, 'Newer delayed prices are in. ',
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); window.dispatchEvent(new CustomEvent('finzoid-rerender')); } }, 'Update this page'));
      document.body.append(box); setTimeout(() => box.remove(), 60000);
    });
  }).catch(() => {});
  // price alerts set on My FinZoid
  try {
    const { getMe } = await import('./lib/store.js');
    if ((getMe().alerts || []).some((a) => !a.hit)) {
      const { check, describe } = await import('./lib/alerts.js');
      const fired = await check();
      if (fired.length) {
        const box = h('div', { class: 'toast alert-toast', role: 'status' }, h('b', {}, fired.length === 1 ? 'Price alert' : `${fired.length} price alerts`),
          ...fired.map((a) => h('div', {}, `${describe(a)}: ${a.hit.px} on ${a.hit.d} (${a.hit.mv > 0 ? '+' : ''}${a.hit.mv}%)`)),
          h('div', {}, h('a', { href: '#/me/alerts' }, 'Manage alerts'), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
        document.body.append(box);
      }
    }
  } catch (e) { /* alerts are optional */ }
  // one short note per release for people who used FinZoid before it
  try {
    const REL = '2026-12-27a';
    const seen = localStorage.getItem('finzoid-release');
    localStorage.setItem('finzoid-release', REL);
    if (seen !== REL && WAS_HERE && !document.querySelector('.toast')) {
      const box = h('div', { class: 'toast alert-toast', role: 'status' }, h('b', {}, 'New on FinZoid'),
        h('div', {}, 'Portfolio Lab now takes the number of shares you hold, and FinZoid has a Python library for data, portfolio numbers and paper trading.'),
        h('div', {}, h('a', { href: '#/about/new', onclick: () => box.remove() }, "See what's new"), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
      document.body.append(box); setTimeout(() => box.remove(), 20000);
    }
    localStorage.setItem('finzoid-visited', '1');
  } catch (e) { /* storage blocked */ }
}

buildSidebar();
buildTape();
extras();
checkUpdate();
freshness();
wireExternalLinks();
window.addEventListener('hashchange', () => route());
// a module asks to redraw itself in place (keeps the scroll position)
window.addEventListener('finzoid-rerender', async () => { const y = window.scrollY; await route(true); window.scrollTo(0, y); });
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(MODULES); return; }
  if (e.target.matches('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); openSearch(MODULES); return; }
  if (e.key === '?') { help(); return; }
  const m = MODULES.find((x) => (x.key || (x.id === 'today' ? 't' : '')) === e.key.toLowerCase());
  if (m) location.hash = `#/${m.id}`;
});
route();
