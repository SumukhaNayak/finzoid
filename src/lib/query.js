// A small screen language: comparisons joined by AND, OR and NOT, with brackets and arithmetic.
//   pe < 20 AND roe > 15
//   (sector = "Banks" OR sector = "Finance") AND pb < 1.5
//   price > 0.9 * high52 AND trend = up
// Parsed by hand into a tree and evaluated on each row; nothing is run through eval.
// Percent fields are written in percent (roe > 15 means 15%).

// field name → [label, getter from a screener row, unit]
export const FIELDS = {
  price: ['Last price, Rs', (r) => r.px, ''],
  mcap: ['Market value, Rs crore', (r) => r.mcap, ''],
  pe: ['Price to earnings (trailing)', (r) => r.pe, ''],
  fpe: ['Price to earnings (forward)', (r) => r.fpe, ''],
  pb: ['Price to book value', (r) => r.pb, ''],
  roe: ['Return on equity, %', (r) => pc(r.roe), '%'],
  roa: ['Return on assets, %', (r) => pc(r.roa), '%'],
  opm: ['Operating margin, %', (r) => pc(r.opm), '%'],
  npm: ['Net profit margin, %', (r) => pc(r.npm), '%'],
  de: ['Debt to equity', (r) => r.de, ''],
  dy: ['Dividend yield, %', (r) => pc(r.dy), '%'],
  growth: ['Profit growth, latest quarter on a year ago, %', (r) => pc(r.epsg), '%'],
  salesg: ['Revenue growth, %', (r) => pc(r.revg), '%'],
  eps: ['Earnings per share, Rs', (r) => r.eps, ''],
  bv: ['Book value per share, Rs', (r) => r.bv, ''],
  promoter: ['Held by insiders and promoters, %', (r) => pc(r.insiders), '%'],
  inst: ['Held by institutions, %', (r) => pc(r.inst), '%'],
  day: ['Day change, %', (r) => pc(r.d1), '%'],
  r1m: ['1-month return, %', (r) => pc(r.r1m), '%'],
  r3m: ['3-month return, %', (r) => pc(r.r3m), '%'],
  r6m: ['6-month return, %', (r) => pc(r.r6m), '%'],
  r1y: ['1-year return, %', (r) => pc(r.r1y), '%'],
  momrank: ['Momentum rank in NIFTY 500, 0 to 100', (r) => r.mrank, ''],
  rsi: ['RSI (14 days)', (r) => r.rsi, ''],
  adx: ['ADX trend strength', (r) => r.adx, ''],
  vol: ['Average daily range (ATR), % of price', (r) => pc(r.atrp), '%'],
  high52: ['52-week high, Rs', (r) => (r.h52 == null || r.px == null ? null : r.c / (1 + r.h52)), ''],
  low52: ['52-week low, Rs', (r) => (r.l52 == null || r.px == null ? null : r.c / (1 + r.l52)), ''],
  fromhigh: ['Below the 52-week high, %', (r) => (r.h52 == null ? null : -100 * r.h52), '%'],
  vs20: ['Price vs 20-day average, %', (r) => pc(r.d20), '%'],
  vs50: ['Price vs 50-day average, %', (r) => pc(r.d50), '%'],
  vs200: ['Price vs 200-day average, %', (r) => pc(r.d200), '%'],
  volx: ['Volume vs 20-day average, times', (r) => r.vr, ''],
  delivery: ['Delivery, % of volume', (r) => r.dl, '%'],
  delx: ['Delivery vs 20-day average, times', (r) => r.dr, ''],
  sector: ['Sector (text)', (r) => r.s, 'text'],
  industry: ['Industry (text)', (r) => r.ind, 'text'],
  trend: ['Trend: up, mixed or down (text)', (r) => r.trend, 'text'],
  group: ['Index group: NIFTY 100 or NIFTY 500 (text)', (r) => r.g, 'text'],
};
const pc = (v) => (v == null || !Number.isFinite(v) ? null : v * 100);

export class QueryError extends Error { constructor(msg, at) { super(msg); this.at = at; } }

function lex(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    const at = i;
    if (/[0-9.]/.test(ch)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i)); if (!m) throw new QueryError(`"${ch}" is not a number`, at);
      let v = +m[0]; i += m[0].length;
      const suf = /^(cr|crore|k|lakh|l)\b/i.exec(src.slice(i)); // 500cr is 500; 5lakh is 500000; 2k is 2000
      if (suf) { const s = suf[0].toLowerCase(); v *= s === 'k' ? 1e3 : s === 'l' || s === 'lakh' ? 1e5 : 1; i += suf[0].length; }
      out.push({ t: 'num', v, at }); continue;
    }
    if (ch === '"' || ch === "'") {
      const j = src.indexOf(ch, i + 1); if (j < 0) throw new QueryError('A quoted text is not closed', at);
      out.push({ t: 'str', v: src.slice(i + 1, j), at }); i = j + 1; continue;
    }
    const op = /^(<=|>=|!=|<>|==|<|>|=|\+|-|\*|\/|\(|\))/.exec(src.slice(i));
    if (op) { out.push({ t: 'op', v: op[0] === '<>' ? '!=' : op[0] === '==' ? '=' : op[0], at }); i += op[0].length; continue; }
    const w = /^[a-z_][a-z0-9_]*/i.exec(src.slice(i));
    if (w) {
      const u = w[0].toLowerCase(); i += w[0].length;
      if (u === 'and' || u === 'or' || u === 'not') out.push({ t: u, at });
      else if (u === 'contains') out.push({ t: 'op', v: 'contains', at });
      else out.push({ t: 'word', v: w[0], at });
      continue;
    }
    if (ch === '&' && src[i + 1] === '&') { out.push({ t: 'and', at }); i += 2; continue; }
    if (ch === '|' && src[i + 1] === '|') { out.push({ t: 'or', at }); i += 2; continue; }
    throw new QueryError(`"${ch}" is not understood`, at);
  }
  return out;
}

// grammar: or := and (OR and)* ; and := not (AND not)* ; not := NOT not | cmp ; cmp := sum (op sum)? ; sum := prod ((+|-) prod)* ;
// prod := unary ((*|/) unary)* ; unary := - unary | atom ; atom := num | str | field | word | ( or )
export function parse(src) {
  const T = lex(src); let k = 0;
  if (!T.length) throw new QueryError('The query is empty', 0);
  const peek = () => T[k], next = () => T[k++];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  const or = () => { let a = and(); while (peek() && peek().t === 'or') { next(); a = { k: 'or', a, b: and() }; } return a; };
  const and = () => { let a = not(); while (peek() && peek().t === 'and') { next(); a = { k: 'and', a, b: not() }; } return a; };
  const not = () => { if (peek() && peek().t === 'not') { next(); return { k: 'not', a: not() }; } return cmp(); };
  const cmp = () => {
    const a = sum(); const p = peek();
    if (p && p.t === 'op' && ['<', '>', '<=', '>=', '=', '!=', 'contains'].includes(p.v)) { next(); return { k: 'cmp', op: p.v, a, b: sum(), at: p.at }; }
    if (a.k === 'field' || a.k === 'num') throw new QueryError(`After "${src.slice(a.at, a.end)}" a comparison such as < 20 is needed`, p ? p.at : src.length);
    return a;
  };
  const sum = () => { let a = prod(); while (isOp('+') || isOp('-')) { const o = next().v; a = { k: 'ar', op: o, a, b: prod(), at: a.at }; } return a; };
  const prod = () => { let a = unary(); while (isOp('*') || isOp('/')) { const o = next().v; a = { k: 'ar', op: o, a, b: unary(), at: a.at }; } return a; };
  const unary = () => { if (isOp('-')) { const t = next(); return { k: 'neg', a: unary(), at: t.at }; } return atom(); };
  const atom = () => {
    const t = next();
    if (!t) throw new QueryError('The query ends too early', src.length);
    if (t.t === 'num') return { k: 'num', v: t.v, at: t.at, end: t.at + String(t.v).length };
    if (t.t === 'str') return { k: 'str', v: t.v, at: t.at };
    if (t.t === 'op' && t.v === '(') { const e = or(); if (!isOp(')')) throw new QueryError('A bracket is not closed', peek() ? peek().at : src.length); next(); return e; }
    if (t.t === 'word') {
      const f = t.v.toLowerCase();
      if (FIELDS[f]) return { k: 'field', f, at: t.at, end: t.at + t.v.length };
      return { k: 'str', v: t.v, at: t.at, bare: true }; // bare words on the right, as in trend = up
    }
    throw new QueryError(`"${t.v || t.t.toUpperCase()}" is not expected here`, t.at);
  };
  const tree = or();
  if (k < T.length) {
    const t = T[k];
    if (t.t === 'word' || t.t === 'not') throw new QueryError(`Join the parts with AND or OR before "${t.v || 'NOT'}"`, t.at);
    throw new QueryError(`"${t.v || t.t.toUpperCase()}" is not expected here`, t.at);
  }
  if (!['cmp', 'and', 'or', 'not'].includes(tree.k)) throw new QueryError('A query needs at least one comparison, such as pe < 20', 0);
  check(tree, src);
  return tree;
}
function check(n, src) {
  if (!n) return;
  if (n.k === 'str' && n.bare && n.side !== 'rhs') throw new QueryError(`"${n.v}" is not a field name`, n.at);
  if (n.k === 'cmp') {
    const tA = typeOf(n.a), tB = typeOf(n.b);
    if (n.b.k === 'str') n.b.side = 'rhs';
    if (n.a.k === 'str' && n.a.bare) throw new QueryError(`"${n.a.v}" is not a field name`, n.a.at);
    if ((tA === 'text') !== (tB === 'text')) throw new QueryError('Text fields (sector, industry, trend, group) are compared with text in quotes, such as sector = "Financial Services"', n.at);
    if (tA === 'text' && !['=', '!=', 'contains'].includes(n.op)) throw new QueryError('Text can only be compared with =, != or contains', n.at);
    check(n.a, src); if (n.b.k !== 'str') check(n.b, src);
    return;
  }
  for (const x of [n.a, n.b]) check(x, src);
  if ((n.k === 'and' || n.k === 'or' || n.k === 'not') && [n.a, n.b].some((x) => x && !['cmp', 'and', 'or', 'not'].includes(x.k)))
    throw new QueryError('Each part joined by AND or OR must be a comparison, such as pe < 20', (n.a && n.a.at) || 0);
}
function typeOf(n) {
  if (n.k === 'str') return 'text';
  if (n.k === 'field') return FIELDS[n.f][2] === 'text' ? 'text' : 'num';
  return 'num';
}
// the value of an expression on a row; null when a field is missing
function val(n, r) {
  switch (n.k) {
    case 'num': return n.v;
    case 'str': return n.v;
    case 'field': { const v = FIELDS[n.f][1](r); return v == null || (typeof v === 'number' && !Number.isFinite(v)) ? null : v; }
    case 'neg': { const a = val(n.a, r); return a == null ? null : -a; }
    case 'ar': {
      const a = val(n.a, r), b = val(n.b, r); if (a == null || b == null) return null;
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : b === 0 ? null : a / b;
    }
    default: return null;
  }
}
// true, false, or null when a field the comparison needs is missing (missing counts as failing)
export function test(n, r) {
  switch (n.k) {
    case 'and': { const a = test(n.a, r); if (a === false) return false; const b = test(n.b, r); return a && b ? true : a === null || b === null ? null : false; }
    case 'or': { const a = test(n.a, r); if (a === true) return true; const b = test(n.b, r); return a || b ? true : a === null && b === null ? null : false; }
    case 'not': { const a = test(n.a, r); return a == null ? null : !a; }
    case 'cmp': {
      const a = val(n.a, r), b = val(n.b, r); if (a == null || b == null) return null;
      if (typeof a === 'string') {
        const x = a.toLowerCase(), y = String(b).toLowerCase();
        return n.op === '=' ? x === y : n.op === '!=' ? x !== y : x.includes(y);
      }
      return n.op === '<' ? a < b : n.op === '>' ? a > b : n.op === '<=' ? a <= b : n.op === '>=' ? a >= b : n.op === '=' ? Math.abs(a - b) < 1e-9 : Math.abs(a - b) >= 1e-9;
    }
    default: return null;
  }
}
// the fields a query uses, so the results table can show them
export function fieldsOf(n, out = new Set()) {
  if (!n) return out;
  if (n.k === 'field') out.add(n.f);
  for (const x of [n.a, n.b]) if (x && typeof x === 'object') fieldsOf(x, out);
  return out;
}
export const EXAMPLES = [
  ['Cheap and profitable', 'pe < 15 AND roe > 15 AND de < 0.5'],
  ['Finance companies below book value', 'sector = "Financial Services" AND pb < 1'],
  ['Near the high, rising volume', 'fromhigh < 3 AND volx > 1.5'],
  ['Growth at a fair price', 'growth > 20 AND pe < growth'],
  ['Pull-back in an uptrend', 'vs200 > 0 AND rsi < 40'],
  ['Dividend payers with low debt', 'dy > 3 AND (de < 0.3 OR sector contains "Financial")'],
  ['Small companies with strong momentum', 'mcap < 20000 AND momrank > 85'],
  ['Promoter-held, high margin', 'promoter > 60 AND opm > 20'],
];
