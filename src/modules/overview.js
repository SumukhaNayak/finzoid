// Home page: today's market, the visitor's own watchlist, portfolio and paper account,
// and a map of every tool. The "Research findings" tab (shown under About) holds the project results.
import { installButton, installed } from '../lib/install.js';
import { h, kpis, badge } from '../lib/ui.js';
import { draw, colors, line, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { getMe } from '../lib/store.js';
import { openSearch } from '../lib/search.js';
import { icon } from '../lib/icons.js';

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

const INDICES = [['NIFTY50', 'NIFTY 50', 'NIFTY 50'], ['BANKNIFTY', 'Bank Nifty', 'NIFTY BANK'], ['NIFTYIT', 'Nifty IT', 'NIFTY IT'], ['INDIAVIX', 'India VIX', 'INDIA VIX'], ['GOLDBEES', 'Gold (GOLDBEES)', 'GOLD (GOLDBEES)'], ['USDINR', 'USD / INR', null]];

// ------------------------------------------------------------------ home (a front page)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };

// The lead chart: six months of the NIFTY 50, with its high and low marked.
function leadChart(D, C) {
  const W = 640, H = 230, pt = 18, pb = 26, pr = 64;
  const lo = Math.min(...C), hi = Math.max(...C), pad = (hi - lo) * 0.12 || 1;
  const X = (i) => (i / (C.length - 1)) * (W - pr), Y = (v) => pt + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - pt - pb);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fp-chart', role: 'img', 'aria-label': `NIFTY 50 over six months, from ${inr(C[0], 0)} to ${inr(C[C.length - 1], 0)}` });
  let last = '';
  D.forEach((d, i) => { const m = d.slice(0, 7); if (m !== last) { last = m; if (i < 8 && i > 0) return; if (i > 3) { svg.append(sv('line', { x1: X(i), x2: X(i), y1: pt, y2: H - pb, class: 'g' })); } const t = sv('text', { x: X(i) + 4, y: H - 8, class: 'ax' }); t.textContent = MON[+d.slice(5, 7) - 1]; svg.append(t); } });
  const path = C.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  svg.append(sv('path', { d: `${path}L${X(C.length - 1)} ${H - pb}L0 ${H - pb}Z`, class: 'ar' }), sv('path', { d: path, class: 'ln' }));
  const mark = (i, label, below) => {
    svg.append(sv('circle', { cx: X(i), cy: Y(C[i]), r: 3, class: 'mk' }));
    const t = sv('text', { x: Math.min(X(i), W - pr - 60), y: Y(C[i]) + (below ? 16 : -9), class: 'an' }); t.textContent = `${label} ${inr(C[i], 0)}`; svg.append(t);
  };
  const iHi = C.indexOf(hi), iLo = C.indexOf(lo);
  if (iHi < C.length - 8) mark(iHi, 'high', false);
  if (iLo < C.length - 8) mark(iLo, 'low', true);
  const n = C.length - 1;
  svg.append(sv('circle', { cx: X(n), cy: Y(C[n]), r: 4.5, class: 'now' }));
  const tl = sv('text', { x: X(n) + 8, y: Y(C[n]) + 4, class: 'nowt' }); tl.textContent = inr(C[n], 0); svg.append(tl);
  return svg;
}

async function home(root) {
  const me = getMe();
  const [L, mk, uni, news, brief, px, cal] = await Promise.all([
    import('../lib/live.js').then(async (L) => { await L.ready(); return L; }).catch(() => null),
    load('market').catch(() => null), load('portal/universe').catch(() => null), load('news').catch(() => null), load('insights/brief').catch(() => null),
    load('portal/px/NIFTY50').catch(() => null), load('portal/cal').catch(() => null)]);
  const Q = (id) => (L ? L.quote(id) : null);
  const names = new Map((uni?.series || []).map((u) => [u.t, u]));

  // the day's numbers
  const qN = Q('NIFTY50');
  const open = !!(L && L.isOpen('in'));
  const lastDay = qN?.date || (mk ? mk.date[mk.date.length - 1] : null);
  let nLvl = qN?.p, nChg = qN && qN.prev ? qN.p / qN.prev - 1 : null;
  let D6 = [], C6 = [];
  if (px && cal) {
    const all = px.c.map((c, i) => [cal[px.s + i], c]).filter((x) => x[0] && x[1] != null);
    if (qN && qN.date && qN.date > all[all.length - 1][0]) all.push([qN.date, qN.p]);
    const six = all.slice(-126); D6 = six.map((x) => x[0]); C6 = six.map((x) => x[1]);
    // once the official close of the day is in, it replaces the last delayed price
    if (nLvl == null || (qN && qN.date === D6[D6.length - 1] && !open)) { nLvl = C6[C6.length - 1]; nChg = C6[C6.length - 1] / C6[C6.length - 2] - 1; }
  }
  const stocks = (uni?.series || []).filter((u) => u.g === 'NIFTY 100' || u.g === 'NIFTY 500');
  const live = stocks.map((u) => { const q = Q(u.t); return q && q.prev ? { t: u.t, n: u.n, g: u.g, p: q.p, c: q.p / q.prev - 1, d: q.date } : null; }).filter(Boolean);
  let movers = null, moversDay = null, adv = null, dec = null;
  const big = live.filter((x) => x.g === 'NIFTY 100');
  if (big.length > 50) {
    const s = big.slice().sort((a, b) => b.c - a.c);
    movers = { up: s.slice(0, 6), dn: s.slice(-6).reverse() }; moversDay = big[0].d;
    adv = live.filter((x) => x.c > 0).length; dec = live.filter((x) => x.c < 0).length;
  } else if (brief) {
    const f = (r) => ({ t: r[0], n: r[1], p: null, c: r[2] / 100 });
    movers = { up: brief.gainers.slice(0, 6).map(f), dn: brief.losers.slice(0, 6).map(f) }; moversDay = brief.date;
    adv = brief.breadth?.adv; dec = brief.breadth?.dec;
  }
  const tot = (adv || 0) + (dec || 0);
  const bq = Q('BANKNIFTY'), vq = Q('INDIAVIX');
  const vix = vq?.p ?? brief?.vol?.vix;

  // the date line
  const today = new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
  const note = L && L.nseNote ? L.nseNote(D6.length ? D6[D6.length - 1] : lastDay) : null;
  const status = open ? `NSE is open. Prices are delayed about 15 minutes, last at ${L.timeLabel(qN.ts, 'in')}.`
    : note ? [note.text, note.lastText && note.lastText !== 'today' ? `The prices below are from the last session, ${note.lastText}` : '', note.shutText].filter(Boolean).join('. ') + '.' : `Prices of the ${short(lastDay)} close.`;

  // the lead: a headline written from the day's numbers
  const verb = nChg == null ? 'is at' : nChg > 0.0005 ? 'rose' : nChg < -0.0005 ? 'fell' : 'was flat at';
  const pc = nChg == null ? '' : Math.abs(nChg * 100).toFixed(2) + '%';
  const headline = nLvl == null ? 'The Indian market, every trading day'
    : open ? (verb === 'rose' ? `NIFTY 50 is up ${pc} at ${inr(nLvl, 0)}` : verb === 'fell' ? `NIFTY 50 is down ${pc} at ${inr(nLvl, 0)}` : `NIFTY 50 is flat at ${inr(nLvl, 0)}`)
    : verb === 'is at' || verb === 'was flat at' ? `NIFTY 50 ${verb} ${inr(nLvl, 0)}` : `NIFTY 50 ${verb} ${pc} to ${inr(nLvl, 0)}`;
  const deck = [
    tot ? `${adv} of ${tot} NIFTY 500 stocks ${open ? 'are' : 'closed'} higher.` : '',
    bq && bq.prev ? `Bank Nifty ${chg(bq.p / bq.prev - 1)}.` : '',
    vix != null ? `India VIX, the market's fear gauge, is at ${inr(vix)}.` : '',
    brief?.regime ? `FinZoid's risk model calls the market ${String(brief.regime).toLowerCase()}.` : '',
  ].filter(Boolean).join(' ');
  const when = open ? `Live · ${L.timeLabel(qN.ts, 'in')}` : note && note.lastText ? (note.lastText === 'today' ? 'Today, at the close' : `Last session · ${note.lastText}`) : short(lastDay);
  const lead = h('section', { class: 'h-lead' },
    h('div', { class: 'h-lead-t' },
      h('div', { class: 'h-date' }, h('span', { class: 'dot' + (open ? ' on' : '') }), h('span', {}, longDay(today)), h('span', { class: 'sep' }, '·'), h('span', {}, when)),
      h('h1', {}, headline + '.'),
      deck ? h('p', { class: 'h-deck' }, deck) : null,
      h('p', { class: 'h-status' }, status),
      h('div', { class: 'h-cta' },
        h('a', { class: 'btn primary', href: '#/today' }, 'See the full day'),
        h('button', { type: 'button', class: 'btn', onclick: () => openSearch() }, icon('search'), 'Look up a stock'))),
    C6.length > 20 ? h('figure', { class: 'h-chart' }, leadChart(D6, C6), h('figcaption', {}, 'NIFTY 50, last six months, daily close')) : null);

  // the board of indices
  const board = h('div', { class: 'h-board' }, ...INDICES.map(([id, label, mkName]) => {
    const q = Q(id);
    let p = null, c = null, path = [];
    if (q) { p = q.p; c = q.prev ? q.p / q.prev - 1 : null; path = q.c || []; }
    else if (mk && mkName && mk.series[mkName]) { const s = mk.series[mkName]; p = s[s.length - 1]; c = p / s[s.length - 2] - 1; path = s.slice(-30); }
    if (id === 'NIFTY50' && nLvl != null) { p = nLvl; c = nChg; }
    if (p == null) return null;
    const href = id === 'USDINR' ? '#/data/builder?t=USDINR' : `#/stock/quote?s=${id}`;
    return h('a', { class: 'h-q', href }, h('span', { class: 'n' }, label), h('span', { class: 'p num' }, inr(p, id === 'USDINR' || id === 'INDIAVIX' || id === 'GOLDBEES' ? 2 : 1)),
      h('span', { class: 'c num ' + tone(c) }, chg(c)), spark(path, (c ?? 0) >= 0));
  }).filter(Boolean));

  // what would you like to do: questions that open the right tool
  const ask = h('section', { class: 'h-ask' },
    h('div', { class: 'h-sec' }, h('h2', {}, 'What would you like to do?'), h('a', { href: '#/tools' }, 'All tools →')),
    h('div', { class: 'h-ask-g' }, ...ASKS.map(([q, line, href, ic, tag]) => h('a', { class: 'h-a', href },
      h('span', { class: 'ic' }, icon(ic)), h('b', {}, q), h('span', { class: 'l' }, line), h('span', { class: 'go' }, tag, ' ', icon('arrow'))))));

  // movers
  const mrow = (x, k) => h('a', { class: 'h-row', href: `#/stock/quote?s=${encodeURIComponent(x.t)}` },
    h('span', { class: 'i num' }, String(k + 1)), h('span', { class: 't' }, x.t, h('small', {}, x.n || names.get(x.t)?.n || '')),
    h('span', { class: 'num' }, x.p != null ? inr(x.p) : ''), h('span', { class: 'num ' + tone(x.c) }, chg(x.c)));
  const colMovers = movers ? h('section', { class: 'h-card' },
    h('div', { class: 'h-card-h' }, h('h3', {}, 'Biggest moves'), h('span', {}, `NIFTY 100 · ${short(moversDay)}`), h('a', { href: '#/stock/map' }, 'Market map →')),
    tot ? h('div', { class: 'h-breadth' },
      h('div', { class: 'bar' }, h('i', { class: 'u', style: { width: `${(100 * adv) / tot}%` } }), h('i', { class: 'd', style: { width: `${(100 * dec) / tot}%` } })),
      h('div', { class: 'bl' }, h('span', { class: 'pos' }, `${adv} rose`), h('span', {}, 'NIFTY 500'), h('span', { class: 'neg' }, `${dec} fell`))) : null,
    h('div', { class: 'h-sub pos' }, 'Up most'), ...movers.up.slice(0, 5).map(mrow),
    h('div', { class: 'h-sub neg' }, 'Down most'), ...movers.dn.slice(0, 5).map(mrow)) : null;

  // the news
  const items = (news?.items || []).slice().sort((a, b) => (b.time > a.time ? 1 : -1)).slice(0, 6);
  const nd = news?.daily?.length ? news.daily[news.daily.length - 1] : null;
  const toneWord = (x) => (x > 0.1 ? 'positive' : x < -0.1 ? 'negative' : 'mixed');
  const colWire = h('section', { class: 'h-card' },
    h('div', { class: 'h-card-h' }, h('h3', {}, 'In the news'), h('span', {}, nd ? `Tone of ${short(nd[0])}: ${toneWord(nd[1])}` : 'Latest headlines'), h('a', { href: '#/news/feed' }, 'All news →')),
    ...items.map((it, k) => h('a', { class: 'fp-story' + (k === 0 ? ' top' : ''), href: it.link, target: '_blank', rel: 'noopener' },
      h('span', { class: 'src' }, h('i', { class: 'td ' + (it.s > 0.2 ? 'pos' : it.s < -0.2 ? 'neg' : 'mid'), title: `Tone ${it.s > 0 ? '+' : ''}${(+it.s).toFixed(2)}` }), `${it.source} · ${String(it.time).slice(11, 16)}`),
      h('span', { class: 'tt' }, it.title))),
    h('p', { class: 'h-key' }, h('i', { class: 'td pos' }), 'good news', h('i', { class: 'td neg' }), 'bad news', h('i', { class: 'td mid' }), 'neutral, as scored by a language model'));

  // the visitor's own things
  const wl = (me.watch || []).slice(0, 6);
  const wlRows = wl.map((t) => { const q = Q(t); let p = q ? q.p : null, c = q && q.prev ? q.p / q.prev - 1 : null; if (t === 'NIFTY50' && nLvl != null) { p = nLvl; c = nChg; } return h('a', { class: 'h-row w', href: `#/stock/quote?s=${encodeURIComponent(t)}` },
    h('span', { class: 't' }, t), h('span', { class: 'num' }, p != null ? inr(p) : '–'), h('span', { class: 'num ' + tone(c) }, chg(c))); });
  const lab = me.lab && Array.isArray(me.lab.h) && me.lab.h.length ? me.lab : null;
  let labBox;
  if (lab) {
    let day = 0, covered = 0;
    for (const x of lab.h) { const q = x.q > 0 ? Q(x.id) : null; if (q && q.prev && !x.id.startsWith('US:')) { day += x.q * (q.p - q.prev); covered++; } }
    labBox = h('a', { class: 'h-stat', href: '#/plab/track' }, h('span', { class: 'l' }, `Your portfolio · ${lab.h.length} holding${lab.h.length > 1 ? 's' : ''}`),
      h('b', { class: 'num' }, lab.value ? 'Rs ' + Math.round(lab.value).toLocaleString('en-IN') : 'Weights only'),
      covered && (lab.mode || 'q') === 'q' ? h('span', { class: 'num ' + tone(day) }, `${day >= 0 ? '+' : '−'}Rs ${Math.abs(Math.round(day)).toLocaleString('en-IN')} on the day`) : null);
  } else labBox = h('a', { class: 'h-stat cta', href: '#/plab/build' }, h('span', { class: 'l' }, 'Your portfolio'), h('b', {}, 'Add what you own'), h('span', {}, 'Type each stock and quantity, and see its return and risk →'));
  const A = me.paper?.in;
  let paperBox;
  if (A) {
    let val = A.cash;
    for (const [t, p] of Object.entries(A.pos || {})) { const q = Q(t); val += p.q * (q ? q.p : p.avg); }
    const r = val / A.cash0 - 1;
    paperBox = h('a', { class: 'h-stat', href: '#/paper/trade' }, h('span', { class: 'l' }, `Practice account · ${Object.keys(A.pos || {}).length} positions`),
      h('b', { class: 'num' }, 'Rs ' + Math.round(val).toLocaleString('en-IN')), h('span', { class: 'num ' + tone(r) }, chg(r) + ' since you started'));
  } else paperBox = h('a', { class: 'h-stat cta', href: '#/paper/trade' }, h('span', { class: 'l' }, 'Practice account'), h('b', {}, 'Rs 10,00,000 to practise with'), h('span', {}, 'Buy and sell at real prices with virtual money →'));
  const colDesk = h('section', { class: 'h-card' },
    h('div', { class: 'h-card-h' }, h('h3', {}, 'Yours'), h('span', {}, 'saved to your account'), h('a', { href: '#/me/watch' }, 'Watchlist →')),
    labBox, paperBox,
    h('div', { class: 'h-sub' }, 'Watchlist'),
    wlRows.length ? h('div', {}, ...wlRows) : h('p', { class: 'faint small' }, 'Nothing here yet. Press ☆ on any stock page to follow it.'));

  // first visit: a short tour of how the site works
  let toured = false; try { toured = !!localStorage.getItem('finzoid-toured'); } catch (e) { /* private */ }
  const newHere = toured ? null : h('section', { class: 'h-new' },
    h('div', {}, h('b', {}, 'New to FinZoid?'), h('span', {}, ' A 20-second tour shows where things are and how each page explains itself.')),
    h('div', { class: 'row-flex' }, h('button', { type: 'button', class: 'btn primary', onclick: () => window.dispatchEvent(new CustomEvent('finzoid-tour')) }, 'Show me around'),
      h('button', { type: 'button', class: 'btn ghost', onclick: (e) => { try { localStorage.setItem('finzoid-toured', '1'); } catch (x) { /* private */ } e.target.closest('.h-new').remove(); } }, 'No thanks')));

  const colophon = h('section', { class: 'h-colo' },
    h('p', {}, h('b', {}, 'Made by Sumukha K Nayak.'), ' FinZoid grew out of research projects at BITS Pilani on rough volatility in Indian index options, a default model for Indian companies and two corporate finance cases. ',
      h('a', { href: '#/about/research' }, 'Read the findings'), ' · ', h('a', { href: '#/about' }, 'About FinZoid')),
    installed() ? null : installButton('btn', 'Install FinZoid'));

  root.append(h('div', { class: 'hm' }, newHere, lead, board, ask, h('div', { class: 'h-cols' }, colMovers, colWire, colDesk), colophon));
}

// The questions on the home page: [question, what it opens, address, icon, tool name]
const ASKS = [
  ['How is the market doing today?', 'Index moves, gainers and losers, and tomorrow\'s risk.', '#/today', 'today', 'Market Today'],
  ['What is this stock doing?', 'Price, ratios, risk, news and peers of any NIFTY 500 share.', '#/stock/quote', 'stock', 'Stocks'],
  ['How is my portfolio doing?', 'Type what you hold and see its return, risk and a score out of 10.', '#/plab/build', 'plab', 'Portfolio'],
  ['Can I practise without real money?', 'Rs 10 lakh of virtual money, real prices and real charges.', '#/paper/trade', 'paper', 'Paper Trading'],
  ['Will my SIP reach my goal?', 'The chance of reaching a target amount, and the SIP you need.', '#/plab/goal', 'sip', 'Goal planner'],
  ['What will my loan EMI be?', 'EMI, total interest and what a prepayment saves.', '#/plan/loans', 'calc', 'Loans and EMI'],
  ['What is the news saying?', 'Headlines scored as good or bad, and the market mood.', '#/news/feed', 'news', 'News'],
  ['What would an option strategy pay?', 'Profit or loss at expiry on real NSE option prices.', '#/options/builder', 'options', 'Options'],
];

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
      h('div', {}, badge('sim'), ' synthetic paths or illustrative inputs'),
      h('div', {}, 'Panels without a label are computed in your browser from current market or project data.')),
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
