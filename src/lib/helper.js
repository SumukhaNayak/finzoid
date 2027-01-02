// FinZoid help: a panel that answers plain questions from FinZoid's own guides, glossary, data and site notes.
// It matches the words of the question against those sources; it does not generate text.
import { h } from './ui.js';
import { icon } from './icons.js';
import { load } from './data.js';
import { GLOSSARY } from './glossary.js';
import { GUIDES } from './guides.js';
import { searchIndex, rankIndex } from './search.js';

// Questions about the site itself. k: words that point to the answer.
const FAQ = [
  { k: ['sign', 'login', 'log', 'account', 'google', 'password'], q: 'How do I sign in?', a: 'Sign in with Google or an email link on the welcome page. Your watchlist, portfolio, paper accounts, alerts and profile are then saved to your account and appear on any device where you sign in.', l: [['Profile', '#/profile']] },
  { k: ['saved', 'backup', 'export', 'import'], q: 'Where is my data saved, and can I back it up?', a: 'Everything you enter is kept in this browser and, when you are signed in, in your account. Watchlist → Settings and backup lets you export it to a file, import it again or clear it.', l: [['Settings and backup', '#/me/settings']] },
  { k: ['delay', 'delayed', 'realtime', 'stale', 'fresh', 'updated'], q: 'How fresh are the prices?', a: 'While NSE is open, prices are delayed by up to about 15 minutes and refresh every few minutes. Outside market hours FinZoid shows the last close, and each page says which day it is from. The full evening data arrives after about 8 pm IST on weekdays.', l: [['Market Today', '#/today/brief']] },
  { k: ['advice', 'recommend', 'recommendation', 'sebi', 'tip', 'tips'], q: 'Does FinZoid give investment advice?', a: 'No. FinZoid is a student research and learning project. Rule outputs such as Add or Exit are the mechanical result of published rules, not recommendations. The author is not registered with SEBI.', l: [['Disclaimer and privacy', '#/legal']] },
  { k: ['app', 'android', 'apk', 'install', 'iphone', 'ios', 'phone', 'mobile'], q: 'Is there an app?', a: 'On Android, install the FinZoid app file from the About page; it updates itself. On an iPhone, open the site in Safari, tap Share and then Add to Home Screen.', l: [['About', '#/about/about']] },
  { k: ['python', 'api', 'csv', 'json', 'excel', 'download data'], q: 'Can I download the data or use it in Python?', a: 'Yes. Data and API lets you build a CSV or JSON of prices and returns, and the FinZoid Python library reads the same files.', l: [['Prices and returns', '#/data/builder'], ['API and Python', '#/data/api']] },
  { k: ['paper', 'virtual', 'fake'], q: 'How does paper trading work?', a: 'You get Rs 10 lakh of practice money for India and $10,000 for the US. Orders fill at the next price published after the order, with real charges, so the results are realistic. No real money is involved.', l: [['Paper Trading', '#/paper/trade'], ['Rules and charges', '#/paper/rules']] },
  { k: ['alert', 'alerts', 'notify', 'notification'], q: 'How do price alerts work?', a: 'Add an alert for a price or a percentage move. Alerts are checked each time you open FinZoid and on every new delayed price while it is open.', l: [['Price alerts', '#/me/alerts']] },
  { k: ['pdf', 'print'], q: 'How do I get a PDF report of my portfolio?', a: 'Enter your holdings in Portfolio, then open the Report tab. It makes a full report and a plain-language report as PDFs in your browser.', l: [['Portfolio report', '#/plab/report']] },
  { k: ['broker', 'zerodha', 'groww', 'upstox', 'angel', 'demat'], q: 'Can I import my holdings from my broker?', a: 'Yes. Download your holdings as a CSV from Zerodha Console, Groww, Upstox or Angel One, then use "Import from my broker" in Portfolio → Enter holdings.', l: [['Enter holdings', '#/plab/build']] },
  { k: ['author', 'contact', 'feedback', 'bug', 'made finzoid', 'who made'], q: 'Who made FinZoid, and how do I report a problem?', a: 'FinZoid is made by Sumukha K Nayak. To report a wrong number or a broken page, use "Report a problem" at the bottom of any page.', l: [['About', '#/about/about']] },
  { k: ['cost', 'free', 'pay', 'paid', 'subscription', 'charge'], only: true, q: 'Does FinZoid cost anything?', a: 'No. FinZoid is free, has no adverts and does not sell anything.', l: [] },
  { k: ['theme', 'dark', 'light', 'colour', 'color'], q: 'How do I switch between dark and light?', a: 'Use the sun or moon button in the top bar. Until you choose, FinZoid follows your device setting.', l: [] },
];
// Common requests and the tool that answers each. Each pattern that matches adds its weight.
const INTENTS = [
  ['plab/risk', [[/\b(risk|risky|var|lose|loss|losses|bad day|crash)\b/, 2], [/\b(portfolio|holdings|my)\b/, 1]]],
  ['plab/stress', [[/\b(crash|crisis|covid|2008|stress|shock)\b/, 2], [/\b(portfolio|holdings|my)\b/, 0.5]]],
  ['plab/perf', [[/\b(portfolio|holdings)\b/, 1.5], [/\b(return|returns|perform|performance|beat|beaten|doing)\b/, 1]]],
  ['plab/build', [[/\b(add|enter|track|import) (my )?(holdings|portfolio|stocks|shares)\b/, 3]]],
  ['plab/sip', [[/\bsip\b/, 2.5], [/\b(grown|grow|backtest|past)\b/, 0.5]]],
  ['plab/goal', [[/\b(goal|target amount|retire|retirement|crore by|reach|child|education|house)\b/, 2.5]]],
  ['plan/loans', [[/\b(emi|loan|loans|home loan|prepay|prepayment|mortgage)\b/, 3]]],
  ['plan/bonds', [[/\b(bond|bonds|yield|duration|convexity|coupon|g-sec|gsec)\b/, 3]]],
  ['plan/planner', [[/\b(how to invest|where to invest|start investing|beginner|asset mix|allocation|new to investing|first investment|how should i invest)\b/, 3]]],
  ['stock/compare', [[/\b(compare|comparison|versus|vs)\b/, 3]]],
  ['stock/screen', [[/\b(screen|screener|filter|find stocks|cheap stocks|low pe|high roe|undervalued)\b/, 3]]],
  ['stock/analyse', [[/\b(short trade|swing trade|target and stop|stop loss|hit rate|breakeven|mtf|margin)\b/, 3]]],
  ['stock/map', [[/\b(heatmap|heat map|market map)\b/, 3]]],
  ['stock/rotation', [[/\b(sector rotation|rotation|sectors gaining|strong sectors)\b/, 3]]],
  ['stock/season', [[/\b(season|seasonal|seasonality|best month|which month|day of the week)\b/, 3]]],
  ['stock/events', [[/\b(dividend|dividends|results|earnings|ex-date|ex date)\b/, 2.5]]],
  ['stock/liq', [[/\b(liquid|liquidity|illiquid|spread|impact cost)\b/, 3]]],
  ['options/builder', [[/\b(option|options|straddle|strangle|spread|iron condor|covered call|payoff)\b/, 2.5]]],
  ['options/greeks', [[/\b(greek|greeks|delta|gamma|theta|vega)\b/, 3]]],
  ['options/iv', [[/\b(implied volatility|iv rank|iv|skew|cheap options|expensive options)\b/, 3]]],
  ['tech/chart', [[/\b(chart|candle|candles|candlestick|indicator|indicators|bollinger|macd|support|resistance)\b/, 2]]],
  ['tech/test', [[/\b(crossover|trading rule|backtest|back test|strategy tester|moving average)\b/, 2.5]]],
  ['tech/scan', [[/\b(scanner|scan|52-week high|52 week high|breakout|breakouts)\b/, 3]]],
  ['news/feed', [[/\b(news|headline|headlines)\b/, 2]]],
  ['news/pulse', [[/\b(mood|sentiment)\b/, 2.5]]],
  ['data/mf', [[/\b(mutual fund|mutual funds|fund|funds|nav|index fund)\b/, 2]]],
  ['paper/trade', [[/\b(practise|practice|paper trad|virtual money|try trading|learn trading|demo)\w*/, 2.5]]],
  ['paper/history', [[/\b(capital gains|tax|stcg|ltcg)\b/, 2.5]]],
  ['me/watch', [[/\b(watchlist|watch list|follow)\b/, 3]]],
  ['me/alerts', [[/\b(alert|alerts|notify)\b/, 3]]],
  ['today/brief', [[/\b(market today|today's market|gainers|losers|movers|what happened|market doing|market up|market down)\b/, 2.5]]],
  ['today/flows', [[/\b(fii|fiis|dii|diis|foreign investors|flows|institution)\b/, 3]]],
  ['today/volfc', [[/\b(volatility forecast|how much will .* move|tomorrow|vix)\b/, 2]]],
  ['today/credit', [[/\b(default|defaults|credit stress|bankrupt|distress)\b/, 2.5]]],
  ['credit/book', [[/\b(credit risk|loan book|expected loss|pd|lgd)\b/, 2.5]]],
  ['corp/engine', [[/\b(valuation|value a company|dcf|intrinsic|fair value|worth|undervalued|overvalued)\b/, 2.5]]],
  ['corp/ma', [[/\b(merger|acquisition|takeover|accretion)\b/, 3]]],
  ['climate/rank', [[/\b(emission|emissions|carbon|climate|co2|esg|green)\b/, 3]]],
  ['algo/results', [[/\b(algo|algorithm|machine learning|ml model|trading system|bot)\b/, 3]]],
  ['risk/var', [[/\b(var backtest|kupiec|value at risk)\b/, 3]]],
  ['vol/rough', [[/\b(rough volatility|hurst|roughness)\b/, 3]]],
  ['data/builder', [[/\b(download|historical data|price history|csv)\b/, 2]]],
];
function intentFor(q) {
  let best = null, bs = 0;
  for (const [key, pats] of INTENTS) {
    let sc = 0, core = false;
    pats.forEach(([re, w], i) => { if (re.test(q)) { sc += w; if (i === 0) core = true; } });
    if (core && sc > bs) { bs = sc; best = key; }
  }
  return best && bs >= 2 ? best : null;
}
function intentAnswer(key, lead) {
  const G = GUIDES[key] || {};
  const label = toolLabel(key);
  return { title: G.q || label, text: (lead ? lead + ' ' : '') + `${label} answers this. How to use it:`, steps: (G.steps || []).map((x) => x[1]), links: [[`Open ${label.split(' → ').pop()}`, '#/' + key]] };
}
let LABELS = null;
function toolLabel(key) { return (LABELS && LABELS[key]) || key; }
const ADVICE = /\b(should i (buy|sell|invest)|which (stock|share|fund)s? (to|should)|best (stock|share|fund)s?|will .* (go up|rise|fall)|good (stock|buy)|multibagger|target price)\b/;
const WALK = /\b(this page|walk me|show me around|guide me|how (do|to) (i )?use (this|it)|where do i start|what can i do here)\b/;
const DEFINE = /^(what is|what's|what are|what does|meaning of|define|explain)\b/;
const STOP = new Set(['what', 'is', 'the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'how', 'do', 'does', 'i', 'my', 'me', 'can', 'it', 'this', 'are', 'was', 'be', 'with', 'about', 'today', 'price', 'doing', 'stock', 'share', 'show', 'tell', 'much', 'now', 'please', 'meaning', 'define', 'explain', 'whats']);
const ALIAS = { nifty: 'NIFTY50', 'nifty 50': 'NIFTY50', 'bank nifty': 'BANKNIFTY', banknifty: 'BANKNIFTY', sensex: 'SENSEX', vix: 'INDIAVIX', 'india vix': 'INDIAVIX', gold: 'GOLDBEES', dollar: 'USDINR', rupee: 'USDINR' };
const START = ['How is the NIFTY doing?', 'What is a Sharpe ratio?', 'What will my loan EMI be?', 'Is my portfolio risky?', 'Show me around this page', 'How fresh are the prices?'];

let panel = null, uni = null;
const fmtDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const inr = (v) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

// Last price with the same rule as the rest of the site: daily closes, plus today's delayed price when it is newer.
async function lastPrice(t) {
  const [cal, px] = await Promise.all([load('portal/cal'), load('portal/px/' + t)]);
  const all = px.c.map((v, i) => [cal[px.s + i], v]).filter((x) => x[0] && x[1] != null);
  let live = null;
  try {
    const L = await import('./live.js'); await L.ready(); const q = L.quote(t);
    if (q && q.date && q.date >= all[all.length - 1][0]) {
      if (q.date > all[all.length - 1][0]) all.push([q.date, q.p]); else all[all.length - 1][1] = q.p;
      // a delayed price during the session; after the close the last price is that day's close
      if (q.open) live = L.timeLabel(q.ts, 'in');
    }
  } catch (e) { /* no live feed */ }
  const n = all.length - 1;
  return { p: all[n][1], d: all[n][0], c: all[n][1] / all[n - 1][1] - 1, live, y: n > 250 ? all[n][1] / all[n - 250][1] - 1 : null };
}

function findSeries(q) {
  if (!uni) return null;
  for (const [k, t] of Object.entries(ALIAS).sort((a, b) => b[0].length - a[0].length)) if (new RegExp('\\b' + k + '\\b').test(q)) return uni.find((u) => u.t === t) || null;
  const words = q.replace(/[^a-z0-9& ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
  for (const w of words) { const u = uni.find((x) => x.t.toLowerCase() === w); if (u) return u; }
  // the company whose name shares the most words with the question; NIFTY 100 first, then the shorter name
  const long = words.filter((x) => x.length >= 3 && !['ltd', 'limited', 'india', 'bank', 'fund', 'the'].includes(x));
  let best = null, bs = 0;
  for (const x of uni) {
    const nw = x.n.toLowerCase().split(/[^a-z0-9]+/);
    const hit = long.filter((w) => nw.includes(w)).length + words.filter((w) => w === 'bank' && nw.includes('bank')).length * 0.5;
    const sc = hit + (x.g === 'NIFTY 100' ? 0.2 : 0) - x.n.length / 1000;
    if (hit >= 1 && sc > bs) { bs = sc; best = x; }
  }
  return best;
}

function findTerm(q, strict) {
  const clean = q.replace(DEFINE, '').replace(/[?.!]/g, '').replace(/\b(a|an|the)\b/g, ' ').trim();
  if (!clean) return null;
  let best = null, bs = 0;
  for (const [t, area, d] of GLOSSARY) {
    const names = t.toLowerCase().split(/ \(|\)|, | and /).map((s) => s.trim()).filter(Boolean);
    for (const nm of names) {
      const s = nm === clean ? 10 : new RegExp('\\b' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(clean) ? 4 + nm.length / 10 : !strict && nm.length > 3 && clean.includes(nm.slice(0, Math.max(4, nm.length - 2))) ? 2 : 0;
      if (s > bs) { bs = s; best = { t, area, d }; }
    }
  }
  return bs >= (strict ? 4 : 2) ? best : null;
}

function faqFor(q) {
  const words = new Set(q.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/));
  let best = null, bs = 0;
  for (const f of FAQ) { const s = f.k.filter((k) => (k.includes(' ') ? q.includes(k) : words.has(k))).length; if (s > bs) { bs = s; best = f; } }
  return bs ? best : null;
}

async function answer(raw) {
  const q = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!LABELS) { try { const ix = await searchIndex(); LABELS = {}; for (const x of ix) if (x.kind === 'Do') LABELS[x.href.slice(2)] = x.sub; } catch (e) { LABELS = {}; } }
  if (!q || /^(hi|hello|hey|help)\b/.test(q)) return { text: 'Ask about a stock, a term, or what you want to do. For example "How is TCS doing?", "What is VaR?" or "SIP for 10 years".', chips: START };
  if (WALK.test(q)) return { text: 'Here is a walk through this page, one step at a time.', walk: true };
  if (ADVICE.test(q)) return { text: 'FinZoid does not say what to buy or sell, because it is a learning project and not a registered adviser. These tools help you check a stock yourself: the screener finds stocks that meet your conditions, Analysis shows what stands out and past hit rates, and paper trading lets you practise with virtual money.', links: [['Screener', '#/stock/screen'], ['Analysis', '#/stock/analyse'], ['Paper Trading', '#/paper/trade']] };
  const defining = DEFINE.test(q);
  if (defining) { const t = findTerm(q, false); if (t) return { title: t.t, text: t.d, note: t.area, links: [['Glossary', `#/about/glossary?q=${encodeURIComponent(t.t.split(' (')[0])}`]] }; }
  const f = faqFor(q);
  if (f && (!f.only || q.split(/\s+/).length <= 6)) return { title: f.q, text: f.a, links: f.l };
  if (!uni) { try { uni = (await load('portal/universe')).series; } catch (e) { uni = []; } }
  const u = findSeries(q);
  if (u) {
    try {
      const P = await lastPrice(u.t);
      const rs = u.g === 'Index' ? '' : 'Rs ';
      const when = P.live ? `at ${P.live} today (delayed by up to about 15 minutes)` : `at the close on ${fmtDate(P.d)}`;
      const sg = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
      const text = `${u.n} ${u.g === 'Index' ? 'stood at' : 'was'} ${rs}${inr(P.p)} ${when}, ${sg(P.c)} on the day${P.y != null ? ` and ${sg(P.y)} over about a year` : ''}.`;
      const links = u.g === 'Index' ? [['Quote', `#/stock/quote?s=${u.t}`], ['Chart', `#/tech/chart?s=${u.t}`], ['Market Today', '#/today/brief']]
        : [['Quote', `#/stock/quote?s=${u.t}`], ['Analysis', `#/stock/analyse?s=${u.t}`], ['Chart', `#/tech/chart?s=${u.t}`], ['Paper trade', `#/paper/trade?m=in&s=${u.t}`]];
      const it = intentFor(q);
      const top = it ? [[`Open ${toolLabel(it).split(' → ').pop()}`, '#/' + it + (it.startsWith('news/') ? `?q=${encodeURIComponent(u.n.split(' ')[0])}` : '')]] : [];
      return { title: `${u.t} · ${u.n}`, text: top.length ? text + ' The first button opens the page for the rest of your question.' : text, links: [...top, ...links] };
    } catch (e) { /* fall through to the tools */ }
  }
  const it = intentFor(q);
  if (it) return intentAnswer(it);
  const term = findTerm(q, true);
  const ix = await searchIndex();
  const tools = rankTools(ix, q);
  const extra = term ? q.replace(/[?.!,]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w) && !term.t.toLowerCase().includes(w)).length : 9;
  if (term && extra <= 1 && (!tools.length || tools[0].s < 9)) return { title: term.t, text: term.d, note: term.area, links: [['Glossary', `#/about/glossary?q=${encodeURIComponent(term.t.split(' (')[0])}`]] };
  if (tools.length) {
    const [b, ...rest] = tools;
    return { title: b.title, text: `This is answered in ${b.sub}.`, links: [[`Open ${b.sub.split(' → ').pop()}`, b.href]], more: rest.map((x) => [x.title, x.href]) };
  }
  const any = rankIndex(ix.filter((x) => !x.hidden), q.replace(/[?.!,]/g, ' '), 4);
  if (any.length) return { text: 'I could not match that to one tool. These look closest.', more: any.map((x) => [`${x.kind === 'Do' ? '' : x.kind + ': '}${x.title}`, x.href]) };
  return { text: 'I could not find that. Try a company name or ticker, a term such as "beta", or what you want to do, such as "EMI" or "SIP".', chips: START.slice(0, 4) };
}

// The guide questions, first with every word of the question, then with the words that appear anywhere.
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ies|y|s)$/, '') : w);
function rankTools(ix, q) {
  const dos = ix.filter((x) => x.kind === 'Do');
  const words = q.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
  if (!words.length) return [];
  let r = rankIndex(dos, words.join(' '), 3).filter((x) => x.s >= 4);
  if (!r.length) { const some = words.filter((w) => dos.some((x) => x.hay.includes(w))); if (some.length && some.length < words.length) r = rankIndex(dos, some.join(' '), 3).filter((x) => x.s >= 3); }
  return r;
}

export function openHelp(ask) {
  if (panel) { panel.classList.add('on'); panel.querySelector('input').focus(); if (ask) send(ask); return; }
  const log = h('div', { class: 'hp-log', 'aria-live': 'polite' });
  const input = h('input', { type: 'text', placeholder: 'Ask about a stock, a term or a task', 'aria-label': 'Your question', autocomplete: 'off' });
  const form = h('form', { class: 'hp-form', onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (v) { input.value = ''; send(v); } } },
    input, h('button', { type: 'submit', class: 'btn primary sm' }, 'Ask'));
  panel = h('div', { class: 'hp on', role: 'dialog', 'aria-label': 'FinZoid help' },
    h('div', { class: 'hp-h' }, h('div', {}, h('b', {}, 'FinZoid help'), h('span', {}, 'Answers come from FinZoid\'s own guides, glossary and market data. It matches the words you type, so short questions work best.')),
      h('button', { type: 'button', class: 'hp-x', 'aria-label': 'Close help', onclick: closeHelp }, icon('close'))),
    log, form);
  document.body.append(panel);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHelp(); });
  bot({ text: 'Ask me about a stock, a finance term or what you want to do on FinZoid.', chips: START });
  input.focus();
  if (ask) send(ask);

  function bot(r) {
    const links = (r.links || []).map(([t, href]) => h('a', { class: 'btn sm', href, onclick: () => { if (window.innerWidth < 700) closeHelp(); } }, t));
    const walk = r.walk ? h('button', { type: 'button', class: 'btn primary sm', onclick: () => { closeHelp(); window.dispatchEvent(new Event('finzoid-walk')); } }, 'Start the walk-through') : null;
    const more = r.more?.length ? h('ul', { class: 'hp-more' }, ...r.more.map(([t, href]) => h('li', {}, h('a', { href }, t)))) : null;
    const chips = r.chips ? h('div', { class: 'hp-chips' }, ...r.chips.map((c) => h('button', { type: 'button', onclick: () => send(c) }, c))) : null;
    log.append(h('div', { class: 'hp-m bot' }, r.title ? h('b', {}, r.title) : null, r.note ? h('span', { class: 'hp-note' }, r.note) : null, h('p', {}, r.text),
      r.steps?.length ? h('ol', { class: 'hp-steps' }, ...r.steps.map((t) => h('li', {}, t))) : null,
      links.length || walk ? h('div', { class: 'hp-links' }, walk, ...links) : null, more, chips));
    log.scrollTop = log.scrollHeight;
    if (r.walk) setTimeout(() => { closeHelp(); window.dispatchEvent(new Event('finzoid-walk')); }, 700);
  }
  async function send(text) {
    log.append(h('div', { class: 'hp-m you' }, h('p', {}, text)));
    const wait = h('div', { class: 'hp-m bot wait' }, h('p', {}, 'Looking…'));
    log.append(wait); log.scrollTop = log.scrollHeight;
    let r;
    try { r = await answer(text); } catch (e) { r = { text: 'Something went wrong while looking that up. Please try again.' }; }
    wait.remove(); bot(r);
  }
  panel.send = send;
}
function send(t) { panel?.send(t); }
export function closeHelp() { panel?.classList.remove('on'); }
export const helpOpen = () => !!panel?.classList.contains('on');

export function helpButton() {
  return h('button', { type: 'button', class: 'hp-fab', 'aria-label': 'Open FinZoid help', title: 'Help', onclick: () => (helpOpen() ? closeHelp() : openHelp()) }, icon('help'), h('span', {}, 'Help'));
}
