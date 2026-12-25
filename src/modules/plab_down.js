// Portfolio Lab: Downside tab (downside beta, capture, tail measures, drawdowns) and Score tab (FinZoid score out of 10).
import { h, panel, kpis, table, read } from '../lib/ui.js';
import { draw, line, bars, dots, hline } from '../lib/chart.js';
import { pct, spct, fmt } from '../lib/format.js';
import { downside } from '../lib/downside.js';
import { collect } from '../lib/preport.js';

const f2 = (v) => (v == null ? '–' : fmt(v, 2));

export async function downTab(root, P, c) {
  const Dn = downside(P), p = Dn.p;
  const k = kpis([
    { l: 'Downside beta', v: f2(p.bD), d: `upside beta ${f2(p.bU)} · all days ${f2(p.beta)}`, tone: p.bD != null && p.bD > (p.bU ?? 1) + 0.05 ? 'neg' : 'pos' },
    { l: 'Daily down capture', v: pct(p.capD, 0), d: `up capture ${pct(p.capU, 0)}`, tone: p.capD < p.capU ? 'pos' : 'neg' },
    { l: 'Tail beta (worst 5% of days)', v: f2(p.tailBeta), d: `tail dependence ${pct(p.tailDep, 0)}` },
    { l: 'Semi-deviation, a year', v: pct(Dn.semi, 1), d: `NIFTY 50 ${pct(Dn.semiB, 1)}` },
    { l: 'Expected shortfall 99%', v: pct(Dn.es99, 2), d: `1 day · NIFTY 50 ${pct(Dn.es99B, 2)}` },
    { l: 'Worst 3 months', v: spct(Dn.w63, 1), d: `NIFTY 50 ${spct(Dn.w63B, 1)}`, tone: 'neg' },
  ]);
  const p1 = panel({ title: 'Measures on bad days', sub: 'portfolio against the NIFTY 50 over the history window', span: 6, flush: true });
  const rows = [
    ['Beta, all days', p.beta, 1, 'x'], ['Downside beta (below-average NIFTY days)', p.bD, 1, 'x'], ['Upside beta', p.bU, 1, 'x'], ['Beta asymmetry (down minus up)', p.asym, 0, 'x'],
    ['Semi-variance beta (Estrada)', p.bEst, 1, 'x'], ['Downside correlation', p.cD, 1, 'x'], ['Upside correlation', p.cU, 1, 'x'],
    ['Daily down capture', p.capD, 1, 'p'], ['Daily up capture', p.capU, 1, 'p'], ['Tail beta', p.tailBeta, 1, 'x'], ['Lower tail dependence', p.tailDep, 1, 'p'],
    ['Semi-deviation, a year', Dn.semi, Dn.semiB, 'p'], ['Expected shortfall 95%, 1 day', Dn.es95, Dn.es95B, 'p'], ['Expected shortfall 99%, 1 day', Dn.es99, Dn.es99B, 'p'],
    ['Worst 21 days', Dn.w21, Dn.w21B, 's'], ['Worst 63 days', Dn.w63, Dn.w63B, 's'], ['Maximum drawdown', Dn.mdd, Dn.mddB, 's'],
    ['Time under water', Dn.under, Dn.underB, 'p'], ['Longest spell under water, days', Dn.longest, Dn.longestB, 'd'], ['Average losing day', Dn.avgLoss, Dn.avgLossB, 's'],
  ].map(([m, a, b, t]) => ({ m, a, b, t }));
  const F = (v, t) => (v == null ? '–' : t === 'p' ? pct(v, 1) : t === 's' ? spct(v, 2) : t === 'd' ? String(v) : fmt(v, 2));
  p1.body.append(table({ columns: [{ key: 'm', label: 'Measure', nosort: true }, { key: 'a', label: 'Portfolio', num: true, nosort: true, fmt: (v, r) => F(v, r.t) }, { key: 'b', label: 'NIFTY 50', num: true, nosort: true, fmt: (v, r) => F(v, r.t) }], rows, maxHeight: 0 }));
  const p2 = panel({ title: 'Daily returns against the NIFTY 50', sub: 'red line: fit on falling-market days · grey: rising days', span: 6 }), c2 = h('div', { class: 'chart tall' }); p2.body.append(c2);
  const p3 = panel({ title: 'Downside and upside beta by holding', sub: 'a holding with a red bar well above its grey bar falls harder than it rises', span: 12 }), c3 = h('div', { class: 'chart' }); p3.body.append(c3);
  const p4 = panel({ title: 'By holding', span: 12, flush: true });
  p4.body.append(table({ columns: [
    { key: 'name', label: 'Holding' }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v, 1) }, { key: 'beta', label: 'Beta', num: true, fmt: f2 }, { key: 'bD', label: 'Down beta', num: true, fmt: f2 }, { key: 'bU', label: 'Up beta', num: true, fmt: f2 },
    { key: 'asym', label: 'Asymmetry', num: true, fmt: f2, cls: (v) => (v > 0.1 ? 'neg' : v < -0.1 ? 'pos' : '') }, { key: 'capD', label: 'Down capture', num: true, fmt: (v) => pct(v, 0) }, { key: 'capU', label: 'Up capture', num: true, fmt: (v) => pct(v, 0) },
    { key: 'tailBeta', label: 'Tail beta', num: true, fmt: f2 }, { key: 'tailDep', label: 'Tail dependence', num: true, fmt: (v) => pct(v, 0) }, { key: 'semi', label: 'Semi-dev.', num: true, fmt: (v) => pct(v, 1) },
    { key: 'es95', label: 'ES 95%', num: true, fmt: (v) => pct(v, 2) }, { key: 'shareD', label: 'Share of downside', num: true, fmt: (v) => pct(v, 1), cls: (v, r) => (v > r.w * 1.3 ? 'neg' : '') },
  ], rows: Dn.per, maxHeight: 520, initialSort: ['shareD', -1] }));
  const p5 = panel({ title: 'Rolling one-year downside and upside beta', span: 6 }), c5 = h('div', { class: 'chart' }); p5.body.append(c5);
  const p6 = panel({ title: 'Under water: fall from the last high', span: 6 }), c6 = h('div', { class: 'chart' }); p6.body.append(c6);
  const p7 = panel({ title: 'How to read this', span: 12 });
  p7.body.append(read('<b>Downside beta</b> is the beta measured only on days the NIFTY 50 is below its average day, and <b>upside beta</b> on the other days (Bawa and Lindenberg 1977; Ang, Chen and Xing 2006 found that stocks with high downside beta earn a premium because investors dislike them). The <b>semi-variance beta</b> of Estrada (2002) uses only the below-average parts of both series. <b>Capture</b> is the average daily move on NIFTY down (or up) days as a share of the NIFTY move. <b>Tail beta</b> uses only the NIFTY 50\'s worst 5% of days; <b>tail dependence</b> is how often the holding has one of its own worst 5% of days on those days (5% means no link). <b>Share of downside</b> is weight times downside beta as a share of the total: where the falls come from. All from daily returns over the chosen history window.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, p4.el, p5.el, p6.el, p7.el));
  // scatter with two fitted lines
  const mm = Dn.m.reduce((a, x) => a + x, 0) / Dn.m.length, mr = Dn.r.reduce((a, x) => a + x, 0) / Dn.r.length;
  const lo = Math.min(...Dn.m), hi = Math.max(...Dn.m);
  const fit = (b, x0, x1) => [[x0 * 100, x1 * 100], [(mr + b * (x0 - mm)) * 100, (mr + b * (x1 - mm)) * 100]];
  const fd = fit(p.bD ?? 0, lo, mm), fu = fit(p.bU ?? 0, mm, hi);
  await draw(c2, [dots(Dn.m.map((x) => x * 100), Dn.r.map((x) => x * 100), 'Days', c.c[0], { marker: { size: 4, opacity: 0.35, color: c.c[0] } }),
    line(fd[0], fd[1], `Down beta ${f2(p.bD)}`, c.neg, { line: { width: 2.4, color: c.neg } }), line(fu[0], fu[1], `Up beta ${f2(p.bU)}`, c.muted, { line: { width: 2.4, color: c.muted } })],
    { xaxis: { title: { text: 'NIFTY 50 daily return, %' } }, yaxis: { title: { text: 'Portfolio daily return, %' } }, legend: { orientation: 'h', y: -0.2 } });
  const names = Dn.per.map((x) => x.id.replace(/^US:/, '').replace(/^MF:.*/, 'Fund'));
  await draw(c3, [bars(names, Dn.per.map((x) => x.bD), 'Downside beta', c.neg), bars(names, Dn.per.map((x) => x.bU), 'Upside beta', c.muted)], { barmode: 'group', yaxis: { title: { text: 'beta' } }, shapes: [hline(1, c.faint, 'dot')], legend: { orientation: 'h', y: -0.25 } });
  if (Dn.roll.length > 5) await draw(c5, [line(Dn.roll.map((x) => x[0]), Dn.roll.map((x) => x[1]), 'Downside beta', c.neg), line(Dn.roll.map((x) => x[0]), Dn.roll.map((x) => x[2]), 'Upside beta', c.muted)], { yaxis: { title: { text: 'beta' } }, shapes: [hline(1, c.faint, 'dot')], legend: { orientation: 'h', y: -0.2 } });
  else c5.append(read('Needs more than about 300 trading days of history.'));
  await draw(c6, [line(Dn.dates, Dn.dd.map((x) => x * 100), 'Portfolio', c.neg, { fill: 'tozeroy', line: { width: 1.2, color: c.neg } }), line(Dn.dates, Dn.ddB.map((x) => x * 100), 'NIFTY 50', c.muted, { line: { width: 1, color: c.muted } })], { yaxis: { title: { text: '%' } }, legend: { orientation: 'h', y: -0.2 } });
}

export async function scoreTab(root, P, c, { getLab }) {
  const R = await collect(P, getLab());
  const S = R.score, f1 = (v) => (v == null ? '–' : v.toFixed(1));
  const tone = (s) => (s >= 6.5 ? 'pos' : s < 5 ? 'neg' : '');
  const k = kpis([
    { l: 'Long-term score', v: `${f1(S.long.score)} / 10`, d: S.bands.long, tone: tone(S.long.score) },
    { l: 'Short-term score', v: `${f1(S.short.score)} / 10`, d: S.bands.short, tone: tone(S.short.score) },
    { l: 'Overall', v: `${f1(S.overall)} / 10`, d: `${S.bands.overall} · 60% long term, 40% short term`, tone: tone(S.overall) },
  ]);
  const part = (T, title, sub) => {
    const p = panel({ title, sub, span: 6, flush: true, cls: 'wrapcells' });
    p.body.append(table({ columns: [{ key: 'area', label: 'Area' }, { key: 'name', label: 'Measure' }, { key: 'val', label: 'Value' },
      { key: 'pts', label: 'Points', num: true, fmt: (v, r) => (v == null ? 'not measured' : `${f1(v)} / ${f1(r.max)}`), cls: (v, r) => (v == null ? 'faint' : v / r.max >= 0.66 ? 'pos' : v / r.max < 0.33 ? 'neg' : '') },
      { key: 'rule', label: 'Scale', nosort: true }], rows: T.parts, maxHeight: 0 }));
    return p;
  };
  const pL = part(S.long, `Long term: ${f1(S.long.score)} of 10`, 'quality of the mix over the history window');
  const pS = part(S.short, `Short term: ${f1(S.short.score)} of 10`, 'model and market readings for the next weeks to months');
  const pC = panel({ title: 'Points earned against the maximum', span: 12 }), cC = h('div', { class: 'chart tall' }); pC.body.append(cC);
  const pN = panel({ title: 'How the score works', span: 12 });
  pN.body.append(read('Each part turns one measure into points on a straight line between a poor level (no points) and a strong level (full points), shown in the Scale column; the weights of each score add up to 10. When a part cannot be measured for a portfolio (for example, no holding is ranked by the model) its weight is shared over the other parts. The levels are fixed yardsticks for Indian equity portfolios (for reference, the NIFTY 50 price index from January 2015 to December 2026 grew 9.9% a year with volatility of 16.1%, a Sharpe ratio of 0.26 at a 6.5% risk-free rate and a worst fall of −38.4%; on the history since 2015 the index alone scores 4.1 for the long term, and the NIFTYBEES ETF, which also earns dividends, 5.2), chosen by judgement and applied the same way to every portfolio. Bands: 8 or more excellent, 6.5 to 8 good, 5 to 6.5 fair, 3.5 to 5 weak, below 3.5 poor. The score is in both downloadable reports. It summarises the past and today\'s model readings; it is not a forecast or advice.'));
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pL.el, pS.el, pC.el, pN.el));
  const all = [...S.long.parts.map((x) => ({ ...x, g: 'Long' })), ...S.short.parts.map((x) => ({ ...x, g: 'Short' }))].filter((x) => x.pts != null);
  const lab = all.map((x) => `${x.g[0]}: ${x.name.length > 30 ? x.name.slice(0, 29) + '…' : x.name}`);
  await draw(cC, [bars(lab, all.map((x) => x.max), 'Maximum', c.faint), bars(lab, all.map((x) => x.pts), 'Earned', c.accent)], { barmode: 'overlay', yaxis: { title: { text: 'points' } }, xaxis: { tickangle: -40 }, legend: { orientation: 'h', y: 1.1 } });
}
