// Terms explained on tap: glossary words in labels, headings and table headers get a dotted underline.
// Hovering (mouse) or tapping (phone) opens a short definition. KPI tips use the same pop-up.
import { GLOSSARY } from './glossary.js';

// Extra words that point at a glossary entry (the entry's own name is matched too).
const ALIAS = {
  'VaR': 'Value at Risk (VaR)', 'Value at risk': 'Value at Risk (VaR)', 'Expected shortfall': 'Expected Shortfall (ES)',
  'Worst fall': 'Maximum drawdown', 'Drawdown': 'Maximum drawdown', 'Max drawdown': 'Maximum drawdown', 'Return a year': 'CAGR',
  'Breadth': 'Market breadth', 'Weighted carbon intensity': 'Weighted average carbon intensity (WACI)', 'WACI': 'Weighted average carbon intensity (WACI)',
  'Intensity': 'Emission intensity', 'Scope 1': 'Scope 1, 2 and 3 emissions', 'Scope 2': 'Scope 1, 2 and 3 emissions',
  'PD': 'Probability of default (PD)', 'Default probability': 'Probability of default (PD)', 'LGD': 'Loss given default (LGD)', 'EAD': 'Exposure at default (EAD)',
  'ECL': 'Expected credit loss (ECL)', 'IRB capital': 'Basel IRB capital', 'R²': 'R-squared', 'Sortino': 'Sortino ratio', 'Sharpe': 'Sharpe ratio',
  'Step-up': 'Step-up SIP', 'IV': 'Implied volatility (IV)', 'Implied volatility': 'Implied volatility (IV)', 'Realised vol': 'Realised volatility',
  'Put-call ratio': 'Put-call ratio (PCR)', 'PCR': 'Put-call ratio (PCR)', 'Open interest': 'Open interest (OI)', 'Amihud': 'Amihud illiquidity',
  'Spread estimate': 'Bid-ask spread estimators', 'Days to sell': 'Days to liquidate', 'Hurst': 'Hurst exponent (H)', 'GARCH': 'GARCH(1,1)',
  'HAR': 'HAR model', 'Wrong-way': 'Wrong-way risk', 'Tail beta': 'Tail beta', 'Volga': 'Volga (vomma)', 'P/E': 'Price to earnings (P/E)',
  'Price to earnings': 'Price to earnings (P/E)', 'P/B': 'Price to book (P/B)', 'Price to book': 'Price to book (P/B)', 'ROE': 'Return on equity (ROE)',
  'Return on equity': 'Return on equity (ROE)', 'Market value': 'Market value (market capitalisation)', 'Macaulay duration': 'Duration',
  'Modified duration': 'Duration', 'Breakevens': 'Breakeven', 'FII': 'FII and DII', 'DII': 'FII and DII', 'Basis': 'Basis (futures)',
  'Ex-date': 'Ex-dividend date', 'ex-date': 'Ex-dividend date', 'Walk-forward': 'Walk-forward testing', 'Survivorship': 'Survivorship bias',
  'Straddle': 'Straddle and strangle', 'Strangle': 'Straddle and strangle', 'Relative rotation': 'Relative rotation graph', 'Golden cross': 'Golden cross and death cross',
  'Bollinger': 'Bollinger bands', 'Long-term score': 'FinZoid score', 'Short-term score': 'FinZoid score', 'SIP': 'SIP (systematic investment plan)',
  'EMI': 'EMI (equated monthly instalment)', 'RSI': 'RSI (relative strength index)', 'ATR': 'ATR (average true range)', 'Downside beta': 'Downside beta',
  'Kupiec': 'VaR backtest', 'Christoffersen': 'VaR backtest', 'Black-Scholes': 'Black–Scholes', 'Carbon price': 'Carbon price', 'BRSR': 'BRSR',
};

let RX = null, BY = null;
function build() {
  BY = new Map();
  const add = (word, i) => { if (word && word.length > 1 && !BY.has(word.toLowerCase())) BY.set(word.toLowerCase(), { i, cs: /^[A-Z0-9²/-]+$/.test(word) }); };
  const idx = new Map(GLOSSARY.map((g, i) => [g[0], i]));
  GLOSSARY.forEach(([t], i) => {
    add(t, i);
    const m = t.match(/^(.+?) \((.+)\)$/);
    if (m) { add(m[1], i); if (/^[A-Za-z0-9]{2,6}$/.test(m[2])) add(m[2], i); }
  });
  for (const [a, t] of Object.entries(ALIAS)) if (idx.has(t)) add(a, idx.get(t));
  const words = [...BY.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  RX = new RegExp(`(^|[^A-Za-z0-9])(${words.join('|')})(?=$|[^A-Za-z0-9])`, 'i');
}

const SEL = '.kpi .l, .panel-h h3, .tbl th, .ctl-l > span:first-child, .guide-read, .guide-steps li';

// Underline the first use of each glossary term on the page, inside labels and headings only.
export function linkTerms(root, used = new Set()) {
  if (!RX) build();
  for (const el of root.querySelectorAll(SEL)) {
    if (el.closest('.gl, .pop, button, a')) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement.closest('.gl, button, a, .info')) continue;
      let text = node.nodeValue, m, guard = 0;
      while (text && (m = text.match(RX)) && guard++ < 4) {
        const word = m[2], hit = BY.get(word.toLowerCase());
        const at = m.index + m[1].length;
        if (!hit || used.has(hit.i) || (hit.cs && word !== word.toUpperCase())) { text = null; break; }
        used.add(hit.i);
        const before = node.nodeValue.slice(0, at), after = node.nodeValue.slice(at + word.length);
        const span = document.createElement('span');
        span.className = 'gl'; span.dataset.g = hit.i; span.textContent = word; span.tabIndex = 0;
        const rest = document.createTextNode(after);
        node.nodeValue = before;
        node.after(span, rest);
        break;
      }
    }
  }
  return used;
}

// ------------------------------------------------------------------ the pop-up
let pop = null, hideT = null;
function place(anchor) {
  const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, hgt = pop.offsetHeight;
  let x = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12);
  let y = r.bottom + 8;
  if (y + hgt > window.innerHeight - 12) y = Math.max(12, r.top - hgt - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
}
export function showPop(anchor, title, body, link) {
  hidePop();
  pop = document.createElement('div');
  pop.className = 'pop'; pop.setAttribute('role', 'tooltip');
  const b = document.createElement('b'); b.textContent = title;
  const p = document.createElement('div'); p.textContent = body;
  pop.append(b, p);
  if (link) { const a = document.createElement('a'); a.href = link[1]; a.textContent = link[0]; pop.append(a); }
  pop.addEventListener('mouseenter', () => clearTimeout(hideT));
  pop.addEventListener('mouseleave', () => { hideT = setTimeout(hidePop, 200); });
  document.body.append(pop);
  place(anchor);
}
export function hidePop() { clearTimeout(hideT); if (pop) { pop.remove(); pop = null; } }

function openTerm(el) {
  const g = GLOSSARY[+el.dataset.g];
  if (!g) return;
  showPop(el, g[0], g[2], ['Open the glossary', `#/about/glossary?q=${encodeURIComponent(g[0].split(' (')[0])}`]);
}

let wired = false;
export function wireTerms() {
  if (wired) return; wired = true;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  let t = null;
  if (fine) {
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest && e.target.closest('.gl');
      if (!el) return;
      clearTimeout(t); clearTimeout(hideT);
      t = setTimeout(() => openTerm(el), 280);
      el.addEventListener('mouseleave', () => { clearTimeout(t); hideT = setTimeout(hidePop, 250); }, { once: true });
    });
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('.gl');
    const info = e.target.closest && e.target.closest('.info');
    if (el) { e.preventDefault(); e.stopPropagation(); openTerm(el); return; }
    if (info) { e.preventDefault(); e.stopPropagation(); showPop(info, info.dataset.t || '', info.dataset.d || ''); return; }
    if (pop && !e.target.closest('.pop')) hidePop();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hidePop();
    if (e.key === 'Enter' && document.activeElement?.classList.contains('gl')) openTerm(document.activeElement);
  });
  window.addEventListener('scroll', () => { if (pop) hidePop(); }, { passive: true });
  window.addEventListener('hashchange', hidePop);
}
