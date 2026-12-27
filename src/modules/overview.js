// Home page: today's market, the visitor's own watchlist, portfolio and paper account,
// and a map of every tool. The "Research findings" tab (shown under About) holds the project results.
import { installButton } from '../lib/install.js';
import { h, kpis, badge } from '../lib/ui.js';
import { draw, colors, line, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { getMe } from '../lib/store.js';
import { openSearch } from '../lib/search.js';
import { SECTIONS } from '../nav.js';

export const meta = { title: 'Home', sub: '', tabs: [['home', 'Home'], ['research', 'Research findings']] };

export async function render(root, tab) {
  if (tab === 'research') return research(root);
  return home(root);
}

// ------------------------------------------------------------------ helpers
const inr = (v, d = 2) => (v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const chg = (c) => (c == null || !isFinite(c) ? '' : (c >= 0 ? '+' : '') + (c * 100).toFixed(2) + '%');
const tone = (c) => (c == null ? '' : c >= 0 ? 'pos' : 'neg');
const short = (d) => { if (!d) return ''; const x = new Date(d + 'T12:00:00Z'); return x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };

function spark(values, up) {
  const v = values.filter((x) => x != null && isFinite(x));
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 100 32'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'hspark');
  if (v.length < 2) return s;
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${30 - ((x - lo) / r) * 28}`).join(' ');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  p.setAttribute('points', pts); p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '1.6');
  p.setAttribute('vector-effect', 'non-scaling-stroke'); p.setAttribute('class', up ? 'up' : 'down');
  s.append(p);
  return s;
}

const card = (title, opts = {}, ...kids) => h('section', { class: 'hcard ' + (opts.cls || '') },
  h('div', { class: 'hcard-h' }, h('h3', {}, title), opts.link ? h('a', { href: opts.link[1], class: 'hlink' }, opts.link[0] + ' →') : null),
  ...kids);

const DESC = {
  today: 'Evening summary, risk forecast, FII and DII',
  stock: 'Quotes, screener, market map, sectors',
  tech: 'Indicators, setup scanner, rule tester',
  options: 'Strategy builder, IV rank, Greeks',
  news: 'Headlines with tone, daily mood index',
  plab: 'Returns, risk, signals and a PDF report',
  paper: 'Virtual money, real prices and charges',
  me: 'Stocks you follow and price alerts',
  plan: 'Investor profile, EMI, bond calculator',
  algo: 'Machine-learning system with a live record',
  vol: 'Rough volatility and forecast tests',
  credit: 'Default risk of NSE companies, ECL rules',
  risk: 'VaR backtests, correlations, stress tests',
  corp: 'DCF, reverse DCF, mergers, real options',
  invest: 'Optimisers tested on Indian assets',
  data: 'Downloads and the Python library',
  about: 'Who made it, the research, a glossary',
};

const INDICES = [['NIFTY50', 'NIFTY 50', 'NIFTY 50'], ['BANKNIFTY', 'Bank Nifty', 'NIFTY BANK'], ['NIFTYIT', 'Nifty IT', 'NIFTY IT'], ['INDIAVIX', 'India VIX', 'INDIA VIX'], ['GOLDBEES', 'Gold (GOLDBEES)', 'GOLD (GOLDBEES)'], ['USDINR', 'USD / INR', null]];

// ------------------------------------------------------------------ home
async function home(root) {
  const me = getMe();
  const [L, mk, uni, news, brief] = await Promise.all([
    import('../lib/live.js').then(async (L) => { await L.ready(); return L; }).catch(() => null),
    load('market').catch(() => null), load('portal/universe').catch(() => null), load('news').catch(() => null), load('insights/brief').catch(() => null)]);
  const Q = (id) => (L ? L.quote(id) : null);
  const names = new Map((uni?.series || []).map((u) => [u.t, u]));

  // status of the Indian market
  const qN = Q('NIFTY50');
  const open = !!(L && L.isOpen('in'));
  const lastDay = qN?.date || (mk ? mk.date[mk.date.length - 1] : null);
  const status = h('div', { class: 'mstatus' + (open ? ' open' : '') }, h('span', { class: 'dot' }),
    open ? `NSE open · prices delayed, ${L.timeLabel(qN.ts, 'in')}` : `NSE closed · last prices of ${short(lastDay)}`);

  // hero with search and the four most common jobs
  const JOBS = [['Check my portfolio', '#/plab/build'], ['Practise a trade', '#/paper/trade'], ['Look up a stock', '#/stock/quote'], ['Plan a SIP', '#/plab/sip']];
  const hero = h('section', { class: 'hhero' },
    h('div', { class: 'hhero-t' },
      h('h1', {}, 'Follow the Indian market, check your portfolio, practise trading'),
      h('p', {}, 'Free, with no sign-up. Prices from NSE are delayed by up to 15 minutes, daily data goes back to 2015, and the models show their past record.')),
    h('div', { class: 'hhero-r' }, status,
      h('button', { type: 'button', class: 'hsearch', onclick: () => openSearch() }, h('span', {}, 'Search a stock, fund, index or tool'), h('kbd', {}, '/')),
      h('div', { class: 'hjobs' }, ...JOBS.map(([t, href]) => h('a', { class: 'btn', href }, t)))));

  // index strip
  const strip = h('div', { class: 'hidx' }, ...INDICES.map(([id, label, mkName]) => {
    const q = Q(id);
    let p = null, c = null, path = [];
    if (q) { p = q.p; c = q.prev ? q.p / q.prev - 1 : null; path = q.c || []; }
    else if (mk && mkName && mk.series[mkName]) { const s = mk.series[mkName]; p = s[s.length - 1]; c = p / s[s.length - 2] - 1; path = s.slice(-30); }
    if (p == null) return null;
    const href = id === 'USDINR' ? '#/data/builder?t=USDINR' : `#/stock/quote?s=${id}`;
    return h('a', { class: 'hidx-c', href }, h('div', { class: 'n' }, label), h('div', { class: 'p num' }, inr(p, id === 'USDINR' || id === 'INDIAVIX' || id === 'GOLDBEES' ? 2 : 1)),
      h('div', { class: 'c num ' + tone(c) }, chg(c)), spark(path, (c ?? 0) >= 0));
  }).filter(Boolean));

  // movers among NIFTY 100 stocks and breadth of the NIFTY 500
  const stocks = (uni?.series || []).filter((u) => u.g === 'NIFTY 100' || u.g === 'NIFTY 500');
  const live = stocks.map((u) => { const q = Q(u.t); return q && q.prev ? { t: u.t, n: u.n, g: u.g, p: q.p, c: q.p / q.prev - 1, d: q.date } : null; }).filter(Boolean);
  let movers = null, moversDay = null, adv = null, dec = null;
  const big = live.filter((x) => x.g === 'NIFTY 100');
  if (big.length > 50) {
    const s = big.slice().sort((a, b) => b.c - a.c);
    movers = { up: s.slice(0, 8), dn: s.slice(-8).reverse() }; moversDay = big[0].d;
    adv = live.filter((x) => x.c > 0).length; dec = live.filter((x) => x.c < 0).length;
  } else if (brief) {
    const f = (r) => ({ t: r[0], n: r[1], p: null, c: r[2] / 100 });
    movers = { up: brief.gainers.slice(0, 8).map(f), dn: brief.losers.slice(0, 8).map(f) }; moversDay = brief.date;
    adv = brief.breadth?.adv; dec = brief.breadth?.dec;
  }
  const mrow = (x) => h('a', { class: 'mrow', href: `#/stock/quote?s=${encodeURIComponent(x.t)}` },
    h('span', { class: 't' }, x.t, h('small', {}, x.n || names.get(x.t)?.n || '')), h('span', { class: 'num' }, x.p != null ? inr(x.p) : ''), h('span', { class: 'num ' + tone(x.c) }, chg(x.c)));
  const moversCard = movers ? card(`Top movers, NIFTY 100 · ${short(moversDay)}`, { cls: 's8', link: ['Market map', '#/stock/map'] },
    h('div', { class: 'movers' },
      h('div', {}, h('div', { class: 'mh pos' }, 'Gainers'), ...movers.up.map(mrow)),
      h('div', {}, h('div', { class: 'mh neg' }, 'Losers'), ...movers.dn.map(mrow)))) : null;

  // market mood: breadth, VIX, regime and the plain-words highlights of the evening summary
  const vix = Q('INDIAVIX')?.p ?? brief?.vol?.vix;
  const nd = news?.daily?.length ? news.daily[news.daily.length - 1] : null;
  const toneWord = (x) => (x > 0.1 ? 'positive' : x < -0.1 ? 'negative' : 'mixed');
  const tot = (adv || 0) + (dec || 0);
  const mood = card('Market mood', { cls: 's4', link: ['Full summary', '#/today/brief'] },
    tot ? h('div', { class: 'breadth' },
      h('div', { class: 'bl' }, h('span', { class: 'pos' }, `${adv} up`), h('span', { class: 'faint' }, 'NIFTY 500 stocks'), h('span', { class: 'neg' }, `${dec} down`)),
      h('div', { class: 'bar' }, h('i', { class: 'u', style: { width: `${(100 * adv) / tot}%` } }), h('i', { class: 'd', style: { width: `${(100 * dec) / tot}%` } }))) : null,
    h('dl', { class: 'facts' },
      vix != null ? [h('dt', {}, 'India VIX'), h('dd', { class: 'num' }, inr(vix))] : [],
      brief?.regime ? [h('dt', {}, 'Market regime'), h('dd', {}, brief.regime)] : [],
      nd ? [h('dt', {}, `News tone, ${short(nd[0])}`), h('dd', {}, `${toneWord(nd[1])} (${nd[1] > 0 ? '+' : ''}${nd[1].toFixed(2)})`)] : []),
    brief?.highlights?.length ? h('ul', { class: 'hl' }, ...brief.highlights.slice(0, 3).map((x) => h('li', {}, x))) : null,
    brief ? h('div', { class: 'faint small' }, `Evening summary of ${short(brief.date)}`) : null);

  // latest headlines
  const items = (news?.items || []).slice().sort((a, b) => (b.time > a.time ? 1 : -1)).slice(0, 7);
  const newsCard = card('Latest news', { cls: 's7', link: ['All news', '#/news/feed'] },
    h('div', { class: 'hnews' }, ...items.map((it) => h('a', { class: 'hn', href: it.link, target: '_blank', rel: 'noopener' },
      h('span', { class: 'td ' + (it.s > 0.2 ? 'pos' : it.s < -0.2 ? 'neg' : 'mid'), title: `Tone ${it.s > 0 ? '+' : ''}${(+it.s).toFixed(2)} (finance language model, −1 to +1)` }),
      h('span', { class: 'tt' }, it.title), h('span', { class: 'src' }, `${it.source} · ${String(it.time).slice(11, 16)} ${short(String(it.time).slice(0, 10))}`)))),
    h('div', { class: 'faint small' }, 'Dot colour is the tone of the headline: green positive, red negative, grey mixed.'));

  // the visitor's own things
  const wl = (me.watch || []).slice(0, 6);
  const wlRows = wl.map((t) => { const q = Q(t); return h('a', { class: 'mrow', href: `#/stock/quote?s=${encodeURIComponent(t)}` },
    h('span', { class: 't' }, t, h('small', {}, names.get(t)?.n || '')), h('span', { class: 'num' }, q ? inr(q.p) : '–'), h('span', { class: 'num ' + tone(q && q.prev ? q.p / q.prev - 1 : null) }, q && q.prev ? chg(q.p / q.prev - 1) : '')); });
  const lab = me.lab && Array.isArray(me.lab.h) && me.lab.h.length ? me.lab : null;
  let labLine;
  if (lab) {
    let day = 0, covered = 0;
    for (const x of lab.h) { const q = x.q > 0 ? Q(x.id) : null; if (q && q.prev && !x.id.startsWith('US:')) { day += x.q * (q.p - q.prev); covered++; } }
    labLine = h('a', { class: 'mine', href: '#/plab/build' }, h('b', {}, 'Portfolio'),
      h('span', {}, `${lab.h.length} holding${lab.h.length > 1 ? 's' : ''}${lab.value ? ' · Rs ' + Math.round(lab.value).toLocaleString('en-IN') : ''}`),
      covered && (lab.mode || 'q') === 'q' ? h('span', { class: 'num ' + tone(day) }, `${day >= 0 ? '+' : '−'}Rs ${Math.abs(Math.round(day)).toLocaleString('en-IN')} on the day`) : null);
  } else labLine = h('a', { class: 'mine cta', href: '#/plab/build' }, h('b', {}, 'Portfolio'), h('span', {}, 'Add what you hold to see its return and risk →'));
  const A = me.paper?.in;
  let paperLine;
  if (A) {
    let val = A.cash;
    for (const [t, p] of Object.entries(A.pos || {})) { const q = Q(t); val += p.q * (q ? q.p : p.avg); }
    const r = val / A.cash0 - 1;
    paperLine = h('a', { class: 'mine', href: '#/paper/trade' }, h('b', {}, 'Paper account'), h('span', {}, `Rs ${Math.round(val).toLocaleString('en-IN')} · ${Object.keys(A.pos || {}).length} positions`), h('span', { class: 'num ' + tone(r) }, chg(r)));
  } else paperLine = h('a', { class: 'mine cta', href: '#/paper/trade' }, h('b', {}, 'Paper trading'), h('span', {}, 'Practise with Rs 10 lakh of virtual money →'));
  const mineCard = card('Your FinZoid', { cls: 's5', link: ['Edit watchlist', '#/me/watch'] },
    h('div', { class: 'mh' }, 'Watchlist'), wlRows.length ? h('div', {}, ...wlRows) : h('p', { class: 'faint' }, 'Nothing on your watchlist yet.'),
    h('div', { class: 'mines' }, labLine, paperLine),
    h('div', { class: 'faint small' }, 'Saved only in this browser.'));

  // every tool, grouped as in the menu
  const dir = h('section', { class: 'hdir' }, h('h2', {}, 'Everything in FinZoid'),
    h('div', { class: 'hdir-g' }, ...SECTIONS.filter((s) => s.label).map((s) => h('div', { class: 'hdir-s' }, h('h4', {}, s.label),
      ...s.items.map((it) => h('a', { href: `#/${it.id}` }, h('b', {}, it.label), h('span', {}, DESC[it.id] || '')))))));

  const about = h('section', { class: 'habout' },
    h('div', {}, h('h3', {}, 'Made by Sumukha K Nayak'),
      h('p', {}, 'FinZoid started from four research projects at BITS Pilani: rough volatility in Indian index options, a default model for Indian companies, and two corporate finance cases (Sun Pharma and Organon, Deepak Nitrite). Their results and methods are kept in full under Research.'),
      h('div', { class: 'hjobs' }, h('a', { class: 'btn', href: '#/about/research' }, 'Research findings'), h('a', { class: 'btn', href: '#/about' }, 'About FinZoid'))),
    h('div', { class: 'hinstall' }, h('p', {}, 'Use FinZoid like an app on your phone or computer.'), installButton('btn primary', 'Install FinZoid')));

  root.append(h('div', { class: 'hstack' }, hero, strip,
    h('div', { class: 'hgrid' }, moversCard, mood, newsCard, mineCard), dir, about));
}

// ------------------------------------------------------------------ research findings (under About)
const FINDINGS = [
  ['0.12', 'Hurst exponent of NIFTY volatility after removing range noise', 'Naive estimate 0.057. Options say 0.128. Volatility is rough, but less rough than it first looks.'],
  ['+7.0%', 'One-day forecast gain of M7 over HAR-X, NIFTY 50', 'Diebold–Mariano p = 0.003. Bank Nifty +5.2% (p = 0.001).'],
  ['1.9 vs 4–9 d', 'Half-life of overnight vs own-session news', 'Volatility forgets the gap in about two days and remembers its own shocks for a week.'],
  ['0.89', 'AUC of the Merton default model among indebted companies', '136 NSE companies, 13 real defaults 2017–2021, median warning 13 months.'],
  ['Rs 2,050 cr', '99.9% one-year loss on a Rs 23,572 cr loan book', 'Against Rs 59 cr expected loss and Rs 723 cr Basel IRB capital.'],
  ['1.3x', 'Rise in provisions under RBI\'s 2027 ECL rules', 'Rs 79 cr under the old 0.40% rule to Rs 103 cr. Loan by loan: Rs 134 cr.'],
  ['56%', 'Share of 20,000 simulations where Organon is worth less than Sun paid', 'EPS rises 4.6% in FY28 and 32% by FY30, yet value is about zero.'],
  ['28.3%', 'Return Deepak Nitrite\'s new plant must earn to justify the share price', 'That needs a 46% margin. The old business never beat 24.7%.'],
];

const MODS = [
  { id: 'vol', title: 'Volatility', text: 'Measurement noise and the Hurst exponent, a rough-path simulator, news memory, the forecasting race, the NSE option surface and a volatility-targeting backtest.' },
  { id: 'credit', title: 'Credit risk', text: 'Merton distance to default for 122 loans, a firm monitor with real defaults, a Vasicek loss simulator, stress tests, RBI expected credit loss staging and wrong-way counterparty risk.' },
  { id: 'risk', title: 'Market risk', text: 'VaR and expected shortfall backtests with Kupiec and Christoffersen tests on 18 NSE, gold and global series, correlation regimes and historical stress replays.' },
  { id: 'corp', title: 'Valuation', text: 'DCF and reverse DCF for any company, sensitivity grids, Monte Carlo, DDM, residual income, EVA and APV, a merger lab, capex appraisal and real options.' },
  { id: 'invest', title: 'Asset allocation', text: 'Portfolio optimisers with out-of-sample tests and Black–Litterman, and a market regime monitor.' },
];

async function research(root) {
  const C = colors();
  const intro = h('div', { class: 'read' },
    h('p', {}, 'FinZoid began as four research projects by Sumukha K Nayak: rough volatility on NIFTY and Bank Nifty, a credit risk model of Indian companies with RBI\'s new expected credit loss rules, and two corporate finance cases (Sun Pharma buying Organon, and what Deepak Nitrite\'s share price assumes). Each project is rebuilt here as a tool you can change. These are the main results.'));
  const strip = kpis([
    { l: 'Hurst exponent, NIFTY', v: '0.117', tone: 'acc', d: 'noise-corrected' },
    { l: 'M7 gain vs HAR-X', v: '+7.05%', tone: 'pos', d: '1 day, p = 0.003' },
    { l: 'Default model AUC', v: '0.89', d: 'indebted firms' },
    { l: 'Loan book 99.9% loss', v: 'Rs 2,050 cr', d: 'EL Rs 59 cr' },
    { l: 'Organon value < price', v: '56%', tone: 'neg', d: 'of 20,000 runs' },
    { l: 'Deepak plant return needed', v: '28.3%', tone: 'neg', d: 'vs 15% base' },
  ]);
  const find = h('section', { class: 'panel s8' },
    h('div', { class: 'panel-h' }, h('h3', {}, 'Key findings'), h('div', { class: 'actions' }), badge('real')),
    h('div', { class: 'panel-b' }, ...FINDINGS.map(([big, t, s]) => h('div', { class: 'finding' }, h('div', { class: 'big' }, big), h('div', { class: 't' }, t, h('span', {}, s))))));
  const how = h('section', { class: 'panel s4' },
    h('div', { class: 'panel-h' }, h('h3', {}, 'How to read the labels')),
    h('div', { class: 'panel-b' }, h('div', { class: 'stack', style: { gap: '8px' } },
      h('div', {}, badge('real'), ' numbers taken directly from the project outputs'),
      h('div', {}, badge('live'), ' recomputed in your browser from real market or project data'),
      h('div', {}, badge('sim'), ' synthetic paths or illustrative inputs'),
      h('div', {}, badge('ext'), ' tools added on top of the original projects')),
      h('div', { class: 'read', style: { marginTop: '12px' } }, h('p', {}, 'The data: NSE prices from 2010, 205,000 option quotes, balance sheets of 136 companies, 13 dated defaults, and SEC and NSE filings. Results that did not work out are shown too. Each tool names the authors of the theory it uses.'))));
  const cards = MODS.map((m) => {
    const sp = h('div', { class: 'spark' });
    const a = h('a', { class: 'mod-card', href: `#/${m.id}` }, h('h4', {}, m.title), sp, h('p', {}, m.text), h('div', { class: 'go' }, 'Open →'));
    a._spark = sp;
    return a;
  });
  root.append(h('div', { class: 'stack' }, intro, strip, h('div', { class: 'cards5' }, ...cards), h('div', { class: 'grid' }, find, how)));

  const sparkLayout = { margin: { l: 0, r: 0, t: 0, b: 0 }, xaxis: { visible: false }, yaxis: { visible: false }, showlegend: false, hovermode: false };
  const cfg = { displayModeBar: false, staticPlot: true };
  load('vol_series').then((d) => {
    const s = d.NIFTY50, n = s.h.length, x = [], y = [];
    for (let i = Math.max(0, n - 1500); i < n; i += 3) { const r = Math.log(s.h[i] / s.l[i]); if (r > 0) { x.push(s.date[i]); y.push((r / Math.sqrt(4 * Math.log(2))) * Math.sqrt(252) * 100); } }
    draw(cards[0]._spark, [line(x, y, '', C.accent, { line: { width: 1, color: C.accent } })], sparkLayout, cfg);
  }).catch(() => {});
  load('credit_book').then((d) => {
    const Ld = d.tables.loss_distribution_current;
    draw(cards[1]._spark, [{ type: 'bar', x: Ld.loss_from.slice(1, 60), y: Ld.simulations.slice(1, 60), marker: { color: withAlpha(C.c[0], 0.8) } }], { ...sparkLayout, bargap: 0.1, yaxis: { visible: false, type: 'log' } }, cfg);
  }).catch(() => {});
  load('market').then((d) => {
    const v = d.series['NIFTY 50'];
    draw(cards[2]._spark, [line(d.date, v, '', C.c[2], { line: { width: 1, color: C.c[2] }, fill: 'tozeroy', fillcolor: withAlpha(C.c[2], 0.08) })], { ...sparkLayout, yaxis: { visible: false, range: [Math.min(...v) * 0.9, Math.max(...v) * 1.02] } }, cfg);
  }).catch(() => {});
  load('corp').then((d) => {
    draw(cards[3]._spark, [{ type: 'histogram', x: d.dn_sim, nbinsx: 40, marker: { color: withAlpha(C.c[4], 0.8) } }], { ...sparkLayout, bargap: 0.08 }, cfg);
  }).catch(() => {});
  load('market').then((d) => {
    const g = d.series['GOLD (GOLDBEES)'], n = d.series['NIFTY 50'], x = [], a = [], b = [];
    let g0 = null, n0 = null;
    d.date.forEach((dt, i) => { if (g[i] == null || n[i] == null) return; if (g0 == null) { g0 = g[i]; n0 = n[i]; } x.push(dt); a.push(g[i] / g0); b.push(n[i] / n0); });
    draw(cards[4]._spark, [line(x, a, '', C.c[3], { line: { width: 1, color: C.c[3] } }), line(x, b, '', C.c[0], { line: { width: 1, color: C.c[0] } })], sparkLayout, cfg);
  }).catch(() => {});
}
