// Calculators → Retirement and Withdrawal plan (SWP). Simulated market paths with the engine in lib/retire.js.
import { h, panel, kpis, table, read, chartBox, select, numInput, button, downloadCSV } from '../lib/ui.js';
import { draw, colors, line, bars, withAlpha } from '../lib/chart.js';
import { rs, pct } from '../lib/format.js';
import { retirePlan, retireExpected, solveFor, swpPlan, path, fdPath, safeW, monthly, goalRun, goalSipExpected, goalSip90 } from '../lib/retire.js';

export const meta = { title: 'Retirement and withdrawals' };
const KEY = 'finzoid-retire';
const getS = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const putS = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getS(), ...x })); } catch (e) { /* private mode */ } };
// Rs 1,23,45,678 → Rs 1.23 crore
export const big = (v) => (!Number.isFinite(v) ? '–' : Math.abs(v) >= 1e7 ? 'Rs ' + (v / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' crore' : Math.abs(v) >= 1e5 ? 'Rs ' + (v / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' lakh' : rs(v));
const RD = { age: 30, ra: 60, la: 90, exp: 50000, pen: 0, inf: 6, sav: 500000, sip: 25000, step: 5, eq1: 70, eq2: 40, re: 11, rd: 7, se: 16 };
const SD = { W0: 10000000, w: 50000, g: 5, yrs: 25, eq: 70, re: 11, rd: 7, se: 16, tax: 'equity', slab: 30, inf: 6 };

export async function render(root, tab) {
  if (tab === 'swp') return swp(root);
  if (tab === 'goals') return goals(root);
  return retire(root);
}

function group(title, ...els) { return h('div', {}, h('div', { class: 'faint sl-sub' }, title), h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))' } }, ...els)); }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fan = (c, xs, band, name) => [
  line(xs, band.map((b) => b[4]), '90th percentile', 'rgba(0,0,0,0)', { line: { width: 0 }, showlegend: false, hoverinfo: 'skip' }),
  line(xs, band.map((b) => b[0]), '10% to 90% of paths', withAlpha(c.accent, 0.5), { line: { width: 0 }, fill: 'tonexty', fillcolor: withAlpha(c.accent, 0.12) }),
  line(xs, band.map((b) => b[3]), '75th percentile', 'rgba(0,0,0,0)', { line: { width: 0 }, showlegend: false, hoverinfo: 'skip' }),
  line(xs, band.map((b) => b[1]), '25% to 75% of paths', withAlpha(c.accent, 0.5), { line: { width: 0 }, fill: 'tonexty', fillcolor: withAlpha(c.accent, 0.24) }),
  line(xs, band.map((b) => b[2]), name, c.accent),
];

// ---------------------------------------------------------------- retirement
function retire(root) {
  const c = colors();
  const I = { ...RD, ...(getS().r || {}) };
  const out = h('div', { class: 'grid' });
  const set = (k, v) => { I[k] = v; putS({ r: I }); paint(); };
  const n = (k, label, suffix, lo, hi, step) => numInput({ label, value: I[k], suffix, step: step || 'any', onChange: (v) => set(k, clamp(Number.isFinite(v) ? v : RD[k], lo, hi)) });
  const form = panel({ title: 'Your plan', sub: 'Amounts in today\'s rupees; spending grows with inflation', span: 12 });
  form.body.append(
    group('About you', n('age', 'Age now', 'years', 18, 80, 1), n('ra', 'Retire at', 'age', 30, 85, 1), n('la', 'Plan until', 'age', 60, 105, 1)),
    group('Spending', n('exp', 'Monthly spending today', 'Rs', 0, 1e8), n('pen', 'Pension or rent in retirement', 'Rs a month, today', 0, 1e8), n('inf', 'Inflation', '% a year', 0, 15, 0.5)),
    group('Saving', n('sav', 'Savings and investments today', 'Rs', 0, 1e11), n('sip', 'Monthly investment (SIP)', 'Rs', 0, 1e8), n('step', 'SIP increase each year', '%', 0, 30, 1)),
    group('Investments', n('eq1', 'In equity before retiring', '%', 0, 100, 5), n('eq2', 'In equity after retiring', '%', 0, 100, 5), n('re', 'Equity return', '% a year', 0, 25, 0.5), n('se', 'Equity volatility', '% a year', 0, 40, 1), n('rd', 'Debt return', '% a year', 0, 15, 0.5)),
    h('div', { class: 'q-row' }, button('Reset to the examples', () => { putS({ r: {} }); Object.assign(I, RD); root.innerHTML = ''; retire(root); }, 'sm')));
  root.append(h('div', { class: 'grid' }, form.el), out);
  let timer = null;
  function paint() {
    out.innerHTML = '';
    if (I.ra <= I.age || I.la <= I.ra) { out.append(h('div', { class: 's12' }, read('The retirement age must be above your age, and the planning age above the retirement age.'))); return; }
    const Q = { ...I, inf: I.inf / 100, step: I.step / 100, eq1: I.eq1 / 100, eq2: I.eq2 / 100, re: I.re / 100, rd: I.rd / 100, se: I.se / 100 };
    const E = retireExpected(Q), P = retirePlan(Q);
    const yrsTo = I.ra - I.age, yrsIn = I.la - I.ra;
    const k = kpis([
      { l: 'Spending in your first month of retirement', v: rs(E.spendAtRet), d: `${rs(Math.max(0, I.exp - I.pen))} today, after ${yrsTo} years of ${I.inf}% inflation` },
      { l: 'Corpus needed at retirement', v: big(E.need0), d: `pays that spending, rising with inflation, until ${I.la}, if returns are exactly as expected`, tip: 'The present value, at retirement, of every month of spending from retirement to the planning age, discounted at the expected return after retirement.' },
      { l: 'Corpus you are on course for', v: big(P.atRet.p50), d: `half of the simulated paths end above this; 1 in 10 below ${big(P.atRet.p10)}` },
      { l: `Chance the money lasts until ${I.la}`, v: pct(P.ok, 0), d: 'out of 2,000 simulated market paths', tone: P.ok >= 0.9 ? 'pos' : P.ok < 0.6 ? 'neg' : '' },
      { l: 'Monthly SIP for a 90% chance', v: '…', d: 'working it out' },
      { l: 'Spending rule of thumb (25 times a year)', v: big(E.spendAtRet * 12 * 25), d: 'the 4% rule from US data, for comparison' },
    ]);
    const p1 = panel({ title: 'Your money by age', sub: 'Median and the spread of 2,000 simulated paths, in rupees of each year (not adjusted for inflation)', span: 8 }), c1 = chartBox('tall'); p1.body.append(c1);
    const p2 = panel({ title: 'Chance of still having money', sub: 'Share of paths not yet empty at each age', span: 4 }), c2 = chartBox('tall'); p2.body.append(c2);
    out.append(h('div', { class: 's12' }, k), p1.el, p2.el, h('div', { class: 's12' }, read(
      '<b>How this is worked out.</b> Each path is built month by month. Before retiring, your savings grow and the SIP is added, rising each April by the step you chose. After retiring, the month\'s spending (after pension or rent) is taken out, rising with inflation. Returns are drawn at random for a portfolio with your equity share: its yearly return has an average of the equity share times the equity return plus the rest times the debt return, and a spread of the equity share times the equity volatility. Debt is treated as steady. The same inputs always give the same paths.',
      `<b>Where the examples come from.</b> The NIFTY 50 price index returned 9.9% a year from January 2015 to December 2026 with a volatility of 16.1%, and dividends added roughly 1 to 1.5% a year, so 11% and 16% are used for equity. 7% is close to recent bank fixed deposit and high-grade bond yields, and 6% close to India's average consumer inflation over the past decade. Change them to your own views. The 4% rule came from US stocks and bonds with lower inflation than India's; with 6% inflation the simulation usually needs more than 25 times a year's spending.`,
      '<b>Limits.</b> Taxes, fees and one-off costs such as health care or a child\'s education are not included. Real returns come in runs of good and bad years, which a random draw each month understates, so treat the chance as a rough guide. The Withdrawal plan tab works out the tax on monthly withdrawals. This is a planning aid, not advice.')));
    const ages = Array.from({ length: P.years + 1 }, (_, y) => I.age + y);
    draw(c1, [...fan(c, ages, P.band, 'Median path'), { type: 'scatter', mode: 'lines', x: [I.ra, I.ra], y: [0, Math.max(...P.band.map((b) => b[3]))], line: { color: c.muted, dash: 'dot', width: 1 }, name: 'Retirement', hoverinfo: 'skip' }],
      { xaxis: { title: { text: 'Age' } }, yaxis: { title: { text: 'Rs' }, rangemode: 'tozero' }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
    const ia = ages.map((a, i) => [a, P.alive[i]]).filter(([a]) => a >= I.ra);
    draw(c2, [bars(ia.map((x) => x[0]), ia.map((x) => x[1] * 100), 'Paths with money left', c.pos)], { xaxis: { title: { text: 'Age' } }, yaxis: { title: { text: '%' }, range: [0, 100] }, showlegend: false, bargap: 0.15 });
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s90 = solveFor(Q, 'sip', 0.9), c90 = solveFor(Q, 'start', 0.9);
      const cell = k.querySelectorAll('.kpi')[4]; if (!cell) return;
      const v = cell.querySelector('.v'), d = cell.querySelector('.d');
      if (v) v.textContent = s90 == null ? 'Not reachable' : rs(Math.ceil(s90 / 100) * 100);
      if (d) d.textContent = s90 == null ? 'even a very large SIP does not reach 90% with these returns' : `now ${rs(I.sip)}; a corpus of ${big(c90)} at retirement gives a 90% chance`;
    }, 50);
  }
  paint();
}

// ---------------------------------------------------------------- withdrawal plan
function swp(root) {
  const c = colors();
  const I = { ...SD, ...(getS().s || {}) };
  const out = h('div', { class: 'grid' });
  const set = (k, v) => { I[k] = v; putS({ s: I }); paint(); };
  const n = (k, label, suffix, lo, hi, step) => numInput({ label, value: I[k], suffix, step: step || 'any', onChange: (v) => set(k, clamp(Number.isFinite(v) ? v : SD[k], lo, hi)) });
  const form = panel({ title: 'Your withdrawal plan', sub: 'Money put into one growth fund today and withdrawn every month', span: 12 });
  form.body.append(
    group('Money and withdrawals', n('W0', 'Amount invested', 'Rs', 10000, 1e11), n('w', 'Monthly withdrawal', 'Rs', 0, 1e9), n('g', 'Increase each year', '%', 0, 20, 1), n('yrs', 'For how long', 'years', 1, 50, 1)),
    group('The fund', n('eq', 'In equity', '%', 0, 100, 5), n('re', 'Equity return', '% a year', 0, 25, 0.5), n('se', 'Equity volatility', '% a year', 0, 40, 1), n('rd', 'Debt return', '% a year', 0, 15, 0.5), n('inf', 'Inflation', '% a year', 0, 15, 0.5)),
    group('Tax', select({ label: 'How the fund is taxed', options: [['equity', 'Equity fund'], ['debt', 'Debt or hybrid fund'], ['none', 'Leave tax out']], value: I.tax, onChange: (v) => set('tax', v) }),
      select({ label: 'Your income tax slab', options: [0, 5, 10, 15, 20, 30].map((x) => [x, x + '%']), value: I.slab, onChange: (v) => set('slab', +v) })),
    h('div', { class: 'q-row' }, button('Reset to the examples', () => { putS({ s: {} }); Object.assign(I, SD); root.innerHTML = ''; swp(root); }, 'sm')));
  root.append(h('div', { class: 'grid' }, form.el), out);
  let timer = null;
  function paint() {
    out.innerHTML = '';
    const Q = { ...I, g: I.g / 100, eq: I.eq / 100, re: I.re / 100, rd: I.rd / 100, se: I.se / 100, slab: I.slab / 100, inf: I.inf / 100 };
    const W = swpPlan(Q);
    const m = monthly(Q.eq, Q.re, Q.rd, Q.se), E = path(Q, Q.yrs * 12, () => Math.log(1 + m.g)), F = fdPath(Q);
    const real = (v, y) => v / Math.pow(1 + Q.inf, y);
    const lastsE = E.out === Infinity ? `more than ${I.yrs} years` : `${Math.floor(E.out / 12)} years ${E.out % 12} months`;
    const t10 = (a) => a.slice(0, 10).reduce((s, x) => s + (x || 0), 0);
    const k = kpis([
      { l: `Chance the money lasts ${I.yrs} years`, v: pct(W.ok, 0), d: 'out of 2,000 simulated market paths', tone: W.ok >= 0.9 ? 'pos' : W.ok < 0.6 ? 'neg' : '' },
      { l: 'First-year withdrawal rate', v: pct(12 * Q.w / Q.W0, 1), d: `${rs(12 * Q.w)} in the first year from ${big(Q.W0)}` },
      { l: 'At the expected return, the money lasts', v: lastsE, d: `fund return ${pct(m.m, 1)} a year` },
      { l: `Left after ${I.yrs} years (median)`, v: big(W.band[I.yrs][2]), d: `${big(real(W.band[I.yrs][2], I.yrs))} in today's rupees` },
      { l: 'Tax over the whole plan (median)', v: big(W.taxTot), d: W.wdTot ? `${pct(W.taxTot / W.wdTot, 1)} of what you withdraw` : '' },
      { l: 'Monthly withdrawal with a 90% chance', v: '…', d: 'working it out' },
    ]);
    const p1 = panel({ title: 'What is left in the fund', sub: 'Median and spread of 2,000 simulated paths, at the end of each year', span: 8 }), c1 = chartBox('tall'); p1.body.append(c1);
    const p2 = panel({ title: 'Tax each year', sub: 'Median path; paid on 31 March by selling more units', span: 4 }), c2 = chartBox('tall'); p2.body.append(c2);
    const p3 = panel({ title: 'The same withdrawals from a fixed deposit', sub: `FD at ${I.rd}% a year, all interest taxed at your ${I.slab}% slab, compared with the fund at its expected return`, span: 12, flush: true });
    const yrsRows = Array.from({ length: I.yrs }, (_, y) => ({ y: y + 1, w: 12 * Q.w * Math.pow(1 + Q.g, y), tax: W.tax[y], p50: W.band[y + 1][2], p10: W.band[y + 1][0], fd: F.bal[y + 1], fdtax: F.tax[y], swptax: E.tax[y] }));
    p3.body.append(kpis([
      { l: 'Tax in the first 10 years, fund', v: big(t10(E.tax)), d: 'only the gain in each withdrawal is taxed' },
      { l: 'Tax in the first 10 years, fixed deposit', v: big(t10(F.tax)), d: 'every rupee of interest is taxed each year' },
      { l: 'Fixed deposit lasts', v: F.out === Infinity ? `more than ${I.yrs} years` : `${Math.floor(F.out / 12)} years ${F.out % 12} months`, d: `balance after ${I.yrs} years ${big(F.bal[I.yrs])}` },
    ]), table({ columns: [{ key: 'y', label: 'Year', num: true }, { key: 'w', label: 'Withdrawn', num: true, fmt: (v) => rs(v) }, { key: 'swptax', label: 'Tax, fund at expected return', num: true, fmt: (v) => rs(v) }, { key: 'tax', label: 'Tax, fund median path', num: true, fmt: (v) => rs(v) },
      { key: 'p50', label: 'Fund left, median', num: true, fmt: (v) => big(v) }, { key: 'p10', label: 'Fund left, 1 in 10 worse', num: true, fmt: (v) => big(v) }, { key: 'fdtax', label: 'Tax, fixed deposit', num: true, fmt: (v) => rs(v) }, { key: 'fd', label: 'FD left', num: true, fmt: (v) => big(v) }], rows: yrsRows, maxHeight: 420 }));
    const dl = button('Year by year (CSV)', () => downloadCSV('finzoid-swp.csv', yrsRows), 'sm');
    const warn = I.tax === 'equity' && I.eq < 65 ? h('div', { class: 's12' }, h('div', { class: 'q-err' }, h('b', {}, 'Check the fund type. '), `A fund with ${I.eq}% in equity is taxed as an equity fund only if at least 65% of it is in Indian shares. With less, choose "Debt or hybrid fund", whose gains are taxed at your slab rate if bought after 31 March 2023.`))
      : I.tax === 'debt' && I.eq >= 65 ? h('div', { class: 's12' }, h('div', { class: 'q-err' }, h('b', {}, 'Check the fund type. '), `A fund with ${I.eq}% in Indian shares is usually taxed as an equity fund.`)) : '';
    out.append(warn, h('div', { class: 's12' }, k), p1.el, p2.el, p3.el, h('div', { class: 's12' }, h('div', { class: 'q-row' }, dl), read(
      '<b>How the tax is worked out.</b> A withdrawal sells units, and only the rise in their price is a gain; the rest is your own money coming back. The whole amount is put in on 1 April at one price, so every unit has the same cost and the first-in, first-out rule the law uses is exact. Units held up to 12 months give short-term gains, taxed at 20% for an equity fund; after that, long-term gains are taxed at 12.5% on the part above Rs 1.25 lakh each financial year. Gains of a debt fund, or of a hybrid fund with less than 65% in Indian shares, bought after 31 March 2023, are taxed at your slab rate however long they are held. Cess of 4% is added. Surcharge, the rebate for small incomes and losses from elsewhere are left out.',
      '<b>Why the fund pays less tax early on.</b> In the first years most of each withdrawal is your own money, so the gain is small, and the Rs 1.25 lakh yearly exemption covers much of it. Fixed deposit interest is taxed every year whether you spend it or not. Later in a long plan the fund\'s units carry larger gains, so its tax rises.',
      '<b>Limits.</b> The fund is one blended fund with a fixed equity share and no rebalancing, the debt part is treated as steady, and fees are in the returns you enter. The 31 March tax sale is not itself taxed here, which understates tax slightly. Returns are drawn at random each month, which understates long runs of bad years. This is a planning aid, not advice.')));
    const yrs = Array.from({ length: I.yrs + 1 }, (_, y) => y);
    draw(c1, [...fan(c, yrs, W.band, 'Median path'), line(yrs, F.bal, 'Fixed deposit', c.muted, { line: { dash: 'dot', width: 1.5, color: c.muted } })],
      { xaxis: { title: { text: 'Years from now' } }, yaxis: { title: { text: 'Rs' }, rangemode: 'tozero' }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
    draw(c2, [bars(yrs.slice(1), W.tax, 'Fund, median path', c.accent), line(yrs.slice(1), F.tax, 'Fixed deposit', c.muted, { mode: 'lines+markers' })],
      { xaxis: { title: { text: 'Year' } }, yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = safeW(Q, 0.9);
      const cell = k.querySelectorAll('.kpi')[5]; if (!cell) return;
      const v = cell.querySelector('.v'), d = cell.querySelector('.d');
      if (v) v.textContent = rs(Math.floor(s / 100) * 100);
      if (d) d.textContent = `rising ${I.g}% a year, for ${I.yrs} years; ${pct(12 * s / Q.W0, 1)} of the amount in the first year`;
    }, 50);
  }
  paint();
}

// ---------------------------------------------------------------- goals
const GD = [
  { n: 'Child\'s college', cost: 2000000, yrs: 15, inf: 8, have: 0 },
  { n: 'House down payment', cost: 2500000, yrs: 7, inf: 6, have: 300000 },
  { n: 'Car', cost: 800000, yrs: 4, inf: 5, have: 100000 },
];
const MD = { eq: 70, re: 11, rd: 7, se: 16, glide: true, step: 0 };
function goals(root) {
  const c = colors();
  const st = getS();
  const G = (st.g && st.g.length ? st.g : GD).map((x) => ({ ...x }));
  const MX = { ...MD, ...(st.gm || {}) };
  const out = h('div', { class: 'grid' });
  const save = () => { putS({ g: G, gm: MX }); paint(); };
  const list = h('div', { class: 'gl-list' });
  const paintList = () => {
    list.innerHTML = '';
    G.forEach((g, i) => {
      const f = (k, label, suffix, lo, hi, step) => numInput({ label, value: g[k], suffix, step: step || 'any', onChange: (v) => { g[k] = clamp(Number.isFinite(v) ? v : 0, lo, hi); save(); } });
      const name = h('input', { type: 'text', value: g.n, 'aria-label': 'Goal name', maxlength: 40 });
      name.addEventListener('change', () => { g.n = name.value.trim() || 'Goal ' + (i + 1); save(); });
      list.append(h('div', { class: 'gl-row' }, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Goal')), name),
        f('cost', 'Cost in today\'s rupees', 'Rs', 0, 1e11), f('yrs', 'Years away', 'years', 0.5, 50, 1), f('inf', 'Cost rises by', '% a year', 0, 20, 0.5), f('have', 'Already saved for it', 'Rs', 0, 1e11),
        h('button', { type: 'button', class: 'btn sm', 'aria-label': 'Remove ' + g.n, onclick: () => { G.splice(i, 1); paintList(); save(); } }, 'Remove')));
    });
  };
  paintList();
  const mix = (k, label, suffix, lo, hi, step) => numInput({ label, value: MX[k], suffix, step: step || 'any', onChange: (v) => { MX[k] = clamp(Number.isFinite(v) ? v : MD[k], lo, hi); save(); } });
  const glide = h('input', { type: 'checkbox', checked: MX.glide || null });
  glide.addEventListener('change', () => { MX.glide = glide.checked; save(); });
  const form = panel({ title: 'Your goals', sub: 'Each goal is planned on its own, with its own SIP', span: 12 });
  form.body.append(list,
    h('div', { class: 'q-row' }, button('Add a goal', () => { G.push({ n: 'Goal ' + (G.length + 1), cost: 500000, yrs: 5, inf: 6, have: 0 }); paintList(); save(); }, 'sm'),
      button('Reset to the examples', () => { putS({ g: [], gm: {} }); root.innerHTML = ''; goals(root); }, 'sm')),
    h('div', { class: 'faint sl-sub', style: { marginTop: '14px' } }, 'How the money is invested'),
    h('div', { class: 'controls row', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 260px))' } }, mix('eq', 'In equity', '%', 0, 100, 5), mix('re', 'Equity return', '% a year', 0, 25, 0.5), mix('se', 'Equity volatility', '% a year', 0, 40, 1), mix('rd', 'Debt return', '% a year', 0, 15, 0.5), mix('step', 'SIP increase each year', '%', 0, 30, 1),
      h('label', { class: 'ctl chk' }, glide, h('span', {}, 'Move out of equity over the last 3 years (to 20%)'))));
  root.append(h('div', { class: 'grid' }, form.el), out);
  let timer = null;
  function paint() {
    out.innerHTML = '';
    if (!G.length) { out.append(h('div', { class: 's12' }, read('Add a goal to plan it.'))); return; }
    const M = { eq: MX.eq / 100, re: MX.re / 100, rd: MX.rd / 100, se: MX.se / 100, glide: !!MX.glide };
    const rows = G.map((g) => { const Gq = { cost: g.cost, yrs: g.yrs, inf: g.inf / 100, have: g.have, step: MX.step / 100 }; return { g, Gq, fut: g.cost * Math.pow(1 + g.inf / 100, g.yrs), sipE: goalSipExpected(Gq, M), sip90: null }; });
    const totE = rows.reduce((a, r) => a + r.sipE, 0);
    const k = kpis([
      { l: 'Monthly SIP for all goals, at the expected return', v: rs(Math.ceil(totE / 100) * 100), d: `${rows.length} goals` },
      { l: 'Monthly SIP for all goals, for a 90% chance each', v: '…', d: 'working it out' },
      { l: 'Total cost when each goal comes due', v: big(rows.reduce((a, r) => a + r.fut, 0)), d: `${big(rows.reduce((a, r) => a + r.g.cost, 0))} in today's rupees` },
    ]);
    const tbl = h('div', {});
    const p1 = panel({ title: 'Each goal', sub: 'The 90% figure is the SIP that reached the goal in 9 of 10 simulated market paths', span: 12, flush: true }); p1.body.append(tbl);
    const p2 = panel({ title: 'Path to the nearest goal', span: 12 }), c2 = chartBox(); p2.body.append(c2);
    const paintTbl = () => {
      tbl.innerHTML = '';
      tbl.append(table({ columns: [{ key: 'n', label: 'Goal' }, { key: 'yrs', label: 'Years away', num: true }, { key: 'cost', label: 'Cost today', num: true, fmt: (v) => big(v) }, { key: 'fut', label: 'Cost when due', num: true, fmt: (v) => big(v) },
        { key: 'have', label: 'Saved', num: true, fmt: (v) => big(v) }, { key: 'sipE', label: 'SIP at expected return', num: true, fmt: (v) => rs(Math.ceil(v / 100) * 100) }, { key: 'sip90', label: 'SIP for a 90% chance', num: true, fmt: (v) => (v == null ? '…' : rs(Math.ceil(v / 100) * 100)) },
        { key: 'okE', label: 'Chance with the first SIP', num: true, fmt: (v) => (v == null ? '…' : pct(v, 0)) }],
        rows: rows.map((r) => ({ n: r.g.n, yrs: r.g.yrs, cost: r.g.cost, fut: r.fut, have: r.g.have, sipE: r.sipE, sip90: r.sip90, okE: r.okE })) }));
    };
    paintTbl();
    out.append(h('div', { class: 's12' }, k), p1.el, p2.el, h('div', { class: 's12' }, read(
      '<b>How this is worked out.</b> Each goal\'s cost grows at its own rate until it is due; education costs in India have often risen faster than general inflation, so a higher rate is used for college in the example. The SIP at the expected return is the monthly amount that reaches that cost if every month earns exactly the expected return. Markets do not do that, so 2,000 random market paths are also drawn (1,000 per trial while searching), and the SIP is raised until 9 paths in 10 reach the goal. The last column shows how often the first SIP alone would have been enough.',
      '<b>Moving out of equity near the goal.</b> With the box ticked, the equity share falls in a straight line to 20% over the last three years, as target-date funds do, so a market fall just before the goal does less harm. Lower returns in those years raise the SIP a little; the 90% SIP usually falls because the bad paths improve.',
      '<b>Limits.</b> Taxes on selling, fees beyond those in the returns you enter, and the order in which you fund goals are left out. This is a planning aid, not advice.')));
    clearTimeout(timer);
    timer = setTimeout(() => {
      let tot = 0;
      for (const r of rows) { r.sip90 = goalSip90(r.Gq, M); r.okE = goalRun(r.Gq, M, r.sipE, 2000).ok; tot += r.sip90; }
      paintTbl();
      const cell = k.querySelectorAll('.kpi')[1]; if (cell) { cell.querySelector('.v').textContent = rs(Math.ceil(tot / 100) * 100); cell.querySelector('.d').textContent = `${pct(tot / totE - 1, 0)} more than at the expected return`; }
      const f = rows.slice().sort((a, b) => a.g.yrs - b.g.yrs)[0], R0 = goalRun(f.Gq, M, f.sip90, 2000, 3, true);
      const xs = R0.band.map((_, i) => i === R0.band.length - 1 ? f.g.yrs : i);
      const h3 = p2.el.querySelector('h3'); if (h3) h3.textContent = `Path to "${f.g.n}", the nearest goal, with its 90% SIP of ${rs(Math.ceil(f.sip90 / 100) * 100)} a month`;
      draw(c2, [...fan(c, xs, R0.band, 'Median path'), line([0, f.g.yrs], [R0.target, R0.target], 'Cost when due', c.pos, { line: { dash: 'dot', width: 1.5, color: c.pos } })],
        { xaxis: { title: { text: 'Years from now' } }, yaxis: { title: { text: 'Rs' }, rangemode: 'tozero' }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.18 } });
    }, 50);
  }
  paint();
}
