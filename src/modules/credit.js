// Credit Risk India: Merton PD, loan book, portfolio loss, stress, ECL staging and counterparty risk.
import { h, panel, chartBox, kpis, slider, seg, select, check, button, table, read, idle, debounce, downloadCSV, numInput } from '../lib/ui.js';
import { draw, colors, line, thin, dots, bars, vline, hline, withAlpha } from '../lib/chart.js';
import { load, rows } from '../lib/data.js';
import * as M from '../lib/math.js';
import * as K from '../lib/credit.js';
import { fmt, pct, cr, pdFmt, pval, int } from '../lib/format.js';

export const meta = {
  title: 'Credit Risk India',
  sub: 'Merton distance to default for NSE-listed companies, a hypothetical Rs 23,572 crore loan book, and RBI\'s 2027 expected credit loss rules.',
  tabs: [
    ['book', 'Loan book'],
    ['merton', 'Merton lab'],
    ['firm', 'Firm monitor'],
    ['validation', 'Validation'],
    ['loss', 'Portfolio loss'],
    ['stress', 'Stress test'],
    ['ecl', 'ECL & staging'],
    ['cp', 'Counterparty & WWR'],
  ],
};

const PHI = 0.85; // persistence of PD log-odds over a year, from the project's ECL run

function gradeColor(g, C) {
  const map = { 'AA or better': C.c[0], A: C.c[2], BBB: C.c[3], BB: C.c[1], B: C.c[7], C: C.c[4] };
  return map[g] || C.faint;
}

export async function render(root, tab, params) {
  const fn = { book, merton, firm, validation, loss, stress, ecl, cp }[tab];
  return fn(root, params);
}

async function getBook() {
  const d = await load('credit_book');
  return { d, B: rows(d.book), T: d.tables, par: d.tables.params.merton_calibration };
}

const realLabel = h('span'); void realLabel;

// ------------------------------------------------------------------ 1. Loan book
async function book(root) {
  const { B, T } = await getBook();
  const C = colors();
  const sectors = ['All', ...[...new Set(B.map((r) => r.sector))].sort()];
  const st = { sector: 'All', grade: 'All', q: '' };
  const k = kpis([]);
  const sSel = select({ label: 'Sector', options: sectors, value: 'All', onChange: (v) => { st.sector = v; upd(); } });
  const gSel = select({ label: 'Grade', options: ['All', ...K.GRADES], value: 'All', onChange: (v) => { st.grade = v; upd(); } });
  const q = h('input', { type: 'text', placeholder: 'Search a company or symbol' });
  q.addEventListener('input', debounce(() => { st.q = q.value.toLowerCase(); upd(); }, 120));
  const p0 = panel({ title: 'Hypothetical loan book, 30 September 2026', badge: 'real', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Real companies, prices, balance sheets and defaults; <b>hypothetical loans</b>. Each company gets a limit of 5% of its borrowings (Rs 25 to 1,500 crore): 60% a term loan, 40% a working-capital line half drawn. EAD = drawn + 75% of undrawn. PD comes from the Merton distance to default, calibrated to a 1% central tendency with a 3 bp floor. LGD 67.24% from IBBI recoveries. Click a row to see the firm\'s history.' }),
    h('div', { class: 'controls row' }, sSel, gSel, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Search')), q)));
  const p1 = panel({ title: 'Distance to default vs PD', sub: 'bubble size = EAD', badge: 'real', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Exposure and expected loss by sector', badge: 'real', span: 5 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Loans', badge: 'real', span: 12, actions: [button('Download CSV', () => downloadCSV('loan_book.csv', current), 'sm')] });
  const tb = h('div'); p3.body.append(tb);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  let current = B;
  function upd() {
    current = B.filter((r) => (st.sector === 'All' || r.sector === st.sector) && (st.grade === 'All' || r.grade === st.grade) && (!st.q || r.name.toLowerCase().includes(st.q) || r.symbol.toLowerCase().includes(st.q)));
    const ead = M.sum(current.map((r) => r.ead)), el = M.sum(current.map((r) => r.el_lgd_ibbi)), cap = M.sum(current.map((r) => r.irb_capital_lgd_45));
    const wpd = M.sum(current.map((r) => r.pd * r.ead)) / ead;
    const ps = T.portfolio_summary;
    k.update([
      { l: 'Loans', v: String(current.length), d: `of ${B.length}` },
      { l: 'Exposure at default', v: cr(ead), d: `limits ${cr(M.sum(current.map((r) => r.limit)))}` },
      { l: 'Expected loss', v: cr(el, 1), tone: 'acc', d: `${(el / ead * 1e4).toFixed(0)} bp of EAD` },
      { l: 'EAD-weighted PD', v: pdFmt(wpd) },
      { l: 'Basel IRB capital (LGD 45%)', v: cr(cap), d: `RWA ${cr(cap * 12.5)}` },
      { l: '99.9% loss, whole book', v: cr(ps.mc_var_999[0]), d: 'Monte Carlo, project' },
    ]);
    const byG = K.GRADES.map((g) => current.filter((r) => r.grade === g)).filter((a) => a.length);
    draw(c1, byG.map((a) => ({
      type: 'scatter', mode: 'markers', name: a[0].grade, x: a.map((r) => r.dd), y: a.map((r) => r.pd),
      text: a.map((r) => r.name), customdata: a.map((r) => [r.ead, r.sector, r.symbol]),
      marker: { size: a.map((r) => 6 + Math.sqrt(r.ead) / 2.2), color: withAlpha(gradeColor(a[0].grade, C), 0.8), line: { width: 1, color: C.panel } },
      hovertemplate: '<b>%{text}</b><br>%{customdata[1]}<br>DD %{x:.2f} · PD %{y:.3%}<br>EAD Rs %{customdata[0]:,.0f} cr<extra></extra>',
    })), { xaxis: { title: { text: 'distance to default (σ)' } }, yaxis: { type: 'log', title: { text: 'calibrated 1-year PD' }, tickformat: '.2%' } });
    c1.removeAllListeners?.('plotly_click');
    c1.on?.('plotly_click', (e) => { const s = e.points[0].customdata[2]; location.hash = `#/credit/firm?s=${s}`; });
    const secs = [...new Set(current.map((r) => r.sector))];
    const agg = secs.map((s) => { const a = current.filter((r) => r.sector === s); return { s, ead: M.sum(a.map((r) => r.ead)), el: M.sum(a.map((r) => r.el_lgd_ibbi)) }; }).sort((a, b) => a.ead - b.ead);
    draw(c2, [
      { type: 'bar', orientation: 'h', y: agg.map((a) => a.s), x: agg.map((a) => a.ead), name: 'EAD (Rs cr)', marker: { color: withAlpha(C.c[0], 0.85) }, hovertemplate: '%{y}<br>EAD Rs %{x:,.0f} cr<extra></extra>' },
      { type: 'scatter', mode: 'markers', y: agg.map((a) => a.s), x: agg.map((a) => a.el), name: 'Expected loss (Rs cr)', xaxis: 'x2', marker: { color: C.accent, size: 9, symbol: 'diamond' }, hovertemplate: '%{y}<br>EL Rs %{x:.2f} cr<extra></extra>' },
    ], { margin: { l: 170, t: 30 }, xaxis: { title: { text: 'EAD, Rs crore' } }, xaxis2: { overlaying: 'x', side: 'top', title: { text: 'EL, Rs crore' }, showgrid: false }, legend: { y: -0.12 } });
    tb.innerHTML = '';
    tb.append(table({
      columns: [
        { key: 'name', label: 'Company' }, { key: 'sector', label: 'Sector' },
        { key: 'grade', label: 'Grade', fmt: (v) => h('span', { class: 'chip', style: { color: gradeColor(v, C), borderColor: withAlpha(gradeColor(v, C), 0.5) } }, v), sort: (r) => K.GRADES.indexOf(r.grade) },
        { key: 'dd', label: 'DD', num: true, fmt: (v) => fmt(v, 2) },
        { key: 'pd', label: 'PD', num: true, fmt: pdFmt },
        { key: 'leverage', label: 'Debt / value', num: true, fmt: (v) => pct(v, 1) },
        { key: 'int_cover', label: 'Interest cover', num: true, fmt: (v) => fmt(v, 1) + 'x' },
        { key: 'ead', label: 'EAD (cr)', num: true, fmt: (v) => int(v) },
        { key: 'el_lgd_ibbi', label: 'EL (cr)', num: true, fmt: (v) => fmt(v, 2) },
        { key: 'irb_capital_lgd_45', label: 'Capital (cr)', num: true, fmt: (v) => fmt(v, 1) },
      ], rows: current, initialSort: ['el_lgd_ibbi', -1], maxHeight: 460,
      onRowClick: (r) => { location.hash = `#/credit/firm?s=${r.symbol}`; },
    }));
  }
  upd();
}

// ------------------------------------------------------------------ 2. Merton lab
async function merton(root) {
  const { B, par } = await getBook();
  const C = colors();
  const st = { E: 10000, D: 6000, sigE: 0.45, r: K.RISK_FREE, mu: 0.08, T: 1 };
  const k = kpis([]);
  const pre = select({ label: 'Load a real company (Sept 2026)', options: [['', 'Custom inputs'], ...B.filter((r) => r.D > 0).sort((a, b) => b.pd - a.pd).map((r) => [r.symbol, `${r.name} (${r.grade})`])], value: '', onChange: (v) => {
    const r = B.find((x) => x.symbol === v); if (!r) return;
    st.E = r.E; st.D = r.D; st.sigE = r.sigma_e; st.mu = Math.max(-0.5, Math.min(0.5, r.ret_1y));
    iE.set(Math.round(st.E)); iD.set(Math.round(st.D)); sS.set(+st.sigE.toFixed(3), true); sMu.set(+st.mu.toFixed(3), true); upd();
  } });
  const iE = numInput({ label: 'Equity market value', suffix: 'Rs cr', value: st.E, onChange: (v) => { st.E = Math.max(v, 1); upd(); } });
  const iD = numInput({ label: 'Default point (borrowings)', suffix: 'Rs cr', value: st.D, onChange: (v) => { st.D = Math.max(v, 0.01); upd(); } });
  const sS = slider({ label: 'Equity volatility σE', min: 0.1, max: 1.2, step: 0.005, value: st.sigE, fmt: (v) => pct(v, 1), onInput: (v) => { st.sigE = v; upd(); } });
  const sMu = slider({ label: 'Asset drift μ', min: -0.5, max: 0.5, step: 0.005, value: st.mu, fmt: (v) => pct(v, 1), onInput: (v) => { st.mu = v; upd(); } });
  const sR = slider({ label: 'Risk-free rate', min: 0.02, max: 0.12, step: 0.0025, value: st.r, fmt: (v) => pct(v, 2), onInput: (v) => { st.r = v; upd(); } });
  const sT = slider({ label: 'Horizon (years)', min: 0.25, max: 5, step: 0.25, value: st.T, fmt: (v) => v + 'y', onInput: (v) => { st.T = v; upd(); } });
  const p0 = panel({ title: 'Equity is a call option on the firm\'s assets', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Merton (1974): shareholders own the assets V but must repay debt D first, so equity E = V·N(d1) − D·e<sup>−rT</sup>·N(d2). Asset value and asset volatility are not observed, so two equations are solved together: the call price and σ<sub>E</sub>·E = N(d1)·σ<sub>V</sub>·V. Distance to default DD = [ln(V/D) + (μ − σ<sub>V</sub>²/2)T] / σ<sub>V</sub>√T is the number of standard deviations between assets and the default point. The project maps DD to PD with a logistic fit on 13 real defaults.' }),
    h('div', { class: 'controls row' }, pre, iE, iD, sS, sMu, sR, sT));
  const p1 = panel({ title: 'Asset value in one horizon', sub: 'lognormal, default if below D', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'PD map: leverage × equity volatility', badge: 'live', span: 5 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Formula', span: 12 });
  const fx = h('div', { class: 'formula' }); p3.body.append(fx, h('p', { class: 'desc', style: { marginTop: '8px' }, html: 'Theory: Merton (1974), KMV (Crosbie and Bohn, 2003). Naive DD: Bharath and Shumway (2008). Implementation and calibration to Indian defaults: Sumukha K Nayak.' }));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  function upd() {
    const { V, sigA } = K.mertonSolve(st.E, st.D, st.sigE, st.r, st.T);
    const dd = K.distanceToDefault(V, st.D, sigA, st.mu, st.T);
    const raw = M.normCdf(-dd);
    const cal = K.pdFromDD(dd, par);
    k.update([
      { l: 'Asset value V', v: cr(V), d: `vs debt ${cr(st.D)}` },
      { l: 'Asset volatility σV', v: pct(sigA, 1), d: `leverage ${pct(st.D / (V), 1)}` },
      { l: 'Distance to default', v: fmt(dd, 2) + 'σ', tone: 'acc' },
      { l: 'Raw Merton PD N(−DD)', v: pdFmt(raw) },
      { l: 'Calibrated PD', v: pdFmt(cal), tone: cal > 0.03 ? 'neg' : cal > 0.005 ? '' : 'pos', d: 'logistic on DD, floor 3 bp' },
      { l: 'Grade', v: K.toGrade(cal), d: 'CRISIL-equivalent' },
    ]);
    const m = Math.log(V) + (st.mu - 0.5 * sigA * sigA) * st.T, s = sigA * Math.sqrt(st.T);
    const lo = Math.exp(m - 4.5 * s), hi = Math.exp(m + 4 * s);
    const xs = M.range(300, lo, (hi - lo) / 299);
    const pdf = xs.map((x) => M.normPdf((Math.log(x) - m) / s) / (x * s));
    const xd = xs.filter((x) => x <= st.D);
    draw(c1, [
      line(xs, pdf, 'Asset value density', C.c[0], { fill: 'tozeroy', fillcolor: withAlpha(C.c[0], 0.1), hovertemplate: 'V = Rs %{x:,.0f} cr<extra></extra>' }),
      line(xd, xd.map((x) => M.normPdf((Math.log(x) - m) / s) / (x * s)), 'Default region', C.neg, { fill: 'tozeroy', fillcolor: withAlpha(C.neg, 0.35), line: { width: 0, color: C.neg }, hoverinfo: 'skip' }),
    ], { xaxis: { title: { text: 'asset value at horizon, Rs crore' } }, yaxis: { showticklabels: false, title: { text: 'density' } }, shapes: [vline(st.D, C.neg, 'dash', 'default point D'), vline(V, C.text2, 'dot', 'V today')] });
    const levs = M.range(19, 0.05, 0.05), vols = M.range(23, 0.15, 0.05);
    const z = vols.map((sv) => levs.map((L) => { const Vv = 100, Dv = L * Vv; const ddx = (Math.log(Vv / Dv) + (st.mu - 0.5 * sv * sv) * st.T) / (sv * Math.sqrt(st.T)); return Math.log10(K.pdFromDD(Math.max(-15, Math.min(15, ddx)), par)); }));
    draw(c2, [{ type: 'heatmap', x: levs, y: vols, z, colorscale: [[0, '#0f4a96'], [0.45, '#338ced'], [0.7, '#d28e05'], [1, '#eb6263']], zmin: -3.6, zmax: 0,
      colorbar: { title: { text: 'log10 PD', side: 'right', font: { size: 10, color: C.muted } }, tickfont: { size: 10, color: C.muted }, thickness: 10 },
      hovertemplate: 'D/V %{x:.0%} · σV %{y:.0%}<br>log10 PD %{z:.2f}<extra></extra>' },
    { type: 'scatter', mode: 'markers', x: [st.D / V], y: [sigA], marker: { size: 12, color: C.text, symbol: 'x' }, name: 'this firm', hoverinfo: 'skip' }],
    { xaxis: { title: { text: 'debt / assets' }, tickformat: '.0%' }, yaxis: { title: { text: 'asset volatility' }, tickformat: '.0%' }, showlegend: false });
    fx.textContent = `PD = max( 1 / (1 + exp(−(${par.intercept_prior_corrected.toFixed(3)} ${par.slope_dd.toFixed(3)}·DD))), 0.0003 )   with DD = ${fmt(dd, 3)}  →  ${pdFmt(cal)}`;
  }
  upd();
}

// ------------------------------------------------------------------ 3. Firm monitor
async function firm(root, params) {
  const [hist, { T }] = await Promise.all([load('credit_history'), getBook()]);
  const C = colors();
  const syms = Object.keys(hist);
  const defs = syms.filter((s) => hist[s].default_date).sort((a, b) => (hist[a].default_date < hist[b].default_date ? -1 : 1));
  const others = syms.filter((s) => !hist[s].default_date).sort((a, b) => hist[a].name.localeCompare(hist[b].name));
  let cur = params?.s && hist[params.s] ? params.s : 'RCOM';
  const LT = rows(T.lead_time);
  const st = { thr: 0.0301, model: 'both' };
  const sel = select({ label: 'Company', options: [...defs.map((s) => [s, `● ${hist[s].name} (defaulted ${hist[s].default_date.slice(0, 7)})`]), ...others.map((s) => [s, hist[s].name])], value: cur, onChange: (v) => { cur = v; upd(); } });
  const sT = slider({ label: 'Warning threshold (PD)', min: 0.005, max: 0.15, step: 0.0005, value: st.thr, fmt: (v) => pct(v, 2), onInput: (v) => { st.thr = v; upd(); } });
  const k = kpis([]);
  const p0 = panel({ title: 'Default early warning, month by month', badge: 'real', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Monthly PD from June 2015 for every company in the sample, including the <b>13 that defaulted</b> between 2017 and 2021 (marked ●). The challenger is a logistic model on accounting ratios (leverage, interest cover, return on assets, size). The default warning fires when PD crosses the threshold, which the project set at 3.01%, the CRISIL BB boundary.' }),
    h('div', { class: 'controls row' }, sel, sT));
  const p1 = panel({ title: 'PD over time', sub: 'log scale', badge: 'real', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Distance to default and leverage', badge: 'real', span: 4 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Warning lead time for the 13 defaulters', badge: 'real', span: 12 });
  p3.body.append(table({
    columns: [
      { key: 'name', label: 'Company' }, { key: 'default_date', label: 'Default date' },
      { key: 'lead_months_merton', label: 'Merton lead (months)', num: true },
      { key: 'lead_months_challenger', label: 'Ratio-model lead (months)', num: true },
      { key: 'pd_t-12', label: 'PD 12m before', num: true, fmt: pdFmt },
      { key: 'pd_t-6', label: 'PD 6m before', num: true, fmt: pdFmt },
      { key: 'pd_t-1', label: 'PD 1m before', num: true, fmt: pdFmt },
    ], rows: LT, maxHeight: 400, onRowClick: (r) => { sel.set(r.symbol); cur = r.symbol; upd(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  }));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  function upd() {
    const f = hist[cur];
    const x = f.date.map((d) => d + '-15');
    let lead = null;
    if (f.default_date) {
      const dd = f.default_date.slice(0, 7);
      // first month of the last unbroken run of flags before default
      let i = f.date.findIndex((d) => d >= dd); if (i < 0) i = f.date.length;
      let j = i - 1; while (j >= 0 && f.pd[j] >= st.thr) j--;
      lead = i - 1 - j;
    }
    const flagged = f.pd.filter((p) => p >= st.thr).length;
    k.update([
      { l: 'Company', v: cur, d: `${f.sector}` },
      { l: 'Latest PD', v: pdFmt(f.pd.at(-1)), d: f.date.at(-1) },
      { l: 'Latest DD', v: fmt(f.dd.at(-1), 2) },
      { l: f.default_date ? 'Months of warning before default' : 'Months flagged', v: f.default_date ? String(lead) : String(flagged), tone: f.default_date ? (lead >= 6 ? 'pos' : 'neg') : (flagged ? 'neg' : 'pos'), d: `threshold ${pct(st.thr, 2)}` },
      { l: 'Defaulted', v: f.default_date ? f.default_date : 'No', tone: f.default_date ? 'neg' : '' },
    ]);
    const shapes = [hline(st.thr, C.warn, 'dash')];
    if (f.default_date) shapes.push(vline(f.default_date, C.neg, 'solid', 'default'));
    draw(c1, [
      line(x, f.pd, 'Merton PD', C.c[0]),
      line(x, f.pdc, 'Ratio-model PD', C.c[3], { line: { color: C.c[3], width: 1.6, dash: 'dot' } }),
    ], { yaxis: { type: 'log', tickformat: '.2%', title: { text: '1-year PD' } }, xaxis: { type: 'date' }, hovermode: 'x unified', shapes });
    draw(c2, [
      line(x, f.dd, 'Distance to default', C.c[0], { line: { width: 1.6, color: C.c[0] } }),
      line(x, f.lev, 'Debt / (debt + equity)', C.c[1], { yaxis: 'y2', line: { width: 1.4, color: C.c[1] } }),
    ], { yaxis: { title: { text: 'DD' } }, yaxis2: { overlaying: 'y', side: 'right', tickformat: '.0%', showgrid: false, title: { text: 'leverage' } }, xaxis: { type: 'date' }, hovermode: 'x unified', shapes: f.default_date ? [vline(f.default_date, C.neg, 'solid')] : [] });
  }
  upd();
}

// ------------------------------------------------------------------ 4. Validation
async function validation(root) {
  const { T } = await getBook();
  const C = colors();
  const auc = rows(T.validation_auc), cal = rows(T.calibration), bt = rows(T.backtest_2018), ew = rows(T.early_warning_summary)[0];
  const k = kpis([
    { l: 'AUC, 12 months, Merton', v: fmt(auc.find((r) => r.horizon_months === 12 && r.model.startsWith('Merton (iter'))?.auc, 3), tone: 'acc' },
    { l: 'AUC among indebted firms', v: '0.89', d: 'the number to trust' },
    { l: 'Median warning', v: `${ew.median_lead_merton} months`, d: `ratio model ${ew.median_lead_challenger}` },
    { l: 'False alarms', v: pct(ew.control_firm_months_flagged_merton, 1), d: 'of healthy firm-months' },
    { l: '2018 backtest: realised loss', v: cr(bt[0].realised_loss), d: `vs 99.9% VaR ${cr(bt[0].mc_var_999_12m)}` },
  ]);
  const p1 = panel({ title: 'Discrimination by horizon', sub: 'AUC with 95% interval', badge: 'real', span: 6 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Calibration by grade', sub: 'model PD vs observed vs CRISIL', badge: 'real', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: '2018 book, looking forward', badge: 'real', span: 12 });
  p3.body.append(read(
    `The March 2018 book had ${bt[0].defaults} defaults within 12 months (${bt[0].defaulted_names}) and ${bt[1].defaults} within 24 months.`,
    `Realised 12-month loss was ${cr(bt[0].realised_loss)} against an expected loss of ${cr(bt[0].expected_loss_12m)}. It sits at the ${pct(bt[0].share_of_simulations_below_realised, 1)} point of the simulated distribution, inside the 99.9% VaR of ${cr(bt[0].mc_var_999_12m)}. The defaulters ranked in the top ${pct(1 - bt[0].median_pd_rank_of_defaulters_pct / 100, 0)} of PDs.`,
    '<b>Weak points stated in the project:</b> only 13 defaults, the PD map was fitted on the same defaults, and the observed BBB rate in this sample is 0.39% against CRISIL\'s 0.52%.',
  ));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p1.el, p2.el, p3.el)));
  const models = [...new Set(auc.map((r) => r.model))];
  draw(c1, models.map((m, i) => {
    const a = auc.filter((r) => r.model === m);
    return { type: 'scatter', mode: 'lines+markers', name: m, x: a.map((r) => r.horizon_months), y: a.map((r) => r.auc), line: { color: C.c[i], width: 2 }, marker: { size: 7, color: C.c[i] },
      error_y: { type: 'data', symmetric: false, array: a.map((r) => r.ci_high - r.auc), arrayminus: a.map((r) => r.auc - r.ci_low), color: withAlpha(C.c[i], 0.5), width: 3 } };
  }), { xaxis: { title: { text: 'months before default' }, tickvals: [3, 6, 12, 24] }, yaxis: { title: { text: 'AUC' }, range: [0.7, 1] }, legend: { orientation: 'h', x: 0, y: -0.22, yanchor: 'top' }, margin: { b: 110 } });
  draw(c2, [
    bars(cal.map((r) => r.grade), cal.map((r) => r.mean_calibrated_pd), 'Model PD', C.c[0]),
    bars(cal.map((r) => r.grade), cal.map((r) => r.observed_rate_reweighted), 'Observed (reweighted)', C.c[2]),
    bars(cal.map((r) => r.grade), cal.map((r) => r.crisil_1y_rate_same_grade), 'CRISIL 1-year rate', C.c[3]),
  ], { barmode: 'group', yaxis: { type: 'log', tickformat: '.2%', title: { text: 'default rate' } } });
}

// ------------------------------------------------------------------ 5. Portfolio loss (Monte Carlo)
async function loss(root) {
  const { B, T } = await getBook();
  const C = colors();
  const ps = T.portfolio_summary;
  const st = { inter: 0.25, intra: 0.32, lgd: K.LGD_IBBI, mult: 1, n: 50000, seed: 7 };
  const k = kpis([]);
  const sI = slider({ label: 'Correlation, across sectors', min: 0, max: 0.6, step: 0.01, value: st.inter, fmt: (v) => v.toFixed(2), onInput: (v) => { st.inter = v; if (st.intra < v) { st.intra = v; sJ.set(v, true); } run(); } });
  const sJ = slider({ label: 'Correlation, same sector', min: 0, max: 0.8, step: 0.01, value: st.intra, fmt: (v) => v.toFixed(2), onInput: (v) => { st.intra = Math.max(v, st.inter); run(); } });
  const sL = slider({ label: 'LGD', min: 0.2, max: 0.95, step: 0.01, value: st.lgd, fmt: (v) => pct(v, 0), onInput: (v) => { st.lgd = v; run(); } });
  const sM = slider({ label: 'PD multiplier', min: 0.5, max: 10, step: 0.1, value: st.mult, fmt: (v) => v.toFixed(1) + 'x', onInput: (v) => { st.mult = v; run(); } });
  const nS = seg({ label: 'Simulations', options: [[20000, '20k'], [50000, '50k'], [100000, '100k']], value: st.n, onChange: (v) => { st.n = +v; run(); } });
  const p0 = panel({ title: 'One-year credit loss distribution', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Each loan defaults when its asset return falls below Φ<sup>−1</sup>(PD). Asset returns share a market factor and a sector factor: A<sub>i</sub> = √ρ<sub>m</sub>·Z + √(ρ<sub>s</sub>−ρ<sub>m</sub>)·S<sub>sector</sub> + √(1−ρ<sub>s</sub>)·ε<sub>i</sub>. The project measured ρ<sub>m</sub> ≈ 0.25 and ρ<sub>s</sub> ≈ 0.32 from 59 months of equity returns. The simulation runs in your browser. The project\'s own run used the full company-by-company correlation matrix.' }),
    h('div', { class: 'controls row' }, sI, sJ, sL, sM, nS));
  const p1 = panel({ title: 'Loss distribution', sub: 'log scale of frequency', badge: 'live', span: 8 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Compared with the project', span: 4 });
  const cmp = h('div'); p2.body.append(cmp);
  const p3 = panel({ title: 'Who drives the tail?', sub: 'share of expected loss when the market factor is at its 1-in-1,000 level', badge: 'live', span: 12 });
  const c3 = chartBox(); p3.body.append(c3);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));

  const secs = [...new Set(B.map((r) => r.sector))];
  const secIdx = B.map((r) => secs.indexOf(r.sector));
  let token = 0;
  const run = debounce(async () => {
    const my = ++token;
    const n = st.n, R = M.rng(st.seed);
    const thr = B.map((r) => M.normInv(Math.min(r.pd * st.mult, 0.999)));
    const exp = B.map((r) => r.ead * st.lgd);
    const a = Math.sqrt(st.inter), b = Math.sqrt(Math.max(st.intra - st.inter, 0)), c = Math.sqrt(1 - st.intra);
    const L = new Float64Array(n);
    const tailContrib = new Float64Array(B.length);
    const S = new Float64Array(secs.length);
    const defaults = new Uint8Array(B.length);
    const chunk = 5000;
    const losses = [];
    for (let s0 = 0; s0 < n; s0 += chunk) {
      for (let s = s0; s < Math.min(n, s0 + chunk); s++) {
        const z = R.n();
        for (let j = 0; j < S.length; j++) S[j] = R.n();
        let l = 0;
        for (let i = 0; i < B.length; i++) { if (a * z + b * S[secIdx[i]] + c * R.n() < thr[i]) l += exp[i]; }
        L[s] = l;
      }
      await idle(() => 0);
      if (my !== token) return;
    }
    const sorted = Float64Array.from(L).sort();
    const q = (p) => M.sortedQuantile(sorted, p);
    const el = M.mean(L), v99 = q(0.99), v999 = q(0.999);
    let es = 0, ce = 0; for (let i = Math.floor(n * 0.999); i < n; i++) { es += sorted[i]; ce++; } es /= ce;
    // tail attribution: rerun the worst scenarios is costly, so attribute by marginal expected loss in stress using the conditional PD at the 99.9% factor
    const zq = M.normInv(0.001);
    B.forEach((r, i) => { const p = M.normCdf((thr[i] - Math.sqrt(st.intra) * zq) / Math.sqrt(1 - st.intra)); tailContrib[i] = p * exp[i]; });
    const asrf = M.sum(B.map((r) => K.vasicekQ(Math.min(r.pd * st.mult, 0.999), Math.max(st.intra, 1e-4)) * r.ead * st.lgd));
    const irb = M.sum(B.map((r) => K.baselK(Math.min(r.pd * st.mult, 0.999), K.LGD_REG) * r.ead));
    k.update([
      { l: 'Expected loss', v: cr(el, 1), d: `analytic ${cr(M.sum(B.map((r, i) => Math.min(r.pd * st.mult, 0.999) * exp[i])), 1)}` },
      { l: 'VaR 99%', v: cr(v99) },
      { l: 'VaR 99.9%', v: cr(v999), tone: 'acc' },
      { l: 'ES 99.9%', v: cr(es), tone: 'neg', d: 'average of the worst 0.1%' },
      { l: 'Unexpected loss', v: cr(v999 - el), d: 'VaR 99.9% − EL' },
      { l: 'IRB capital', v: cr(irb), d: 'Basel formula, LGD 45%' },
    ]);
    const hst = M.histogram(Array.from(L), 80, 0, Math.max(q(0.9999), 1));
    draw(c1, [{ type: 'bar', x: hst.x, y: hst.y.map((v) => v || null), width: hst.w * 0.9, marker: { color: hst.x.map((x) => (x > v999 ? withAlpha(C.neg, 0.85) : x > v99 ? withAlpha(C.c[3], 0.85) : withAlpha(C.c[0], 0.8))) }, hovertemplate: 'loss ≈ Rs %{x:,.0f} cr<br>%{y} years<extra></extra>' }],
      { yaxis: { type: 'log', title: { text: 'simulated years' } }, xaxis: { title: { text: 'one-year loss, Rs crore' } }, bargap: 0, showlegend: false,
        shapes: [vline(el, C.text2, 'dot', 'EL'), vline(v99, C.c[3], 'dash', '99%'), vline(v999, C.neg, 'dash', '99.9%')] });
    cmp.innerHTML = '';
    cmp.append(h('div', { class: 'kv' },
      h('div', {}, 'Project EL'), h('div', {}, cr(ps.expected_loss[0], 1)),
      h('div', {}, 'Project VaR 99.9%'), h('div', {}, cr(ps.mc_var_999[0])),
      h('div', {}, 'Project ES 99.9%'), h('div', {}, cr(ps.mc_es_999[0])),
      h('div', {}, 'Project VaR 99%'), h('div', {}, cr(ps.mc_var_99[0])),
      h('div', {}, 'ASRF VaR 99.9%, this setting'), h('div', {}, cr(asrf)),
      h('div', {}, 'Top-10 share of EAD'), h('div', {}, pct(ps.top10_share_of_ead[0], 1)),
      h('div', {}, 'Effective number of loans'), h('div', {}, fmt(ps.effective_number_of_loans[0], 1))),
    h('hr', { class: 'sep' }),
    h('p', { class: 'desc' }, 'With the default correlations the browser simulation lands close to the project\'s Rs 2,050 crore. The ASRF (Basel) formula assumes an infinitely fine-grained book: the gap to the simulation is the cost of concentration in a few large loans.'),
    h('p', { class: 'desc' }, 'Theory: Vasicek (2002), Gordy (2003), Basel II IRB (2006). Implementation: Sumukha K Nayak.'));
    const top = B.map((r, i) => ({ n: r.name, v: tailContrib[i] })).sort((a, b) => b.v - a.v).slice(0, 15).reverse();
    const tot = M.sum(Array.from(tailContrib));
    draw(c3, [{ type: 'bar', orientation: 'h', y: top.map((t) => t.n), x: top.map((t) => t.v / tot), marker: { color: withAlpha(C.c[0], 0.85) }, hovertemplate: '%{y}<br>%{x:.1%} of stressed loss<extra></extra>' }],
      { margin: { l: 220 }, xaxis: { tickformat: '.0%', title: { text: 'share of expected loss in a 1-in-1000 year' } }, showlegend: false });
  }, 200);
  run();
}

// ------------------------------------------------------------------ 6. Stress test
async function stress(root) {
  const { B, T, par } = await getBook();
  const C = colors();
  const SS = rows(T.stress_summary);
  const allSecs = [...new Set(B.map((r) => r.sector))].sort();
  const st = { scen: 'march', eq: -0.25, hitShock: -0.45, vol: 1.25, debt: 1.02, lgdAdd: 0.10, hit: new Set(['Metals & Mining', 'Construction', 'Power', 'Realty', 'Capital Goods']) };
  const k = kpis([]);
  const custom = h('div', { class: 'controls row' });
  const sE = slider({ label: 'Equity shock, all firms', min: -0.7, max: 0.2, step: 0.01, value: st.eq, fmt: (v) => pct(v, 0), onInput: (v) => { st.eq = v; toCustom(); } });
  const sH = slider({ label: 'Equity shock, hit sectors', min: -0.8, max: 0, step: 0.01, value: st.hitShock, fmt: (v) => pct(v, 0), onInput: (v) => { st.hitShock = v; toCustom(); } });
  const sV = slider({ label: 'Asset volatility multiplier', min: 1, max: 2.5, step: 0.01, value: st.vol, fmt: (v) => v.toFixed(2) + 'x', onInput: (v) => { st.vol = v; toCustom(); } });
  const sD = slider({ label: 'Default point multiplier', min: 0.9, max: 1.5, step: 0.01, value: st.debt, fmt: (v) => v.toFixed(2) + 'x', onInput: (v) => { st.debt = v; toCustom(); } });
  const sL = slider({ label: 'Downturn LGD add-on', min: 0, max: 0.25, step: 0.01, value: st.lgdAdd, fmt: (v) => '+' + pct(v, 0), onInput: (v) => { st.lgdAdd = v; toCustom(); } });
  const secBox = h('div', { class: 'row-flex', style: { gap: '6px 14px' } }, ...allSecs.map((s) => check({ label: s, value: st.hit.has(s), onChange: (on) => { on ? st.hit.add(s) : st.hit.delete(s); toCustom(); } })));
  custom.append(sE, sH, sV, sD, sL);
  const scSeg = seg({ label: 'Scenario', options: [['base', 'Baseline'], ['march', 'March 2020 replay'], ['rate', 'Rate rise + sector shock'], ['custom', 'Custom']], value: st.scen, onChange: (v) => { st.scen = v; upd(); } });
  function toCustom() { if (st.scen !== 'custom') { st.scen = 'custom'; } upd(); }
  const p0 = panel({ title: 'Scenario stress test of the loan book', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'A stress shocks each firm\'s equity, raises asset volatility and moves the default point. The asset value consistent with the shocked equity is solved again, giving a new distance to default and PD for every loan. <b>March 2020 replay</b> uses each company\'s own fall from 19 February to 23 March 2020 and the median rise in asset volatility (1.34x). The presets reproduce the project\'s results exactly.' }),
    scSeg, h('div', { style: { height: '10px' } }), custom, h('div', { class: 'ctl-l', style: { margin: '10px 0 4px' } }, h('span', {}, 'Sectors hit harder (custom scenario)')), secBox);
  const p1 = panel({ title: 'Grade migration', sub: 'number of loans, today → stressed', badge: 'live', span: 6 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Expected loss by sector', badge: 'live', span: 6 });
  const c2 = chartBox('tall'); p2.body.append(c2);
  const p3 = panel({ title: 'Loans that move most', badge: 'live', span: 12 });
  const tb = h('div'); p3.body.append(tb);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  function shocks() {
    if (st.scen === 'base') return { eq: B.map(() => 0), vm: 1, dm: 1, lgd: K.LGD_IBBI };
    if (st.scen === 'march') return { eq: B.map((r) => r.equity_shock_march_2020_replay), vm: 1.3441006627258512, dm: 1, lgd: K.LGD_IBBI + K.LGD_DOWNTURN };
    if (st.scen === 'rate') return { eq: B.map((r) => r.equity_shock_rate_rise_with_sector_shock), vm: 1.25, dm: 1.02, lgd: K.LGD_IBBI + K.LGD_DOWNTURN };
    return { eq: B.map((r) => (st.hit.has(r.sector) ? st.hitShock : st.eq)), vm: st.vol, dm: st.debt, lgd: K.LGD_IBBI + st.lgdAdd };
  }
  function upd() {
    const s = shocks();
    const res = B.map((r, i) => {
      const dd = K.shockedDD(r.V, r.sigma_a, r.D, K.RISK_FREE, s.eq[i], s.vm, s.dm);
      const p = K.pdFromDD(dd, par);
      return { ...r, sdd: dd, spd: p, sgrade: K.toGrade(p), sel: p * s.lgd * r.ead, scap: K.baselK(p, K.LGD_REG) * r.ead, shock: s.eq[i] };
    });
    const el = M.sum(res.map((r) => r.sel)), cap = M.sum(res.map((r) => r.scap));
    const ead = M.sum(B.map((r) => r.ead));
    const sub = res.filter((r) => ['BB', 'B', 'C'].includes(r.sgrade));
    const ref = { base: SS[0], march: SS[1], rate: SS[2] }[st.scen];
    k.update([
      { l: 'Expected loss', v: cr(el, 1), tone: 'neg', d: ref ? `project: ${cr(ref.expected_loss, 2)}` : `baseline ${cr(SS[0].expected_loss, 1)}` },
      { l: 'EL multiple of baseline', v: fmt(el / SS[0].expected_loss, 1) + 'x' },
      { l: 'IRB capital (LGD 45%)', v: cr(cap), d: ref ? `project: ${cr(ref.irb_capital_lgd_45)}` : '' },
      { l: 'EAD-weighted PD', v: pdFmt(M.sum(res.map((r) => r.spd * r.ead)) / ead) },
      { l: 'Loans below investment grade', v: String(sub.length), d: cr(M.sum(sub.map((r) => r.ead))) + ' of EAD' },
      { l: 'LGD used', v: pct(s.lgd, 1) },
    ]);
    const z = K.GRADES.map((g1) => K.GRADES.map((g2) => res.filter((r) => r.grade === g1 && r.sgrade === g2).length));
    draw(c1, [{ type: 'heatmap', x: K.GRADES, y: K.GRADES, z, colorscale: [[0, C.panel2], [0.02, '#16324f'], [0.4, '#1b64be'], [1, '#ffa028']], showscale: false,
      text: z.map((r) => r.map((v) => (v ? String(v) : ''))), texttemplate: '%{text}', textfont: { color: C.text, size: 12 }, hovertemplate: '%{y} → %{x}: %{z} loans<extra></extra>' }],
    { xaxis: { title: { text: 'stressed grade' }, side: 'bottom' }, yaxis: { title: { text: 'grade today' }, autorange: 'reversed' }, margin: { l: 100 } });
    const secs = [...new Set(res.map((r) => r.sector))];
    const agg = secs.map((sc) => ({ sc, base: M.sum(res.filter((r) => r.sector === sc).map((r) => r.el_lgd_ibbi)), str: M.sum(res.filter((r) => r.sector === sc).map((r) => r.sel)) })).sort((a, b) => a.str - b.str);
    draw(c2, [
      { type: 'bar', orientation: 'h', y: agg.map((a) => a.sc), x: agg.map((a) => a.base), name: 'Baseline', marker: { color: withAlpha(C.c[0], 0.6) } },
      { type: 'bar', orientation: 'h', y: agg.map((a) => a.sc), x: agg.map((a) => a.str), name: 'Stressed', marker: { color: C.c[1] } },
    ], { barmode: 'group', margin: { l: 170 }, xaxis: { title: { text: 'expected loss, Rs crore' } } });
    tb.innerHTML = '';
    tb.append(table({
      columns: [
        { key: 'name', label: 'Company' }, { key: 'sector', label: 'Sector' },
        { key: 'shock', label: 'Equity shock', num: true, fmt: (v) => pct(v, 0) },
        { key: 'dd', label: 'DD today', num: true, fmt: (v) => fmt(v, 2) }, { key: 'sdd', label: 'DD stressed', num: true, fmt: (v) => fmt(v, 2) },
        { key: 'pd', label: 'PD today', num: true, fmt: pdFmt }, { key: 'spd', label: 'PD stressed', num: true, fmt: pdFmt },
        { key: 'sgrade', label: 'Grade stressed' },
        { key: 'sel', label: 'Stressed EL (cr)', num: true, fmt: (v) => fmt(v, 2) },
      ], rows: res, initialSort: ['sel', -1], maxHeight: 380,
    }));
  }
  upd();
}

// ------------------------------------------------------------------ 7. ECL and staging
async function ecl(root) {
  const { B, T } = await getBook();
  const C = colors();
  const E = rows(T.ecl_current), TR = rows(T.ecl_trigger);
  const byS = new Map(B.map((r) => [r.symbol, r]));
  const st = { mult: 2.5, level: 0.01, high: 0.05, wGood: 1 / 6, wBad: 1 / 6, lgd: K.ECL.LGD, phi: PHI };
  const k = kpis([]);
  const p0 = panel({ title: 'RBI expected credit loss rules (from 1 April 2027)', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'Stage 1 loans carry 12 months of expected loss. Stage 2 loans, whose credit risk has risen a lot since they were made, carry lifetime loss. Each loan\'s PD path moves back towards 1% a year (persistence φ = 0.85 on the log-odds), losses are weighted over good, normal and bad economies, and discounted at the 10% loan rate. RBI\'s minimum (0.40% Stage 1, 5% Stage 2) applies to the total of each stage. Each loan is assumed 24 months old, so "PD at origination" is its PD two years ago. Change the Stage 2 rule and see the provision move.' }),
    h('div', { class: 'controls row' },
      slider({ label: 'Stage 2 if PD up by at least', min: 1.2, max: 6, step: 0.1, value: st.mult, fmt: (v) => v.toFixed(1) + 'x', onInput: (v) => { st.mult = v; upd(); } }),
      slider({ label: '… and PD above', min: 0.002, max: 0.05, step: 0.001, value: st.level, fmt: (v) => pct(v, 1), onInput: (v) => { st.level = v; upd(); } }),
      slider({ label: 'Or PD above (any loan)', min: 0.02, max: 0.2, step: 0.005, value: st.high, fmt: (v) => pct(v, 1), onInput: (v) => { st.high = v; upd(); } }),
      slider({ label: 'Weight on bad economy', min: 0, max: 0.5, step: 0.01, value: st.wBad, fmt: (v) => pct(v, 0), onInput: (v) => { st.wBad = v; upd(); } }),
      slider({ label: 'LGD', min: 0.3, max: 0.9, step: 0.01, value: st.lgd, fmt: (v) => pct(v, 0), onInput: (v) => { st.lgd = v; upd(); } }),
      slider({ label: 'Persistence φ', min: 0.5, max: 0.99, step: 0.01, value: st.phi, fmt: (v) => v.toFixed(2), onInput: (v) => { st.phi = v; upd(); } })));
  const p1 = panel({ title: 'Provision under each basis', badge: 'live', span: 6 });
  const c1 = chartBox(); p1.body.append(c1);
  const p2 = panel({ title: 'Which Stage 2 rule catches defaults early?', sub: '12 defaulters, 2016–2025', badge: 'real', span: 6 });
  const c2 = chartBox(); p2.body.append(c2);
  const p3 = panel({ title: 'Loans in Stage 2 under your rule', badge: 'live', span: 12 });
  const tb = h('div'); p3.body.append(tb);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));
  function upd() {
    const sc = K.defaultScenarios(1 / 6, st.wBad, st.lgd, st.lgd + 0.10);
    const res = E.map((r) => {
      const stage = K.stageOf(r.pd, r.start, st.mult, st.level, st.high);
      const model = K.eclLoan(r.pd, stage, st.phi, sc) * r.ead;
      const floor = K.ECL.FLOOR[stage] * r.ead;
      return { ...r, name: byS.get(r.symbol)?.name || r.symbol, sector: byS.get(r.symbol)?.sector, stage2: stage, model2: model, floor2: floor, prov: Math.max(model, floor) };
    });
    const cat = [1, 2].map((s) => { const a = res.filter((r) => r.stage2 === s); return Math.max(M.sum(a.map((r) => r.model2)), M.sum(a.map((r) => r.floor2))); });
    const category = cat[0] + cat[1], loanBy = M.sum(res.map((r) => r.prov)), modelOnly = M.sum(res.map((r) => r.model2)), old = M.sum(res.map((r) => r.old));
    const n2 = res.filter((r) => r.stage2 === 2);
    k.update([
      { l: 'Old rule (0.40% of drawn)', v: cr(old, 1), d: 'project: Rs 79 cr' },
      { l: 'New rule, by stage total', v: cr(category, 1), tone: 'acc', d: `project: Rs 103 cr · ${fmt(category / old, 2)}x` },
      { l: 'New rule, loan by loan', v: cr(loanBy, 1), d: 'project: Rs 134 cr' },
      { l: 'Model ECL alone', v: cr(modelOnly, 1), d: 'before RBI minimums' },
      { l: 'Loans in Stage 2', v: String(n2.length), d: cr(M.sum(n2.map((r) => r.ead))) + ' EAD' },
    ]);
    draw(c1, [{ type: 'bar', x: ['Old rule', 'Model ECL', 'New: stage totals', 'New: loan by loan'], y: [old, modelOnly, category, loanBy], marker: { color: [withAlpha(C.c[3], 0.8), withAlpha(C.c[0], 0.5), C.c[0], withAlpha(C.c[1], 0.85)] }, text: [old, modelOnly, category, loanBy].map((v) => 'Rs ' + v.toFixed(1) + ' cr'), textposition: 'outside', cliponaxis: false, textfont: { color: C.text2, size: 11 }, hovertemplate: '%{x}: Rs %{y:.1f} cr<extra></extra>' }],
      { yaxis: { title: { text: 'Rs crore' } }, showlegend: false });
    tb.innerHTML = '';
    tb.append(table({
      columns: [
        { key: 'name', label: 'Company' }, { key: 'sector', label: 'Sector' },
        { key: 'start', label: 'PD at origination', num: true, fmt: pdFmt }, { key: 'pd', label: 'PD now', num: true, fmt: pdFmt },
        { key: 'pd', label: 'Change', num: true, fmt: (v, r) => fmt(v / r.start, 1) + 'x', sort: (r) => r.pd / r.start, nosort: false },
        { key: 'ead', label: 'EAD (cr)', num: true, fmt: (v) => int(v) },
        { key: 'model2', label: 'Lifetime ECL (cr)', num: true, fmt: (v) => fmt(v, 2) },
        { key: 'floor2', label: 'RBI minimum (cr)', num: true, fmt: (v) => fmt(v, 2) },
      ], rows: n2, initialSort: ['model2', -1], maxHeight: 360,
    }));
  }
  const rules = TR;
  draw(c2, [{
    type: 'scatter', mode: 'markers+text', x: rules.map((r) => r.healthy_in_stage2), y: rules.map((r) => r.caught_six_months),
    text: rules.map((r) => r.rule), textposition: rules.map((_, i) => (i % 2 ? 'bottom center' : 'top center')), textfont: { size: 10, color: C.text2 },
    marker: { size: 10, color: rules.map((r) => (r.rule.includes('or') ? C.accent : C.c[0])), line: { width: 1.5, color: C.panel } },
    hovertemplate: '%{text}<br>caught %{y} of 12 six months early<br>%{x:.1%} of healthy loans in Stage 2<extra></extra>',
  }], { xaxis: { title: { text: 'false alarms: healthy loans put in Stage 2' }, tickformat: '.0%' }, yaxis: { title: { text: 'defaulters caught 6 months early (of 12)' }, range: [3, 11.5] }, showlegend: false });
  upd();
}

// ------------------------------------------------------------------ 8. Counterparty and wrong-way risk
async function cp(root) {
  const { T } = await getBook();
  const C = colors();
  const LK = rows(T.cp_link);
  const st = { vol: 0.055, corr: -0.12, pd: 0.01, margin: false, thr: 0, n: 4000 };
  const k = kpis([]);
  const p0 = panel({ title: '3-year USD/INR forward with an Indian company', badge: 'live', span: 12 });
  p0.body.append(h('p', { class: 'desc', html: 'The bank will receive $100 million from the client in three years and pay rupees fixed today at the forward rate. If the rupee weakens, the client owes the bank more. <b>Wrong-way risk</b> is when the same move also makes the client weaker. The client\'s health is a second random walk correlated with USD/INR; it defaults when its health is among the weakest, so that the yearly default rate equals the PD. CVA = LGD × average discounted exposure at default. Spot 92.30, rupee rate 6.5%, dollar rate 4.2%, LGD 67.24%.' }),
    h('div', { class: 'controls row' },
      slider({ label: 'USD/INR volatility', min: 0.02, max: 0.15, step: 0.0025, value: st.vol, fmt: (v) => pct(v, 1), onInput: (v) => { st.vol = v; run(); } }),
      slider({ label: 'Link: client health vs USD/INR', min: -0.6, max: 0.6, step: 0.01, value: st.corr, fmt: (v) => v.toFixed(2), onInput: (v) => { st.corr = v; run(); }, tip: 'Negative = wrong way: a weaker rupee comes with a weaker client' }),
      slider({ label: 'Client PD a year', min: 0.002, max: 0.1, step: 0.001, value: st.pd, fmt: (v) => pct(v, 1), onInput: (v) => { st.pd = v; run(); } }),
      h('div', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Collateral')), check({ label: 'Weekly margin (2-week delay)', value: st.margin, onChange: (v) => { st.margin = v; run(); } })),
      seg({ label: 'Paths', options: [[2000, '2k'], [4000, '4k'], [10000, '10k']], value: st.n, onChange: (v) => { st.n = +v; run(); } })));
  const p1 = panel({ title: 'Exposure profile', sub: 'Rs crore', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'CVA as the link changes', badge: 'live', span: 5 });
  const c2 = chartBox('tall'); const c2note = h('p', { class: 'faint small' }, 'Working out the CVA at five link values, a few seconds…'); p2.body.append(c2note, c2);
  const p3 = panel({ title: 'Measured link for 115 Indian companies', sub: 'weekly share returns vs USD/INR', badge: 'real', span: 12 });
  const c3 = chartBox(); p3.body.append(c3, h('p', { class: 'desc' }, 'Average link −0.12: most Indian companies do worse when the rupee weakens, so wrong-way risk is the normal case. The project\'s CVA multiple over the textbook (no-link) CVA averages 1.5x. Healthcare 1.12x, oil and gas 1.74x, Reliance 2.1x. Theory: Gregory (2015), Hull and White (2012). Implementation: Sumukha K Nayak.'));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p0.el, p1.el, p2.el, p3.el)));

  const S0 = 92.3, USD = 10, RI = 0.065, RU = 0.042, Y = 3, W = 52 * Y, LGD = 0.6724;
  const Kf = S0 * Math.exp((RI - RU) * Y);
  function simulate(corr, seed = 7, nPaths = st.n) {
    const n = nPaths, R = M.rng(seed);
    const V = Array.from({ length: n }, () => new Float32Array(W));
    const Hh = Array.from({ length: n }, () => new Float32Array(W));
    const half = n / 2;
    for (let p = 0; p < half; p++) {
      let lx = Math.log(S0), hh = 0, lx2 = Math.log(S0), hh2 = 0;
      for (let w = 0; w < W; w++) {
        const a = R.n(), b = R.n();
        const drift = (RI - RU - st.vol * st.vol / 2) / 52, sd = st.vol / Math.sqrt(52);
        lx += drift + sd * a; lx2 += drift - sd * a;
        hh += (corr * a + Math.sqrt(1 - corr * corr) * b) / Math.sqrt(52);
        hh2 += (-corr * a - Math.sqrt(1 - corr * corr) * b) / Math.sqrt(52);
        const t = (w + 1) / 52, left = Y - t;
        V[p][w] = USD * (Math.exp(lx) * Math.exp(-RU * left) - Kf * Math.exp(-RI * left));
        V[p + half][w] = USD * (Math.exp(lx2) * Math.exp(-RU * left) - Kf * Math.exp(-RI * left));
        Hh[p][w] = hh; Hh[p + half][w] = hh2;
      }
    }
    return { V, Hh };
  }
  function exposure(V) {
    if (!st.margin) return V.map((v) => v.map((x) => Math.max(x, 0)));
    return V.map((v) => v.map((x, w) => Math.max(v[Math.min(w + 2, W - 1)] - x, 0))); // collateral = value at the last good call (threshold 0)
  }
  function defaultWeeks(Hh, pd) {
    const n = Hh.length, out = new Int32Array(n).fill(-1), alive = new Uint8Array(n).fill(1);
    let dead = 0;
    for (let w = 0; w < W; w++) {
      const need = Math.round(n * (1 - (1 - pd) ** ((w + 1) / 52))) - dead;
      if (need > 0) {
        const idx = []; for (let i = 0; i < n; i++) if (alive[i]) idx.push(i);
        idx.sort((a, b) => Hh[a][w] - Hh[b][w]);
        for (let j = 0; j < need; j++) { out[idx[j]] = w; alive[idx[j]] = 0; }
        dead += need;
      }
    }
    return out;
  }
  function cva(E, dw) {
    let s = 0, c = 0;
    for (let i = 0; i < dw.length; i++) if (dw[i] >= 0) { s += E[i][dw[i]] * Math.exp(-RI * (dw[i] + 1) / 52); c++; }
    return LGD * s / dw.length;
  }
  let token = 0;
  const run = debounce(async () => {
    const my = ++token;
    await idle(() => 0);
    const { V, Hh } = simulate(st.corr);
    if (my !== token) return;
    const E = exposure(V);
    const ee = [], pfe = [], t = [];
    for (let w = 0; w < W; w++) {
      const col = Float64Array.from(E, (e) => e[w]).sort();
      ee.push(M.mean(col)); pfe.push(M.sortedQuantile(col, 0.975)); t.push((w + 1) / 52);
    }
    const dw = defaultWeeks(Hh, st.pd);
    const c = cva(E, dw);
    // textbook CVA: independent default, CVA = LGD * sum EE * dPD * discount
    let c0 = 0; for (let w = 0; w < W; w++) { const dp = (1 - st.pd) ** (w / 52) - (1 - st.pd) ** ((w + 1) / 52); c0 += ee[w] * dp * Math.exp(-RI * t[w]); } c0 *= LGD;
    const epe = M.mean(ee), peak = Math.max(...pfe);
    k.update([
      { l: 'EPE', v: cr(epe, 1), d: 'project: Rs 23 cr (no margin)' },
      { l: 'Peak PFE 97.5%', v: cr(peak, 0), d: 'project: up to Rs 198 cr' },
      { l: 'CVA with this link', v: cr(c, 2), tone: 'acc' },
      { l: 'Textbook CVA (no link)', v: cr(c0, 2) },
      { l: 'Wrong-way multiple', v: fmt(c / c0, 2) + 'x', tone: c / c0 > 1.05 ? 'neg' : 'pos' },
      { l: 'CVA running cost', v: fmt(c / (USD * S0) / 3 * 1e4, 1) + ' bp a year', d: 'of notional' },
    ]);
    draw(c1, [
      line(t, ee, 'Expected exposure (EE)', C.c[0], { fill: 'tozeroy', fillcolor: withAlpha(C.c[0], 0.12) }),
      line(t, pfe, 'PFE, 97.5%', C.c[1], { line: { color: C.c[1], width: 2, dash: 'dash' } }),
      ...(st.margin ? [] : T.cp_exposure.years ? [thin(T.cp_exposure.years, T.cp_exposure.EE, 'Project EE', withAlpha(C.text2, 0.6), { line: { dash: 'dot', width: 1.2, color: withAlpha(C.text2, 0.6) } })] : []),
    ], { xaxis: { title: { text: 'years' } }, yaxis: { title: { text: 'Rs crore' } }, hovermode: 'x unified' });
    // CVA vs link curve (cheaper: reuse exposure paths, vary only health correlation by re-simulating health)
    const links = [-0.5, -0.3, -0.12, 0, 0.3];
    const ys = [];
    c2note.textContent = 'Working out the CVA at five link values, a few seconds…';
    for (const lk of links) { const s2 = simulate(lk, 7, Math.min(st.n, 2000)); ys.push(cva(exposure(s2.V), defaultWeeks(s2.Hh, st.pd))); await idle(() => 0); if (my !== token) return; }
    draw(c2, [line(links, ys, 'CVA', C.c[0], { mode: 'lines+markers', marker: { size: 8 } }), dots([st.corr], [c], 'your setting', C.accent)],
      { xaxis: { title: { text: 'link (negative = wrong way)' } }, yaxis: { title: { text: 'CVA, Rs crore' } }, shapes: [vline(0, C.faint)] });
    c2note.textContent = 'The simulation run again at each link value with 2,000 paths. The orange dot is your setting with the paths you chose, so it can sit slightly off the line.';
  }, 250);
  const secs = [...new Set(LK.map((r) => r.sector))];
  const agg = secs.map((s) => { const a = LK.filter((r) => r.sector === s); return { s, link: M.mean(a.map((r) => r.link)), mult: M.mean(a.map((r) => r.cva_multiple)), n: a.length }; }).sort((a, b) => a.mult - b.mult);
  draw(c3, [{ type: 'bar', x: agg.map((a) => a.s), y: agg.map((a) => a.mult), marker: { color: agg.map((a) => (a.mult > 1 ? withAlpha(C.c[1], 0.85) : withAlpha(C.c[0], 0.85))) }, customdata: agg.map((a) => [a.link, a.n]), hovertemplate: '%{x}<br>CVA multiple %{y:.2f}x<br>average link %{customdata[0]:.2f} · %{customdata[1]} firms<extra></extra>' }],
    { margin: { b: 120 }, xaxis: { tickangle: -35 }, yaxis: { title: { text: 'CVA ÷ textbook CVA' } }, shapes: [hline(1, C.faint)], showlegend: false });
  run();
}
