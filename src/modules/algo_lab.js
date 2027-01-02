// Strategy lab and strategy comparison for the Algo Trader page. Every backtest runs in the browser (src/lib/strat.js)
// on insights/algo/lab.json, so each slider change gives a new result at once.
import { h, panel, kpis, table, read, chartBox, slider, select, check, button, downloadCSV, idle, debounce } from '../lib/ui.js';
import { draw, colors, line, bars, dots } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt, rs } from '../lib/format.js';
import * as M from '../lib/strat.js';

let DATA = null;
async function data() { if (!DATA) DATA = M.prepare(await load('insights/algo/lab')); return DATA; }

const KEY = 'finzoid-lab';
const DEF = { id: 'mom', p: {}, cost: 0.17, rf: 6.5, from: 2016, split: 2022, tf: false, vt: 0, amt: 100000, blend: ['trend', 'lowvol', 'mom', 'pairs'] };
function getState() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* private mode */ }
  s = { ...DEF, ...s, p: { ...(s.p || {}) } };
  // a shared link (#/algo/lab?st=mom&n=12&k=10) sets the strategy and its settings
  const q = new URLSearchParams((location.hash.split('?')[1] || ''));
  const S = q.get('st') && M.STRATS.find((x) => x.id === q.get('st'));
  if (S) { s.id = S.id; s.p[S.id] = { ...M.defaults(S), ...(s.p[S.id] || {}) }; for (const pr of S.params) if (q.has(pr.k) && Number.isFinite(+q.get(pr.k))) s.p[S.id][pr.k] = +q.get(pr.k); }
  return s;
}
const saveState = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
const paramsOf = (s, S) => ({ ...M.defaults(S), ...(s.p[S.id] || {}) });
const opts = (s) => ({ cost: s.cost / 100, rf: s.rf / 100, start: `${s.from}-01-01`, trendFilter: s.tf, volTarget: s.vt / 100 });
const inS = (s) => [`${s.from}-01-01`, `${s.split - 1}-12-31`], outS = (s) => [`${s.split}-01-01`, '2099-12-31'];
const NAME = (D, id) => (id === -1 ? 'NIFTY 50 ETF (NIFTYBEES)' : id === -2 ? 'Gold ETF (GOLDBEES)' : D.n[id]);

// Settings shared by the lab and the comparison: costs, cash rate, years and the two risk overlays.
function commonControls(s, onChange, stocks = true) {
  const yrs = []; for (let y = 2016; y <= 2024; y++) yrs.push([y, String(y)]);
  const sp = [[0, 'No split']]; for (let y = 2018; y <= 2026; y++) sp.push([y, `From ${y}`]);
  const cost = slider({ label: 'Cost of each trade (one side)', min: 0.05, max: 0.5, step: 0.01, value: s.cost, fmt: (v) => v.toFixed(2) + '%', tip: 'Brokerage, STT, stamp duty, exchange fees, GST and slippage. 0.17% is about right for delivery trades in India.', onInput: (v) => { s.cost = v; onChange(); } });
  const rf = slider({ label: 'Interest on cash', min: 0, max: 8, step: 0.25, value: s.rf, fmt: (v) => v.toFixed(2) + '% a year', onInput: (v) => { s.rf = v; onChange(); } });
  const from = select({ label: 'Start in', options: yrs, value: s.from, onChange: (v) => { s.from = +v; if (s.split && s.split <= s.from) s.split = 0; onChange(true); } });
  const split = select({ label: 'Out-of-sample test', options: sp, value: s.split, onChange: (v) => { s.split = +v; onChange(); } });
  const kids = [cost, rf, from, split];
  if (stocks) {
    kids.push(check({ label: 'Stock strategies: go to cash when the NIFTY 50 is below its 200-day average', value: s.tf, onChange: (v) => { s.tf = v; onChange(); } }));
    kids.push(slider({ label: 'Stock strategies: volatility target', min: 0, max: 30, step: 2, value: s.vt, fmt: (v) => (v ? v + '% a year' : 'Off'), tip: 'Holds less when the NIFTY 50 has swung more than this over the last 20 days.', onInput: (v) => { s.vt = v; onChange(); } }));
  }
  return h('div', { class: 'controls row' }, ...kids);
}

// ================================================================= the lab
export async function labTab(root) {
  const c = colors();
  root.append(h('div', { class: 'pt-empty', id: 'sl-wait' }, h('p', {}, 'Loading ten years of prices for the NIFTY 100 stocks…')));
  const D = await data();
  root.querySelector('#sl-wait')?.remove();
  const s = getState();
  if (s.split && s.split <= s.from) s.split = 0;
  let S = M.STRATS.find((x) => x.id === s.id) || M.STRATS[0];

  // strategy picker: cards on wide screens, a list box on phones
  const groups = [...new Set(M.STRATS.map((x) => x.group))];
  const cards = h('div', { class: 'sl-pick' }, ...groups.map((g) => h('div', { class: 'sl-grp' }, h('div', { class: 'sl-gl' }, g),
    ...M.STRATS.filter((x) => x.group === g).map((x) => h('button', { type: 'button', class: 'sl-card' + (x.id === S.id ? ' on' : ''), 'data-id': x.id, onclick: () => pick(x.id) }, h('b', {}, x.name), h('span', {}, x.short))))));
  const phonePick = select({ label: 'Strategy', options: M.STRATS.map((x) => [x.id, `${x.group}: ${x.name}`]), value: S.id, onChange: (v) => pick(v) });
  phonePick.classList.add('sl-phone');
  const pPick = panel({ title: 'Choose a strategy', sub: `${M.STRATS.length} rules, ${M.STRATS.filter((s) => !/no single published source/.test(s.cite)).length} of them from published research, tested on NIFTY 100 stocks, the NIFTY 50 ETF and gold`, span: 12 });
  pPick.body.append(phonePick, cards);

  const pRule = panel({ title: 'The rule', span: 5 }), ruleBox = h('div'); pRule.body.append(ruleBox);
  const pSet = panel({ title: 'Settings', span: 7 }), setBox = h('div'); pSet.body.append(setBox);
  const kBox = h('div', { class: 's12' });
  const p1 = panel({ title: 'Growth of your money', span: 12 }), c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Fall from the last peak', span: 6 }), c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Calendar years', span: 6 }), c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Before and after the out-of-sample date', sub: 'The test that matters: did the rule keep working on years it could not have been tuned on?', span: 12, flush: true }), t4 = h('div'); p4.body.append(t4);
  const p5 = panel({ title: 'What the rule held', span: 6, flush: true }), t5 = h('div'); p5.body.append(t5);
  const p6 = panel({ title: 'Trades', span: 6, flush: true }), t6 = h('div'); p6.body.append(t6);
  const p7 = panel({ title: 'Is this setting lucky?', sub: 'Runs the rule with every combination of its two main settings', span: 12 }), r7 = h('div'); p7.body.append(r7);
  const share = button('Copy link to this test', async () => { try { await navigator.clipboard.writeText(link()); share.textContent = 'Link copied'; setTimeout(() => { share.textContent = 'Copy link to this test'; }, 1800); } catch (e) { share.textContent = 'Copy failed'; } });
  const dl = button('Download (CSV)', () => last && downloadCSV(`finzoid-strategy-${S.id}.csv`, last.rows, [{ key: 'date', label: 'Date' }, { key: 'v', label: 'Strategy value' }, { key: 'b', label: 'NIFTY 50 ETF value' }, { key: 'dd', label: 'Fall from peak' }]));
  p1.actions.append(share, dl);

  root.append(h('div', { class: 'grid' }, pPick.el, pRule.el, pSet.el, kBox, p1.el, p2.el, p3.el, p4.el, p5.el, p6.el, p7.el, h('div', { class: 's12' }, read(
    '<b>Read this before trusting any number.</b> The stocks are today\'s NIFTY 100. Companies that left the index after doing badly are missing, so every stock strategy, and most of all the equal-weight line, looks better than it would have in real time (survivorship bias). The NIFTY 50 ETF line has no such bias.',
    'Rules decide at a day\'s close and trade at the next day\'s close, paying the cost on every rupee bought or sold. Prices are adjusted for dividends and splits. Taxes are not included; selling within a year is taxed at 20% as short-term capital gain, which hurts fast-trading rules most. Shorting (pairs trading) in India needs stock futures, whose roll costs and margin are not modelled.',
    'These are mechanical rules run on past data with paper money. Nothing on this page is a recommendation to buy or sell.'))));

  let last = null;
  function link() {
    const q = new URLSearchParams({ st: S.id, ...Object.fromEntries(Object.entries(paramsOf(s, S)).map(([k, v]) => [k, String(v)])) });
    return `${location.origin}${location.pathname}#/algo/lab?${q}`;
  }
  function pick(id) {
    S = M.STRATS.find((x) => x.id === id) || S; s.id = S.id;
    cards.querySelectorAll('.sl-card').forEach((b) => b.classList.toggle('on', b.dataset.id === S.id));
    phonePick.set(S.id);
    drawRule(); drawSettings(); run(); r7.innerHTML = ''; r7.append(robustIntro());
  }
  function drawRule() {
    ruleBox.innerHTML = '';
    ruleBox.append(h('p', { class: 'sl-short' }, S.short), h('ol', { class: 'sl-how' }, ...S.how.map((x) => h('li', {}, x))), h('p', { class: 'faint sl-cite' }, 'Source: ' + S.cite));
  }
  function drawSettings() {
    setBox.innerHTML = '';
    const P = paramsOf(s, S);
    const own = h('div', { class: 'controls row' }, ...S.params.map((pr) => slider({ label: pr.l, min: pr.min, max: pr.max, step: pr.step, value: P[pr.k], fmt: (v) => String(v), onInput: (v) => { s.p[S.id] = { ...paramsOf(s, S), [pr.k]: v }; later(); } })),
      button('Reset to the published settings', () => { delete s.p[S.id]; drawSettings(); run(); }));
    const amt = slider({ label: 'Starting amount', min: 10000, max: 1000000, step: 10000, value: s.amt, fmt: (v) => rs(v), onInput: (v) => { s.amt = v; later(); } });
    setBox.append(h('div', { class: 'faint sl-sub' }, 'This rule'), own, h('div', { class: 'faint sl-sub' }, 'For every test'), commonControls(s, (full) => { if (full) drawSettings(); later(); }, !!S.stocks), h('div', { class: 'controls row' }, amt));
  }
  const later = debounce(() => run(), 120);

  function run() {
    saveState(s);
    const o = opts(s), P = paramsOf(s, S);
    const res = M.run(D, S, P, o), bh = M.run(D, M.BENCH[0], {}, o);
    const ew = S.stocks ? M.run(D, M.BENCH[1], {}, o) : null;
    const from = `${s.from}-01-01`;
    const st = M.stats(D, res, from, '2099', bh), sb = M.stats(D, bh, from, '2099', bh);
    if (!st) return;
    const mo = M.moments(M.excess(D, res, from));
    const t0 = res.t0, d = D.d.slice(t0), v = Array.from(res.E.subarray(t0), (x) => x * s.amt), b = Array.from(bh.E.subarray(t0), (x) => (x / bh.E[t0]) * s.amt);
    const dd = M.drawdown(res), ddb = M.drawdown(bh);
    last = { rows: d.map((x, i) => ({ date: x, v: Math.round(v[i]), b: Math.round(b[i]), dd: +(dd[t0 + i] * 100).toFixed(2) })) };
    const turn = M.turnoverYr(res), cst = M.costYr(res);
    kBox.innerHTML = '';
    kBox.append(kpis([
      { l: 'Return a year', v: pct(st.cagr), d: `NIFTY 50 ETF ${pct(sb.cagr)}`, tone: st.cagr >= sb.cagr ? 'pos' : 'neg' },
      { l: `${rs(s.amt)} became`, v: rs(v[v.length - 1]), d: `NIFTY 50 ETF ${rs(b[b.length - 1])}` },
      { l: 'Sharpe ratio', v: fmt(st.sharpe), d: `NIFTY ${fmt(sb.sharpe)} · chance it is above 0: ${pct(M.psr(mo), 0)}`, tip: 'Return above cash per unit of volatility. The chance is the probabilistic Sharpe ratio, which allows for the length of the test and for fat tails.' },
      { l: 'Worst fall', v: pct(st.mdd), d: `NIFTY ${pct(sb.mdd)}`, tone: 'neg' },
      { l: 'Alpha a year', v: spct(st.alpha), d: `t = ${fmt(st.alphaT)}${Math.abs(st.alphaT) < 2 ? ', could be luck' : ''} · beta ${fmt(st.beta)}`, tip: 'Return not explained by simply holding the NIFTY 50 with the same beta. A t value below 2 means it cannot be told apart from luck.' },
      { l: 'Trading and costs', v: `${fmt(turn, 1)}× a year`, d: `${pct(cst, 2)} a year lost to costs` },
      { l: 'Time in the market', v: pct(st.exposure, 0), d: 'Average share of money invested' },
    ]));
    const split = s.split ? `${s.split}-01-01` : null;
    const shapes = split ? [{ type: 'rect', xref: 'x', yref: 'paper', x0: split, x1: D.d[D.T - 1], y0: 0, y1: 1, fillcolor: c.accent, opacity: 0.07, line: { width: 0 } }] : [];
    const ann = split ? [{ x: split, y: 1, xref: 'x', yref: 'paper', text: 'Out of sample', showarrow: false, xanchor: 'left', yanchor: 'top', font: { color: c.muted, size: 11 } }] : [];
    const tr = [line(d, v, S.name, c.accent, { line: { width: 2.4, color: c.accent } }), line(d, b, 'NIFTY 50 ETF, bought and held', c.c[0], { line: { width: 1.4, color: c.c[0] } })];
    if (ew) tr.push(line(d, Array.from(ew.E.subarray(t0), (x) => (x / ew.E[t0]) * s.amt), 'Equal-weight NIFTY 100 (today\'s members)', c.muted, { line: { width: 1.2, dash: 'dot', color: c.muted } }));
    draw(c1, tr, { yaxis: { type: 'log', title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 }, shapes, annotations: ann });
    draw(c2, [line(d, Array.from(dd.subarray(t0), (x) => x * 100), S.name, c.neg, { fill: 'tozeroy', fillcolor: c.neg + '22' }), line(d, Array.from(ddb.subarray(t0), (x) => x * 100), 'NIFTY 50 ETF', c.c[0], { line: { width: 1.2, color: c.c[0] } })],
      { yaxis: { title: { text: '%' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    const ys = M.yearly(D, res), yb = M.yearly(D, bh), yk = Object.keys(ys);
    draw(c3, [bars(yk, yk.map((y) => ys[y] * 100), S.name, c.accent), bars(yk, yk.map((y) => (yb[y] ?? 0) * 100), 'NIFTY 50 ETF', c.c[0])], { barmode: 'group', yaxis: { title: { text: '%' } }, legend: { orientation: 'h', y: -0.2 } });

    // in-sample and out-of-sample
    t4.innerHTML = '';
    const per = [['Whole test', from, '2099-12-31']];
    if (s.split) per.push(['Before (in sample)', ...inS(s)], ['After (out of sample)', ...outS(s)]);
    const rowsP = per.map(([k, a, z]) => { const x = M.stats(D, res, a, z, bh), y = M.stats(D, bh, a, z, bh); return x && y ? { k, yrs: x.years, cagr: x.cagr, bc: y.cagr, sh: x.sharpe, bs: y.sharpe, mdd: x.mdd, bm: y.mdd, at: x.alphaT } : null; }).filter(Boolean);
    t4.append(table({ columns: [{ key: 'k', label: 'Period' }, { key: 'yrs', label: 'Years', num: true, fmt: (x) => fmt(x, 1) }, { key: 'cagr', label: 'Return a year', num: true, fmt: (x) => pct(x) }, { key: 'bc', label: 'NIFTY return', num: true, fmt: (x) => pct(x) },
      { key: 'sh', label: 'Sharpe', num: true, fmt: (x) => fmt(x) }, { key: 'bs', label: 'NIFTY Sharpe', num: true, fmt: (x) => fmt(x) }, { key: 'mdd', label: 'Worst fall', num: true, fmt: (x) => pct(x) }, { key: 'bm', label: 'NIFTY worst fall', num: true, fmt: (x) => pct(x) }, { key: 'at', label: 'Alpha t', num: true, fmt: (x) => fmt(x) }], rows: rowsP, maxHeight: 0 }));
    if (!s.split) t4.append(h('p', { class: 'faint', style: { padding: '8px 12px' } }, 'Choose an out-of-sample year in the settings to split the test in two.'));

    // holdings with the same 5-day delay as the live system, so the page is not a tip sheet
    t5.innerHTML = '';
    const lag = M.run(D, S, P, { ...o, end: D.T - 5 }), asOf = D.d[D.T - 6];
    const hold = [...lag.holds].filter(([, x]) => Math.abs(x) > 0.001).sort((a, z) => Math.abs(z[1]) - Math.abs(a[1]));
    p5.el.querySelector('.panel-h .sub')?.remove();
    p5.el.querySelector('.panel-h h3').after(h('span', { class: 'sub' }, `At the close of ${asOf}, shown 5 trading days later`));
    t5.append(hold.length ? table({ columns: [{ key: 'n', label: 'Holding' }, { key: 'sec', label: 'Sector' }, { key: 'w', label: 'Share of money', num: true, fmt: (x) => (x < 0 ? 'short ' + pct(-x) : pct(x)) }],
      rows: hold.map(([id, x]) => ({ n: NAME(D, id), sec: id >= 0 ? D.sec[id] : '', w: x })), maxHeight: 340 }) : h('p', { class: 'faint', style: { padding: '12px' } }, 'All in cash on that day.'));

    // trades of the rules for each stock
    t6.innerHTML = '';
    if (S.kind === 's') {
      const T = res.trades.filter((x) => x.d1), win = T.filter((x) => x.r > 0).length, avg = T.reduce((a, x) => a + x.r, 0) / (T.length || 1), days = T.map((x) => x.n).sort((a, z) => a - z);
      t6.append(h('div', { style: { padding: '10px 12px 0' } }, kpis([
        { l: 'Closed trades', v: String(T.length), d: `${fmt(T.length / res.years, 0)} a year` },
        { l: 'Winners', v: pct(win / (T.length || 1), 0), d: 'Before costs' },
        { l: 'Average trade', v: spct(avg, 2), d: `Cost for a round trip ${pct(2 * o.cost, 2)}` },
        { l: 'Typical holding', v: `${days[Math.floor(days.length / 2)] ?? '–'} days`, d: 'Median' },
      ])), table({ columns: [{ key: 'n', label: 'Stock' }, { key: 'd0', label: 'Bought' }, { key: 'd1', label: 'Sold' }, { key: 'r', label: 'Return before costs', num: true, fmt: (x) => spct(x, 2) }],
        rows: T.slice(-60).reverse().map((x) => ({ ...x, n: D.t[x.i] })), maxHeight: 300 }));
    } else {
      t6.append(h('p', { class: 'faint', style: { padding: '12px' } }, S.freq === 'M' ? `This rule changes its holdings at each month end: about ${fmt(res.nTrades / res.years, 0)} rebalances a year, each buying and selling only what changed.` : `This rule is checked every day and trades only when its position changes: ${fmt(res.nTrades / res.years, 1)} times a year on average.`));
    }
  }

  // every combination of the two main settings, then a walk-forward choice that never uses future data
  function robustIntro() {
    return h('div', {}, h('p', { class: 'faint' }, 'A rule that works only at one exact setting was probably fitted to noise. This test tries every combination of the settings below and shows how the Sharpe ratio changes. It then shows the walk-forward result: at the start of each year the setting with the best Sharpe over the three years before is chosen, and only that year\'s result is kept.'),
      button('Test every setting', () => robust(), 'primary'));
  }
  async function robust() {
    const P0 = paramsOf(s, S), ps = S.params.slice(0, 2), o = opts(s);
    const vals = (pr) => { const out = []; for (let x = pr.min; x <= pr.max + 1e-9; x += pr.step) out.push(+x.toFixed(4)); if (out.length <= 8) return out; return [...new Set(Array.from({ length: 8 }, (_, i) => out[Math.round((i * (out.length - 1)) / 7)]))]; };
    const A = vals(ps[0]), B = ps[1] ? vals(ps[1]) : [null];
    r7.innerHTML = ''; const msg = h('p', { class: 'faint' }, 'Starting…'); r7.append(msg);
    const runs = [], from = `${s.from}-01-01`;
    let k = 0;
    for (const b of B) for (const a of A) {
      const P = { ...P0, [ps[0].k]: a }; if (ps[1]) P[ps[1].k] = b;
      const res = M.run(D, S, P, o), x = M.stats(D, res, from, '2099');
      runs.push({ p: P, a, b, res, sh: x && x.exposure > 0.01 ? x.sharpe : null, cagr: x ? x.cagr : null });
      if (++k % 4 === 0) { msg.textContent = `Tested ${k} of ${A.length * B.length} settings…`; await idle(() => 0); }
    }
    const bh = M.run(D, M.BENCH[0], {}, o), sb = M.stats(D, bh, from, '2099');
    const ok = runs.filter((x) => x.sh != null), beat = ok.filter((x) => x.sh > sb.sharpe).length;
    const wf = M.walkForward(D, ok), wst = M.stats(D, wf, D.d[wf.t0] || from, '2099'), wb = M.stats(D, bh, D.d[wf.t0] || from, '2099');
    r7.innerHTML = '';
    r7.append(kpis([
      { l: 'Settings that beat the NIFTY Sharpe', v: `${beat} of ${ok.length}`, d: `NIFTY 50 ETF Sharpe ${fmt(sb.sharpe)}`, tone: beat > ok.length / 2 ? 'pos' : 'neg' },
      { l: 'Range of Sharpe ratios', v: `${fmt(Math.min(...ok.map((x) => x.sh)))} to ${fmt(Math.max(...ok.map((x) => x.sh)))}`, d: 'Across all settings tried' },
      wst ? { l: 'Walk-forward return a year', v: pct(wst.cagr), d: `NIFTY ${pct(wb.cagr)} over the same years, from ${D.d[wf.t0].slice(0, 4)}`, tone: wst.cagr >= wb.cagr ? 'pos' : 'neg' } : { l: 'Walk-forward', v: '–', d: 'Needs three years before the first test year' },
      wst ? { l: 'Walk-forward Sharpe', v: fmt(wst.sharpe), d: `Worst fall ${pct(wst.mdd)}` } : null,
    ].filter(Boolean)));
    const grid = h('div', { class: 'grid' }), g1 = chartBox(), g2 = chartBox();
    const q1 = panel({ title: ps[1] ? 'Sharpe ratio for each setting' : 'Sharpe ratio for each value', sub: 'Whole test period; your current setting is marked', span: 7 }), q2 = panel({ title: 'Walk-forward against the NIFTY 50 ETF', sub: 'Each year uses only settings chosen on earlier years', span: 5 });
    q1.body.append(g1); q2.body.append(g2); grid.append(q1.el, q2.el); r7.append(grid);
    if (ps[1]) {
      const z = B.map((b) => A.map((a) => { const x = runs.find((r) => r.a === a && r.b === b); return x && x.sh != null ? +x.sh.toFixed(2) : null; }));
      const flat = z.flat().filter((x) => x != null), lo = Math.min(...flat), hi = Math.max(...flat), mid = Math.min(Math.max((sb.sharpe - lo) / (hi - lo || 1), 0.001), 0.999);
      draw(g1, [{ type: 'heatmap', x: A.map(String), y: B.map(String), z, zmin: lo, zmax: hi, colorscale: [[0, '#1757ac'], [mid, c.panel2 || '#383838'], [1, '#e76624']], showscale: false, text: z.map((r) => r.map((x) => (x == null ? '' : fmt(x)))), texttemplate: '%{text}', textfont: { size: 11, color: c.text }, hovertemplate: `${ps[0].l} %{x}<br>${ps[1].l} %{y}<br>Sharpe %{z:.2f}<extra></extra>` },
        dots([String(P0[ps[0].k])], [String(P0[ps[1].k])], 'Your setting', 'rgba(0,0,0,0)', { marker: { size: 26, color: 'rgba(0,0,0,0)', line: { width: 2.5, color: c.text } }, hoverinfo: 'skip' })],
        { xaxis: { title: { text: ps[0].l }, type: 'category' }, yaxis: { title: { text: ps[1].l }, type: 'category' }, showlegend: false });
      q1.body.append(h('p', { class: 'faint' }, 'Orange cells beat the NIFTY 50 ETF\'s Sharpe ratio and blue cells fall short of it; the grey middle of the scale is the NIFTY\'s own value. The ringed cell is the setting you chose.'));
    } else {
      draw(g1, [bars(A.map(String), runs.map((x) => x.sh), 'Sharpe', runs.map((x) => (x.a === P0[ps[0].k] ? c.accent : c.c[0]))), line(A.map(String), A.map(() => sb.sharpe), 'NIFTY 50 ETF', c.muted, { line: { dash: 'dot', width: 1.5, color: c.muted } })],
        { xaxis: { title: { text: ps[0].l }, type: 'category' }, yaxis: { title: { text: 'Sharpe ratio' } }, legend: { orientation: 'h', y: -0.2 } });
      q1.body.append(h('p', { class: 'faint' }, 'The orange bar is your setting; the dotted line is the NIFTY 50 ETF\'s Sharpe ratio.'));
    }
    if (wst) {
      const t0 = wf.t0, d = D.d.slice(t0), base = bh.E[t0];
      draw(g2, [line(d, Array.from(wf.E.subarray(t0)), 'Walk-forward', c.accent), line(d, Array.from(bh.E.subarray(t0), (x) => x / base), 'NIFTY 50 ETF', c.c[0], { line: { width: 1.4, color: c.c[0] } })], { yaxis: { type: 'log', title: { text: 'Growth of Rs 1' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
      q2.body.append(h('p', { class: 'faint' }, 'Settings chosen: ' + wf.picks.map((x) => `${x.y} ${ps.map((pr) => `${pr.k}=${x.p[pr.k]}`).join(' ')}`).join(' · ')));
    }
    r7.append(h('div', { class: 'row-flex', style: { marginTop: '8px' } }, button('Test again', () => robust())));
  }

  drawRule(); drawSettings(); run(); r7.append(robustIntro());
}

// ================================================================= all strategies side by side
export async function compareTab(root) {
  const c = colors();
  root.append(h('div', { class: 'pt-empty', id: 'sl-wait' }, h('p', {}, 'Loading ten years of prices for the NIFTY 100 stocks…')));
  const D = await data();
  root.querySelector('#sl-wait')?.remove();
  const s = getState();
  if (s.split && s.split <= s.from) s.split = 0;
  const pSet = panel({ title: 'Settings for every strategy', sub: 'Each strategy uses its own settings from the lab tab, or the published ones', span: 12 }), setBox = h('div'); pSet.body.append(setBox);
  const out = h('div', { class: 'grid' });
  root.append(h('div', { class: 'grid' }, pSet.el), out);
  const draw1 = () => { setBox.innerHTML = ''; setBox.append(commonControls(s, (full) => { if (full) draw1(); later(); })); };
  const later = debounce(() => go(), 150);
  draw1();
  go();

  async function go() {
    saveState(s);
    out.innerHTML = ''; out.append(h('p', { class: 'faint s12' }, 'Running every strategy…'));
    await idle(() => 0);
    const o = opts(s), from = `${s.from}-01-01`;
    const bh = M.run(D, M.BENCH[0], {}, o), ew = M.run(D, M.BENCH[1], {}, o);
    const all = [...M.STRATS.map((S) => ({ S, res: M.run(D, S, paramsOf(s, S), o) })), { S: { ...M.BENCH[0], group: 'Benchmark' }, res: bh, bench: true }, { S: { ...M.BENCH[1], group: 'Benchmark' }, res: ew, bench: true }];
    const rows = all.map(({ S, res, bench }) => {
      const x = M.stats(D, res, from, '2099', bh), a = s.split ? M.stats(D, res, ...inS(s), bh) : null, z = s.split ? M.stats(D, res, ...outS(s), bh) : null;
      return { id: S.id, k: S.name, g: S.group, bench, ...x, inSh: a ? a.sharpe : null, outSh: z ? z.sharpe : null, turn: M.turnoverYr(res), cost: M.costYr(res), res };
    });
    // the best of many tries looks good by luck alone; the deflated Sharpe ratio allows for that
    const tries = rows.filter((r) => !r.bench), mos = tries.map((r) => M.moments(M.excess(D, r.res, from)));
    const srs = mos.map((m) => m.sr), mean = srs.reduce((a, x) => a + x, 0) / srs.length, varSR = srs.reduce((a, x) => a + (x - mean) ** 2, 0) / (srs.length - 1);
    const sr0 = M.luckySR(varSR, tries.length);
    tries.forEach((r, i) => { r.psr = M.psr(mos[i]); r.dsr = M.psr(mos[i], sr0); });
    const best = tries.slice().sort((a, z) => z.sharpe - a.sharpe)[0];
    out.innerHTML = '';
    const nb = rows.find((r) => r.id === 'bh');
    out.append(h('div', { class: 's12 algo-finding' }, h('div', { class: 'faint' }, 'What this comparison shows'),
      h('p', { html: `Over these years the highest Sharpe ratio came from <b>${best.k}</b> (${fmt(best.sharpe)}, against ${fmt(nb.sharpe)} for simply holding the NIFTY 50 ETF). Because ${tries.length} strategies were tried, the best one is expected to look good partly by luck. After allowing for that (the deflated Sharpe ratio), the chance that its true Sharpe ratio is above zero is <b>${pct(best.dsr, 0)}</b>; without the allowance it would be ${pct(best.psr, 0)}. ${tries.filter((r) => r.dsr > 0.95).length} of the ${tries.length} strategies clear a 95% bar after the allowance.` })));
    const colsT = [{ key: 'k', label: 'Strategy' }, { key: 'g', label: 'Type' }, { key: 'cagr', label: 'Return a year', num: true, fmt: (x) => pct(x) }, { key: 'vol', label: 'Volatility', num: true, fmt: (x) => pct(x) },
      { key: 'sharpe', label: 'Sharpe', num: true, fmt: (x) => fmt(x) }, { key: 'sortino', label: 'Sortino', num: true, fmt: (x) => fmt(x) }, { key: 'mdd', label: 'Worst fall', num: true, fmt: (x) => pct(x) }, { key: 'calmar', label: 'Calmar', num: true, fmt: (x) => fmt(x) },
      { key: 'beta', label: 'Beta', num: true, fmt: (x) => fmt(x) }, { key: 'alpha', label: 'Alpha', num: true, fmt: (x) => spct(x) }, { key: 'alphaT', label: 'Alpha t', num: true, fmt: (x) => fmt(x) }];
    if (s.split) colsT.push({ key: 'inSh', label: `Sharpe before ${s.split}`, num: true, fmt: (x) => fmt(x) }, { key: 'outSh', label: `Sharpe from ${s.split}`, num: true, fmt: (x) => fmt(x) });
    colsT.push({ key: 'dsr', label: 'Chance true Sharpe > 0 (deflated)', num: true, tip: 'Deflated Sharpe ratio, Bailey and Lopez de Prado (2014)', fmt: (x) => (x == null ? '–' : pct(x, 0)) },
      { key: 'turn', label: 'Turnover', num: true, fmt: (x) => fmt(x, 1) + '×' }, { key: 'cost', label: 'Costs a year', num: true, fmt: (x) => pct(x, 2) });
    const p1 = panel({ title: 'Every strategy', sub: 'Click a row to open it in the lab', span: 12, flush: true, actions: [button('Download (CSV)', () => downloadCSV('finzoid-strategies.csv', rows.map(({ res, ...r }) => r), colsT))] });
    p1.body.append(table({ columns: colsT, rows, maxHeight: 0, initialSort: ['sharpe', -1], onRowClick: (r) => { if (!r.bench) { s.id = r.id; saveState(s); location.hash = '#/algo/lab'; } } }));
    const p2 = panel({ title: 'Growth of Rs 1', sub: 'Click names in the legend to hide or show them', span: 12 }), c2 = chartBox('tall'); p2.body.append(c2);
    const p3 = panel({ title: 'Return against risk', span: 6 }), c3 = chartBox('tall'); p3.body.append(c3);
    const p4 = panel({ title: 'How alike the strategies are', sub: 'Correlation of daily returns', span: 6 }), c4 = chartBox('tall'); p4.body.append(c4);
    out.append(p1.el, p2.el, p3.el, p4.el);
    const t0 = Math.max(...rows.map((r) => r.res.t0)), d = D.d.slice(t0);
    const pal = [...c.c, c.accent, c.pos, c.neg, c.warn];
    draw(c2, rows.map((r, i) => line(d, Array.from(r.res.E.subarray(t0), (x) => x / r.res.E[t0]), r.k, r.id === 'bh' ? c.text : pal[i % pal.length], { visible: r.bench || ['mom', 'lowvol', 'trend', 'pairs', 'tom'].includes(r.id) ? true : 'legendonly', line: { width: r.id === 'bh' ? 2.2 : 1.4, dash: r.id === 'ew' ? 'dot' : 'solid', color: r.id === 'bh' ? c.text : pal[i % pal.length] } })),
      { yaxis: { type: 'log', title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.15 } });
    const top5 = new Set(tries.slice().sort((a, z2) => z2.sharpe - a.sharpe).slice(0, 5).map((r) => r.id));
    p3.body.append(h('p', { class: 'faint' }, 'Names are shown for the two benchmarks (white) and the five strategies with the highest Sharpe ratios; hover over a point for the others.'));
    draw(c3, [dots(rows.map((r) => r.vol * 100), rows.map((r) => r.cagr * 100), 'Strategies', rows.map((r) => (r.bench ? c.text : c.accent)), { mode: 'markers+text', text: rows.map((r) => (r.bench || top5.has(r.id) ? r.k : '')), customdata: rows.map((r) => r.k), textposition: 'top center', textfont: { size: 10, color: c.muted }, hovertemplate: '%{customdata}<br>Volatility %{x:.1f}%<br>Return %{y:.1f}% a year<extra></extra>' })],
      { xaxis: { title: { text: 'Volatility, % a year' } }, yaxis: { title: { text: 'Return, % a year' } }, showlegend: false });
    const ids = rows.map((r) => r.k), z = rows.map((a) => rows.map((b) => +M.corr(a.res.R, b.res.R, t0 + 1).toFixed(2)));
    draw(c4, [{ type: 'heatmap', x: ids, y: ids, z, zmin: -1, zmax: 1, colorscale: [[0, '#1757ac'], [0.5, c.panel2 || '#383838'], [1, '#e76624']], showscale: false, hovertemplate: '%{y}<br>%{x}<br>correlation %{z:.2f}<extra></extra>' }],
      { xaxis: { showticklabels: false }, yaxis: { autorange: 'reversed', tickfont: { size: 10 } }, margin: { l: 190 } });
    p4.body.append(h('p', { class: 'faint' }, 'Orange means the two strategies rise and fall together, blue means they move in opposite directions, and grey means no link. Strategies with low correlation combine well.'));

    // blend of chosen strategies
    const p5 = panel({ title: 'Combine strategies', sub: 'Equal shares, put back to equal at each month end', span: 12 }), b5 = h('div'); p5.body.append(b5);
    out.append(p5.el, h('div', { class: 's12' }, read('The blend moves money between strategies once a month without extra costs, which slightly flatters it. All numbers use today\'s NIFTY 100 members (survivorship bias) and paper money; nothing here is a recommendation.')));
    const picks = h('div', { class: 'sl-blend' }, ...tries.map((r) => check({ label: r.k, value: s.blend.includes(r.id), onChange: (v) => { s.blend = v ? [...new Set([...s.blend, r.id])] : s.blend.filter((x) => x !== r.id); saveState(s); drawBlend(); } })));
    const kb = h('div'), cb = chartBox();
    b5.append(picks, kb, cb);
    function drawBlend() {
      const chosen = tries.filter((r) => s.blend.includes(r.id));
      kb.innerHTML = '';
      if (chosen.length < 2) { kb.append(h('p', { class: 'faint' }, 'Tick at least two strategies.')); Plotly_purge(cb); return; }
      const bl = M.blend(D, chosen.map((r) => r.res)), x = M.stats(D, bl, from, '2099', bh);
      const bestOne = chosen.slice().sort((a, z2) => z2.sharpe - a.sharpe)[0];
      kb.append(kpis([
        { l: 'Blend return a year', v: pct(x.cagr), d: `NIFTY 50 ETF ${pct(nb.cagr)}`, tone: x.cagr >= nb.cagr ? 'pos' : 'neg' },
        { l: 'Blend Sharpe', v: fmt(x.sharpe), d: `Best single choice: ${bestOne.k} ${fmt(bestOne.sharpe)}` },
        { l: 'Blend worst fall', v: pct(x.mdd), d: `NIFTY ${pct(nb.mdd)}`, tone: 'neg' },
        { l: 'Blend volatility', v: pct(x.vol), d: `Average of the parts ${pct(chosen.reduce((a, r) => a + r.vol, 0) / chosen.length)}` },
      ]));
      const tb = bl.t0, dd = D.d.slice(tb);
      draw(cb, [line(dd, Array.from(bl.E.subarray(tb)), 'Blend', c.accent, { line: { width: 2.4, color: c.accent } }), line(dd, Array.from(bh.E.subarray(tb), (v) => v / bh.E[tb]), 'NIFTY 50 ETF', c.c[0], { line: { width: 1.4, color: c.c[0] } })],
        { yaxis: { type: 'log', title: { text: 'Growth of Rs 1' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    }
    const Plotly_purge = (el) => { el.innerHTML = ''; };
    drawBlend();
  }
}
