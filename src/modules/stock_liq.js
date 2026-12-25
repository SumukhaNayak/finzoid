// Stock Desk, Liquidity tab: Amihud illiquidity, spread estimates and other liquidity measures for every NIFTY 500 stock and ETF,
// a page for one stock with monthly history, and a calculator for the cost and time to sell a position.
import { h, panel, kpis, table, read, chartBox, seg, select, numInput, downloadCSV } from '../lib/ui.js';
import { draw, colors, bars, line, dots } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, fmt, int, rs } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';
import { measures, monthly, exitCost, grade, NOTES } from '../lib/liq.js';

const bps = (v, d = 0) => (v == null || !isFinite(v) ? '–' : fmt(v * 1e4, d));
const GN = { 'NIFTY 100': 'NIFTY 100', 'NIFTY 500': 'Rest of NIFTY 500', ETF: 'ETF' };
const getL = () => ({ g: 'all', sec: 'all', s: 'HDFCBANK', pos: 1000000, part: 10, ...(getMe().liq || {}) });
const setL = (p) => setMe({ liq: { ...getL(), ...p } });
const rerender = () => window.dispatchEvent(new Event('finzoid-rerender'));

export async function liqData() { return load('insights/liquidity').catch(() => null); }

/** Small panel for the Quote page. */
export async function liqPanel(id) {
  const L = await liqData();
  const r = L && L.rows[id];
  if (!r) return null;
  const gd = grade(r.score), med = L.med[r.g] || {};
  const p = panel({ title: 'Liquidity', sub: `last ${L.window} trading days to ${L.date}`, span: 4, actions: [h('a', { class: 'btn sm', href: `#/stock/liq?s=${encodeURIComponent(id)}` }, 'All measures')] });
  p.body.append(kpis([
    { l: 'Daily traded value', v: `Rs ${int(r.adv)} cr`, d: `rank ${r.advRank} of ${L.n} · group median Rs ${int(med.adv)} cr` },
    { l: 'Amihud illiquidity', v: fmt(r.amihud, 3), d: `% move per Rs 100 cr · median ${fmt(med.amihud, 3)}` },
    { l: 'Estimated spread', v: `${bps(r.cs)} bp`, d: `Corwin-Schultz · Abdi-Ranaldo ${bps(r.ar)} bp` },
    { l: 'Liquidity grade', v: gd ? `${gd[1]} · ${fmt(r.score, 0)}` : '–', d: gd ? `${gd[2]}, of 100 among NIFTY 500 and ETFs` : '' },
  ]));
  return p.el;
}

export async function liquidity(root, c, params = {}) {
  if (params.s) setL({ s: decodeURIComponent(params.s).toUpperCase() });
  const S = getL();
  const [L, uni, cal] = await Promise.all([liqData(), load('portal/universe'), load('portal/cal')]);
  if (!L) { root.append(read('The liquidity file is not built yet. It is made with the nightly data run.')); return; }
  const info = new Map(uni.series.map((u) => [u.t, u]));
  let all = Object.entries(L.rows).map(([t, r]) => ({ t, n: (info.get(t) || {}).n || t, s: (info.get(t) || {}).s || '', ...r, grade: (grade(r.score) || [])[1] || '' }));
  const secs = [...new Set(all.filter((r) => r.g !== 'ETF').map((r) => r.s))].sort();
  let rows = all.filter((r) => (S.g === 'all' || r.g === S.g) && (S.sec === 'all' || r.s === S.sec));
  const posV = S.pos, part = S.part / 100;
  rows = rows.map((r) => { const e = exitCost(r, posV, part); return { ...r, days: e ? e.days : null, cost: e ? e.cost : null }; });

  const ctl = h('div', { class: 'plab-goal' },
    seg({ label: 'Group', options: [['all', 'All'], ['NIFTY 100', 'NIFTY 100'], ['NIFTY 500', 'Rest of NIFTY 500'], ['ETF', 'ETFs']], value: S.g, onChange: (v) => { setL({ g: v }); rerender(); } }),
    select({ label: 'Sector', options: [['all', 'All sectors'], ...secs.map((s) => [s, s])], value: S.sec, onChange: (v) => { setL({ sec: v }); rerender(); } }),
    numInput({ label: 'Position to sell (Rs)', value: posV, onChange: (v) => { setL({ pos: Math.max(1000, v) }); rerender(); } }),
    numInput({ label: 'Most you trade of a day\'s volume', value: S.part, suffix: '%', onChange: (v) => { setL({ part: Math.min(100, Math.max(1, v)) }); rerender(); } }));

  const med = (k) => { const a = rows.map((r) => r[k]).filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const k = kpis([
    { l: 'Stocks and ETFs', v: int(rows.length), d: S.g === 'all' ? 'NIFTY 500 and ETFs' : GN[S.g] },
    { l: 'Median daily traded value', v: `Rs ${int(med('adv'))} cr`, d: 'last 60 trading days' },
    { l: 'Median Amihud', v: fmt(med('amihud'), 3), d: '% price move per Rs 100 crore' },
    { l: 'Median spread estimate', v: `${bps(med('cs'))} bp`, d: 'Corwin-Schultz, from highs and lows' },
    { l: `Thin (grade D or E)`, v: int(rows.filter((r) => r.score < 40).length), d: 'score below 40 of 100', tone: 'neg' },
  ]);

  // table of all
  const cols = [
    { key: 't', label: 'Symbol' }, { key: 'n', label: 'Name' }, { key: 's', label: 'Sector' },
    { key: 'adv', label: 'Traded a day, Rs cr', num: true, fmt: (v) => int(v), tip: 'Average daily traded value, last 60 trading days' },
    { key: 'amihud', label: 'Amihud', num: true, fmt: (v) => fmt(v, 3), tip: '% price move per Rs 100 crore traded (Amihud 2002); higher is less liquid' },
    { key: 'amivest', label: 'Amivest, Rs cr per 1%', num: true, fmt: (v) => int(v) },
    { key: 'cs', label: 'CS spread, bp', num: true, fmt: (v) => bps(v), tip: 'Corwin-Schultz high-low spread estimate' },
    { key: 'ar', label: 'AR spread, bp', num: true, fmt: (v) => bps(v), tip: 'Abdi-Ranaldo close-high-low spread estimate' },
    { key: 'roll', label: 'Roll, bp', num: true, fmt: (v) => bps(v) },
    { key: 'zero', label: 'Zero-return days', num: true, fmt: (v) => pct(v, 1) },
    { key: 'turn', label: 'Turnover a year', num: true, fmt: (v) => (v == null ? '–' : pct(v, 0)), tip: 'Traded value in a year as a share of market value' },
    { key: 'days', label: `Days to sell ${rs(posV)}`, num: true, fmt: (v) => (v == null ? '–' : v < 0.01 ? '<0.01' : fmt(v, 2)), cls: (v) => (v > 1 ? 'neg' : '') },
    { key: 'cost', label: 'Exit cost', num: true, fmt: (v) => (v == null ? '–' : pct(v, 2)), tip: 'Square-root impact plus half the spread estimate' },
    { key: 'score', label: 'Score', num: true, fmt: (v) => fmt(v, 0) }, { key: 'grade', label: 'Grade', cls: (v) => (v === 'A' || v === 'B' ? 'pos' : v === 'D' || v === 'E' ? 'neg' : '') },
  ];
  const pT = panel({ title: 'Liquidity of every stock and ETF', sub: `last ${L.window} trading days to ${L.date} · click a row for its page`, span: 12, flush: true, cls: 'wrapcells',
    actions: [h('button', { type: 'button', class: 'btn sm', onclick: () => downloadCSV('finzoid-liquidity.csv', rows.map(({ t, n, g, s, adv, amihud, amivest, cs, ar, roll, zero, kyle, gamma, turn, score, grade: gr }) => ({ t, n, g, s, adv, amihud, amivest, cs, ar, roll, zero, kyle, gamma, turn, score, grade: gr }))) }, 'Download (CSV)')] });
  pT.body.append(table({ columns: cols, rows, maxHeight: 520, initialSort: ['adv', -1], onRowClick: (r) => { setL({ s: r.t }); location.hash = `#/stock/liq?s=${encodeURIComponent(r.t)}`; } }));

  // scatter: traded value against Amihud, log scales
  const pX = panel({ title: 'Traded value and price impact', sub: 'each dot is a stock or ETF; both axes on log scales', span: 6 }), cX = chartBox(); pX.body.append(cX);
  // one stock
  const one = L.rows[S.s] ? S.s : 'HDFCBANK';
  const r1 = L.rows[one], u1 = info.get(one) || { n: one };
  const [px, mkt] = await Promise.all([load('portal/px/' + one), load('portal/px/NIFTY50')]);
  const m1 = measures(px, mkt), hist = monthly(px, cal, px.c.length - 1260), e1 = exitCost(m1, posV, part), g1 = grade(r1.score);
  const pO = panel({ title: `${u1.n} (${one})`, sub: `grade ${g1 ? g1[1] + ', ' + g1[2] : '–'} · score ${fmt(r1.score, 0)} of 100 · ${GN[r1.g] || r1.g}`, span: 6, flush: true });
  const gm = L.med[r1.g] || {};
  pO.body.append(table({ columns: [{ key: 0, label: 'Measure', nosort: true }, { key: 1, label: 'This stock', num: true, nosort: true }, { key: 2, label: `Median, ${GN[r1.g] || r1.g}`, num: true, nosort: true }], maxHeight: 0, rows: [
    ['Daily traded value, Rs cr (60 days)', int(m1.adv), int(gm.adv)], ['Daily traded value, Rs cr (250-day average)', int(m1.adv250), '–'],
    ['Amihud, % per Rs 100 cr', fmt(m1.amihud, 3), fmt(gm.amihud, 3)], ['Amivest, Rs cr per 1% move', int(m1.amivest), '–'],
    ['Corwin-Schultz spread, bp', bps(m1.cs), bps(gm.cs)], ['Abdi-Ranaldo spread, bp', bps(m1.ar), bps(gm.ar)], ['Roll spread, bp', bps(m1.roll), bps(gm.roll)],
    ['Zero-return days', pct(m1.zero, 1), pct(gm.zero, 1)], ['Kyle lambda, bp per √(Rs cr)', bps(m1.kyle, 1), '–'],
    ['Pastor-Stambaugh gamma, bp per Rs 100 cr', bps(m1.gamma, 1), '–'], ['Turnover a year', r1.turn == null ? '–' : pct(r1.turn, 0), '–'],
    ['Day-to-day swing in traded value (CV)', fmt(m1.cv, 2), '–'], ['Daily volatility', pct(m1.vol, 2), '–'],
    [`Days to sell ${rs(posV)} at ${S.part}% of volume`, e1 ? fmt(e1.days, 2) : '–', '–'], ['Exit cost (impact + half spread)', e1 ? `${pct(e1.cost, 2)} · ${rs(e1.costRs)}` : '–', '–'],
    ['Liquidity add-on to 1-day VaR (Bangia et al.)', e1 ? `${pct(e1.lAdd, 2)} · ${rs(e1.lAddRs)}` : '–', '–'],
  ] }));
  const pH1 = panel({ title: 'Monthly spread estimate', sub: 'Corwin-Schultz, average of the month, basis points', span: 6 }), cH1 = chartBox(); pH1.body.append(cH1);
  const pH2 = panel({ title: 'Monthly traded value', sub: 'average per day, Rs crore', span: 6 }), cH2 = chartBox(); pH2.body.append(cH2);

  const pN = panel({ title: 'How each measure is worked out', span: 12, flush: true, cls: 'wrapcells' });
  pN.body.append(table({ columns: [{ key: 0, label: 'Measure', nosort: true }, { key: 1, label: 'Meaning and formula', nosort: true }], rows: NOTES, maxHeight: 0 }));
  const notes = read('All measures use the last 250 trading days of daily NSE prices and volumes from Yahoo Finance. The spread estimates come from daily highs, lows and closes, not from quoted bid and ask prices, which NSE sells under licence. They rank stocks well but overstate the spread of very liquid stocks: large NIFTY stocks trade at spreads of about 1 to 5 basis points, while the high-low estimators give tens of basis points. Use them to compare stocks, not as the exact cost of a trade.',
    'The exit cost uses the square-root law with a coefficient of 1, a rule of thumb from studies of large orders; real costs depend on the time of day, the order type and the news. Nothing here is a recommendation.');

  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pT.el, pO.el, pX.el, pH1.el, pH2.el, pN.el, h('div', { class: 's12' }, notes)));
  const groups = [['NIFTY 100', c.c[0]], ['NIFTY 500', c.c[1]], ['ETF', c.c[2]]];
  await draw(cX, groups.map(([g, col]) => { const a = rows.filter((r) => r.g === g && r.adv > 0 && r.amihud > 0); return dots(a.map((r) => r.adv), a.map((r) => r.amihud), GN[g], col, { text: a.map((r) => r.t), marker: { color: col, size: 6, opacity: 0.75 }, hovertemplate: '%{text}<br>Rs %{x:,.0f} cr a day<br>Amihud %{y:.3f}<extra></extra>' }); }).filter((t) => t.x.length),
    { xaxis: { type: 'log', title: { text: 'Daily traded value, Rs crore' } }, yaxis: { type: 'log', title: { text: 'Amihud, % per Rs 100 crore' } }, legend: { orientation: 'h', y: -0.2 } });
  await draw(cH1, [line(hist.map((x) => x.m), hist.map((x) => x.cs * 1e4), 'Spread estimate', c.accent)], { yaxis: { title: { text: 'bp' }, rangemode: 'tozero' }, showlegend: false });
  await draw(cH2, [bars(hist.map((x) => x.m), hist.map((x) => x.adv), 'Traded value', c.accent)], { yaxis: { title: { text: 'Rs crore a day' } }, showlegend: false });
}
