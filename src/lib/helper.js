// FinZoid help: a panel that answers plain questions from FinZoid's own guides, glossary, data and site notes.
// It matches the question against those sources, by its words and, once loaded, by its meaning (meaning.js).
// It does not generate text: every answer is a guide, a glossary entry, a site note or a price from the data.
import { h } from './ui.js';
import { icon } from './icons.js';
import { load } from './data.js';
import { GLOSSARY } from './glossary.js';
import { GUIDES } from './guides.js';
import { searchIndex, rankIndex } from './search.js';
import { FAQ } from './helpcorpus.js';
import { loadMeaning, nearest, meaningState, onMeaning, canLoad } from './meaning.js';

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
  ['stock/screen', [[/\b(screen|screener|filter|find stocks|cheap stocks|low pe|high roe|undervalued|query)\b/, 3], [/\b(pe|roe|pb)\s*[<>]/, 4]]],
  ['stock/analyse', [[/\b(short trade|swing trade|target and stop|stop loss|hit rate|breakeven|mtf|margin)\b/, 3]]],
  ['stock/map', [[/\b(heatmap|heat map|market map)\b/, 3]]],
  ['stock/rotation', [[/\b(sector rotation|rotation|sectors gaining|strong sectors)\b/, 3]]],
  ['stock/season', [[/\b(season|seasonal|seasonality|best month|which month|day of the week)\b/, 3]]],
  ['stock/events', [[/\b(dividend|dividends|results|earnings|ex-date|ex date)\b/, 2.5]]],
  ['stock/liq', [[/\b(liquid|liquidity|illiquid|bid.ask spread|impact cost)\b/, 3]]],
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
  ['options/oi', [[/\b(open interest|oi|max pain|pcr|put.call ratio|long build.?up|short build.?up|short covering)\b/, 4]]],
  ['plan/retire', [[/\b(retire|retirement|fire|corpus|pension plan)\b/, 4]]],
  ['plab/div', [[/\b(my|portfolio|holdings?)\b.*\bdividends?\b|\bdividends?\b.*\b(my|portfolio|holdings?)\b/, 5]]],
  ['plan/rentbuy', [[/\b(rent (vs|or|versus) buy|buy (a )?(house|home|flat)|rent or buy|renting)\b/, 5]]],
  ['plan/small', [[/\b(ppf|sukanya|ssy|nsc|kvp|kisan vikas|scss|senior citizen sav|post office|small savings?)\b/, 5]]],
  ['plan/charges', [[/\b(brokerage|stt|charges? (on|for) (a )?trade|position siz|how many shares|breakeven|break even)\b/, 4]]],
  ['plan/goals', [[/\b(goal|goals|child education|college fund|down payment)\b/, 4]]],
  ['plan/swp', [[/\b(swp|systematic withdrawal|withdrawal rate|monthly income|money last)\b/, 4]]],
  ['tax/harvest', [[/\b(harvest|harvesting|book (a )?loss|save tax on (shares|stocks))\b/, 4]]],
  ['tax/gains', [[/\b(capital gains?|ltcg|stcg|tradebook|112a|grandfather)/, 3]]],
  ['tax/income', [[/\b(income tax|tax regime|old regime|new regime|tax slab|hra|80c|tds)\b/, 3]]],
  ['algo/lab', [[/\b(backtest|back test|strateg(y|ies)|trading rule|momentum|moving average|crossover|pairs trading|mean reversion|breakout|donchian|bollinger|turtle)\b/, 3]]],
  ['algo/compare', [[/\b(compare|best|which)\b.*\bstrateg/, 4]]],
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
function intentScore(q) {
  let bs = 0;
  for (const [, pats] of INTENTS) { let sc = 0, core = false; pats.forEach(([re, w], i) => { if (re.test(q)) { sc += w; if (i === 0) core = true; } }); if (core) bs = Math.max(bs, sc); }
  return bs;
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
const ALIAS = { nifty: 'NIFTY50', 'nifty 50': 'NIFTY50', 'bank nifty': 'BANKNIFTY', banknifty: 'BANKNIFTY', sensex: 'SENSEX', vix: 'INDIAVIX', 'india vix': 'INDIAVIX', gold: 'GOLDBEES', dollar: 'USDINR', rupee: 'USDINR',
  sbi: 'SBIN', 'state bank': 'SBIN', hul: 'HINDUNILVR', 'l&t': 'LT', airtel: 'BHARTIARTL', 'sun pharma': 'SUNPHARMA', lic: 'LICI', zomato: 'ETERNAL', 'dr reddy': 'DRREDDY', reddy: 'DRREDDY', 'power grid': 'POWERGRID', 'coal india': 'COALINDIA' };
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

// Everyday and finance words that also begin company names; alone they do not name a company.
// Aliases that are also everyday words count only in short questions or price questions ("gold", not "per rupee").
const GENERIC = new Set(['gold', 'dollar', 'rupee']);
const COMMON = new Set('data capital power energy finance financial gold silver life general global first money market markets digital health care steel home housing info oil gas fund funds asset assets equity new united great best star sun state national union central indian international rate rates liquid growth value dividend income credit safe smart prime future future metal metals mining chemicals motors auto cement paints bond bonds tax price risk trade trading next high low sector small large mid quality nifty index etf balanced super total world city green life insurance travel water'.split(' '));
function findSeries(q) {
  if (!uni) return null;
  const shortQ = q.split(/\s+/).length <= 4 || /\b(price|doing|today|chart|trading at|quote)\b/.test(q);
  for (const [k, t] of Object.entries(ALIAS).sort((a, b) => b[0].length - a[0].length)) if ((shortQ || !GENERIC.has(k)) && new RegExp('(^|[^a-z0-9&])' + k.replace('&', '\\&') + '($|[^a-z0-9&])').test(q)) { const x = uni.find((u) => u.t === t); if (x) return x; }
  const words = q.replace(/[^a-z0-9& ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
  for (const w of words) { const u = uni.find((x) => x.t.toLowerCase() === w); if (u) return u; }
  // the company whose name shares the most words with the question; NIFTY 100 first, then the shorter name.
  // One shared word is enough only when it is the first word of the name and not an everyday word
  // ("reliance", "infosys"), so "data", "capital" or "overseas" alone do not pick a company.
  const long = words.filter((x) => x.length >= 3 && !['ltd', 'limited', 'india', 'bank', 'fund', 'the'].includes(x));
  let best = null, bs = 0;
  for (const x of uni) {
    const nw = x.n.toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean);
    const shared = long.filter((w) => nw.includes(w));
    const hit = shared.length + words.filter((w) => w === 'bank' && nw.includes('bank')).length * 0.5;
    const ok = shared.length >= 2 || (shared.length === 1 && shared[0] === nw[0] && shared[0].length >= 4 && !COMMON.has(shared[0]));
    const sc = hit + (x.g === 'NIFTY 100' ? 0.2 : 0) - x.n.length / 1000;
    if (ok && sc > bs) { bs = sc; best = x; }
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

// What the chat remembers between questions: the last stock, the last page or term, and the question itself.
const ctx = { u: null, key: null, q: '' };
const STOCKPAGE = /^(stock|tech)\/|^paper\/trade$|^options\/oi$/;
// Pages that are about one stock, used for the rest of a question that names a stock.
const STOCKTOPIC = /^(stock|tech|options|news)\/(?!learn$|label$|analyse_text$)|^(corp\/engine|data\/capm|climate\/rank|paper\/trade|me\/alerts|me\/watch)$/;
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PRONOUN = /\b(it|its|it's|this stock|that stock|this share|that share|this company|that company|the stock|the company|the share)\b/;
const FOLLOW = /^(and|also|what about|how about|same for|now|then|ok|okay)\b[\s,]*/;
const NOTDEF = /\b(doing|buying|selling|today|now|up|down|right now|this week)\b/;
const SURE = 0.5, MAYBE = 0.38;

function glossaryAnswer(t) { return { title: t.t, text: t.d, note: t.area, links: [['Glossary', `#/about/glossary?q=${encodeURIComponent(t.t.split(' (')[0])}`]] }; }
function faqAnswer(f) { return { title: f.q, text: f.a, links: f.l }; }
function withStock(href, u) { const pg = href.slice(2).split('?')[0]; return u && STOCKPAGE.test(pg) && (u.g !== 'Index' || pg === 'options/oi') ? href + (href.includes('?') ? '&' : '?') + 's=' + u.t : href; }
// The answer for a matched item of the meaning list ('g:page/tab', 'f:<n>' or 't:<term>').
function itemAnswer(k, u) {
  if (k.startsWith('f:')) return faqAnswer(FAQ[+k.slice(2)]);
  if (k.startsWith('t:')) { const g = GLOSSARY.find((x) => x[0] === k.slice(2)); return g ? glossaryAnswer({ t: g[0], area: g[1], d: g[2] }) : null; }
  const key = k.slice(2), r = intentAnswer(key);
  r.links = r.links.map(([t, href]) => [t + (u && STOCKPAGE.test(key) && u.g !== 'Index' ? ` for ${u.t}` : ''), withStock(href, u)]);
  return r;
}
const label = (k) => (k.startsWith('g:') ? (GUIDES[k.slice(2)]?.q || toolLabel(k.slice(2))) : k.startsWith('f:') ? FAQ[+k.slice(2)].q : 'What is ' + k.slice(2).split(' (')[0] + '?');
const hrefOf = (k, u) => (k.startsWith('g:') ? withStock('#/' + k.slice(2), u) : k.startsWith('f:') ? (FAQ[+k.slice(2)].l[0] || [0, '#/tools'])[1] : `#/about/glossary?q=${encodeURIComponent(k.slice(2).split(' (')[0])}`);

async function answer(raw) {
  let q = raw.toLowerCase().trim().replace(/\s+/g, ' ').replace(/\bp\s?e\b(?= ratio|$|\?)/g, 'p/e').replace(/\bp\s?b\b(?= ratio|$|\?)/g, 'p/b');
  if (!LABELS) { try { const ix = await searchIndex(); LABELS = {}; for (const x of ix) if (x.kind === 'Do') LABELS[x.href.slice(2)] = x.sub; } catch (e) { LABELS = {}; } }
  if (!q || /^(hi|hello|hey|help)\b/.test(q)) return { text: 'Ask about a stock, a term, or what you want to do. For example "How is TCS doing?", "What is VaR?" or "SIP for 10 years".', chips: START };
  if (WALK.test(q)) return { text: 'Here is a walk through this page, one step at a time.', walk: true };
  if (ADVICE.test(q) && !/\b(how (many|much)|position siz|stop[- ]?loss|lot|house|home|flat|rent)\b/.test(q)) return { text: 'FinZoid does not say what to buy or sell, because it is a learning project and not a registered adviser. These tools help you check a stock yourself: the screener finds stocks that meet your conditions, Analysis shows what stands out and past hit rates, and paper trading lets you practise with virtual money.', links: [['Screener', '#/stock/screen'], ['Analysis', '#/stock/analyse'], ['Paper Trading', '#/paper/trade']] };
  if (!uni) { try { uni = (await load('portal/universe')).series; } catch (e) { uni = []; } }

  // Follow-up questions: "and Infosys?", "what about over 10 years?", "is it risky?"
  const follow = FOLLOW.test(q) && ctx.q;
  const rest = follow ? q.replace(FOLLOW, '').replace(/[?.!]+$/, '').trim() : q;
  let u = findSeries(rest);
  const usesPronoun = !u && ctx.u && PRONOUN.test(rest);
  if (usesPronoun) u = ctx.u;
  const own = u ? rest.replace(new RegExp('\\b(' + [u.t.toLowerCase(), ...u.n.toLowerCase().split(/[^a-z0-9&]+/).filter((w) => w.length > 2)].map(esc).join('|') + ')\\b', 'g'), ' ').replace(PRONOUN, ' ') : rest;
  const topicWords = own.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w) && !['ltd', 'limited', 'about', 'what', 'how'].includes(w));

  // A follow-up with no stock and no topic of its own borrows the previous question ("over 10 years?").
  let eff = rest;
  if (!u && follow && ctx.q) eff = ctx.q + ' ' + rest;

  const defining = DEFINE.test(eff) && !NOTDEF.test(eff);
  if (defining && !u) { const t = findTerm(eff, false); if (t) return remember({ k: 't:' + t.t, r: glossaryAnswer(t), q: eff }); }
  const f = faqFor(eff);
  if (f && !u && (!f.only || eff.split(/\s+/).length <= 6)) return remember({ k: 'f:' + FAQ.indexOf(f), r: faqAnswer(f), q: eff });

  // For a stock, the rest of the question (or, for "and Infosys?", the previous question about a stock) picks the page.
  const topicQ = u ? (topicWords.length ? own : follow && ctx.u ? ctx.q : '') : eff;
  const ready = meaningState() === 'ready';
  let sem = ready && topicQ.trim() ? await nearest(topicQ, u ? 12 : 5) : [];
  if (u) sem = sem.filter((x) => x.k.startsWith('g:') && STOCKTOPIC.test(x.k.slice(2)));
  let kw = topicQ ? intentFor(topicQ) : null;
  if (u && kw && !STOCKTOPIC.test(kw) && intentScore(topicQ) < 3) kw = null;

  if (u) {
    try {
      const P = await lastPrice(u.t);
      const rs = u.g === 'Index' ? '' : 'Rs ';
      const when = P.live ? `at ${P.live} today (delayed by up to about 15 minutes)` : `at the close on ${fmtDate(P.d)}`;
      const sg = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
      const text = `${u.n} ${u.g === 'Index' ? 'stood at' : 'was'} ${rs}${inr(P.p)} ${when}, ${sg(P.c)} on the day${P.y != null ? ` and ${sg(P.y)} over about a year` : ''}.`;
      const links = u.g === 'Index' ? [['Quote', `#/stock/quote?s=${u.t}`], ['Chart', `#/tech/chart?s=${u.t}`], ['Market Today', '#/today/brief']]
        : [['Quote', `#/stock/quote?s=${u.t}`], ['Analysis', `#/stock/analyse?s=${u.t}`], ['Chart', `#/tech/chart?s=${u.t}`], ['Paper trade', `#/paper/trade?m=in&s=${u.t}`]];
      // the page for the rest of the question: a clear word match first, then a close meaning match
      const s0 = sem.find((x) => x.k.startsWith('g:') && x.s >= SURE);
      const key = kw && intentScore(topicQ) >= 3 ? kw : s0 ? s0.k.slice(2) : kw;
      const top = key && key !== 'stock/quote' ? [[`Open ${toolLabel(key).split(' → ').pop()}${STOCKPAGE.test(key) && (u.g !== 'Index' || key === 'options/oi') ? ' for ' + (u.g === 'Index' ? u.n : u.t) : ''}`, key.startsWith('news/') ? '#/' + key + `?q=${encodeURIComponent(u.n.split(' ')[0])}` : withStock('#/' + key, u)]] : [];
      ctx.u = u; ctx.key = key ? 'g:' + key : 'g:stock/quote'; ctx.q = topicQ;
      const r = { title: `${u.t} · ${u.n}`, text: top.length ? text + ' The first button opens the page for the rest of your question.' : text, links: [...top, ...links] };
      if (top.length && GUIDES[key]) r.steps = GUIDES[key].steps.map((x) => x[1]);
      if (usesPronoun || (follow && !topicWords.length && key)) r.lead = usesPronoun ? `About ${u.n.replace(/\.$/, '')}:` : `Same question for ${u.n.replace(/\.$/, '')}.`;
      return r;
    } catch (e) { /* fall through to the tools */ }
  }

  // A clear word match for a tool, then a close meaning match, then a weaker word match.
  // a clear meaning match beats a word match it scores well above ("carbon tax" is the carbon price test, not the ranking)
  const semOf = (k) => (sem.find((x) => x.k === 'g:' + k) || { s: 0 }).s;
  const semWins = sem.length && sem[0].s >= 0.6 && (!kw || sem[0].s - semOf(kw) >= 0.15);
  if (kw && intentScore(eff) >= 3 && !semWins) return remember({ k: 'g:' + kw, r: intentAnswer(kw), q: eff, also: sem });
  if (sem.length && sem[0].s >= SURE) { const r = itemAnswer(sem[0].k, ctx.u && follow ? ctx.u : null); if (r) return remember({ k: sem[0].k, r, q: eff, also: sem.slice(1) }); }
  if (kw) return remember({ k: 'g:' + kw, r: intentAnswer(kw), q: eff, also: sem });
  const term = findTerm(eff, true);
  const ix = await searchIndex();
  const tools = rankTools(ix, eff);
  const extra = term ? eff.replace(/[?.!,]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w) && !term.t.toLowerCase().includes(w)).length : 9;
  if (term && extra <= 1 && (!tools.length || tools[0].s < 9)) return remember({ k: 't:' + term.t, r: glossaryAnswer(term), q: eff });
  if (sem.length && sem[0].s >= MAYBE) {
    return { text: 'I am not sure which of these you mean. They are the closest to your question.', more: sem.filter((x) => x.s >= MAYBE - 0.06).slice(0, 4).map((x) => [label(x.k), hrefOf(x.k, null)]) };
  }
  if (tools.length && !sem.length) {
    const [b, ...more] = tools;
    return { title: b.title, text: `This is answered in ${b.sub}.`, links: [[`Open ${b.sub.split(' → ').pop()}`, b.href]], more: more.map((x) => [x.title, x.href]) };
  }
  const any = sem.length ? [] : rankIndex(ix.filter((x) => !x.hidden), eff.replace(/[?.!,]/g, ' '), 4);
  if (any.length) return { text: 'I could not match that to one tool. These look closest.', more: any.map((x) => [`${x.kind === 'Do' ? '' : x.kind + ': '}${x.title}`, x.href]) };
  return { text: 'I could not find that in FinZoid. Try a company name or ticker, a term such as "beta", or what you want to do, such as "EMI" or "SIP".', chips: START.slice(0, 4) };
}
// Keep the topic for follow-ups, and list other close matches under the answer.
function remember({ k, r, q, also }) {
  ctx.key = k; ctx.q = q;
  if (!(k.startsWith('g:') && STOCKPAGE.test(k.slice(2)))) ctx.u = null;
  const more = (also || []).filter((x) => x.k !== k && x.s >= SURE - 0.04).slice(0, 2);
  if (more.length) r.more = [...(r.more || []), ...more.map((x) => [label(x.k), hrefOf(x.k, null)])];
  return r;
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
  const status = h('span', { class: 'hp-st' });
  const show = (st) => {
    status.textContent = st === 'loading' ? 'Getting the meaning matcher ready (about 34 MB, downloaded once). Until then it matches your words.'
      : st === 'off' ? 'Data saver is on, so it matches your words only.' : st === 'failed' ? 'The meaning matcher could not load, so it matches your words only.' : '';
    status.hidden = !status.textContent;
  };
  onMeaning(show); show(meaningState());
  if (canLoad()) loadMeaning(); else show('off');
  const input = h('input', { type: 'text', placeholder: 'Ask about a stock, a term or a task', 'aria-label': 'Your question', autocomplete: 'off' });
  const form = h('form', { class: 'hp-form', onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (v) { input.value = ''; send(v); } } },
    input, h('button', { type: 'submit', class: 'btn primary sm' }, 'Ask'));
  panel = h('div', { class: 'hp on', role: 'dialog', 'aria-label': 'FinZoid help' },
    h('div', { class: 'hp-h' }, h('div', {}, h('b', {}, 'FinZoid help'), h('span', {}, 'Answers come from FinZoid\'s own guides, glossary and market data. Your question is matched on this device and is not sent anywhere.'), status),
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
    log.append(h('div', { class: 'hp-m bot' }, r.title ? h('b', {}, r.title) : null, r.note ? h('span', { class: 'hp-note' }, r.note) : null, h('p', {}, (r.lead ? r.lead + ' ' : '') + r.text),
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
