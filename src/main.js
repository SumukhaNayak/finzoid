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

const ICON = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  vol: 'M3 17l4-6 3 3 4-8 3 5 4-4',
  credit: 'M3 7h18v10H3zM3 11h18M7 15h3',
  risk: 'M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7z',
  corp: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  invest: 'M12 3v18M3 12h18M5.5 5.5l13 13M18.5 5.5l-13 13',
  news: 'M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v10a2 2 0 0 1-2 2M8 9h5M8 13h5M8 17h3',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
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
  { id: 'vol', label: 'Volatility Lab', icon: 'vol', key: '2', code: 'VOL', load: () => import('./modules/vol.js') },
  { id: 'credit', label: 'Credit Risk India', icon: 'credit', key: '3', code: 'CRDT', load: () => import('./modules/credit.js') },
  { id: 'risk', label: 'Market Risk Desk', icon: 'risk', key: '4', code: 'MRSK', load: () => import('./modules/risk.js') },
  { id: 'corp', label: 'Corporate Finance', icon: 'corp', key: '5', code: 'CORP', load: () => import('./modules/corp.js') },
  { id: 'invest', label: 'Investments', icon: 'invest', key: '6', code: 'INVS', load: () => import('./modules/invest.js') },
  { id: 'news', label: 'News & Sentiment', icon: 'news', key: '7', code: 'NEWS', load: () => import('./modules/news.js') },
  { id: 'data', label: 'Data Portal', icon: 'data', key: '8', code: 'DATA', load: () => import('./modules/portal.js') },
  { id: 'about', label: 'About', icon: 'about', key: '9', code: 'ABOUT', load: () => import('./modules/about.js') },
];

const sidebar = document.getElementById('sidebar');
const view = document.getElementById('view');

function buildSidebar() {
  const nav = h('nav', { class: 'nav' }, ...MODULES.map((m) =>
    h('a', { href: `#/${m.id}`, 'data-id': m.id }, icon(m.icon), h('span', { class: 't' }, m.label), h('span', { class: 'k' }, m.key))));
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
    h('a', { class: 'brand', href: '#/' }, h('div', { class: 'brand-mark' }, 'FZ'),
      h('div', {}, h('div', { class: 'brand-name', html: 'Fin<em>Zoid</em>' }), h('div', { class: 'brand-sub' }, 'by Sumukha'))),
    h('div', { class: 'nav-label' }, 'Modules'),
    nav,
    h('div', { class: 'side-foot' }, themeBtn, h('div', { class: 'made' }, 'Made by ', h('b', {}, 'Sumukha K Nayak'))),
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

async function route(force = false) {
  const { mod, tab, params } = parseHash();
  const m = MODULES.find((x) => x.id === mod) || MODULES[0];
  const key = `${m.id}/${tab || ''}`;
  if (!force && key === current.key && !params._) return;
  current.key = key;
  sidebar.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.id === m.id));
  if (current.cleanup) { try { current.cleanup(); } catch (e) { /* ignore */ } current.cleanup = null; }
  purgeAll(view);
  view.innerHTML = '';
  const mod_ = await m.load();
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
    h('div', {}, 'All models run in your browser. Labels show which numbers come from project outputs and which are simulated.'));
  view.append(head, content, foot);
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
    const track = h('div', { class: 'tape-track' }, ...items, ...items.map((x) => x.cloneNode(true)));
    tape.append(track, h('div', { class: 'tape-tag' }, 'CLOSE ' + lastDate));
  } catch (e) { tape.remove(); }
}

buildSidebar();
buildTape();
wireExternalLinks();
window.addEventListener('hashchange', () => route());
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const m = MODULES.find((x) => x.key === e.key);
  if (m) location.hash = `#/${m.id}`;
});
route();
