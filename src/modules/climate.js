// Climate: company emissions from SEBI BRSR filings, a ranking against sector peers, a carbon-price test on profits,
// and the carbon footprint of a portfolio. Data from scripts/build_climate.py (public/data/insights/climate.json).
import { h, panel, kpis, table, read, chartBox, seg, select, numInput, downloadCSV } from '../lib/ui.js';
import { draw, colors, bars, line, vline } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { pct, spct, fmt, int } from '../lib/format.js';
import { getMe, setMe } from '../lib/store.js';

export const meta = {
  title: 'Climate',
  sub: 'How much each listed Indian company emits, how it compares with its sector, and what a carbon price would do to its profit. From the companies\' own SEBI reports.',
  tabs: [['rank', 'Emissions ranking'], ['carbon', 'Carbon price test'], ['how', 'How it works']],
};

const getC = () => ({ g: 'all', sec: 'all', price: 1000, scope: 's12', s: 'ULTRACEMCO', ...(getMe().climate || {}) });
const setC = (p) => setMe({ climate: { ...getC(), ...p } });
const rerender = () => window.dispatchEvent(new Event('finzoid-rerender'));
const GN = { 'NIFTY 100': 'NIFTY 100', 'NIFTY 500': 'Rest of NIFTY 500' };
const tons = (v) => (v == null || !isFinite(v) ? '–' : v >= 1e6 ? fmt(v / 1e6, 2) + ' Mt' : v >= 1e3 ? fmt(v / 1e3, 1) + ' kt' : v >= 10 ? int(v) + ' t' : v >= 1 ? fmt(v, 1) + ' t' : v > 0 ? int(v * 1000) + ' kg' : '0 t');
const inten = (v) => (v == null || !isFinite(v) ? '–' : v >= 100 ? int(v) : v >= 10 ? fmt(v, 1) : fmt(v, 2));
const s12 = (y) => (y && (y.s1 != null || y.s2 != null) ? (y.s1 || 0) + (y.s2 || 0) : null);
const median = (a) => { const x = a.filter((v) => v != null && isFinite(v)).sort((p, q) => p - q); const n = x.length; return n ? (n % 2 ? x[(n - 1) / 2] : (x[n / 2 - 1] + x[n / 2]) / 2) : null; };
const FLAG = { units: 'Units unclear in the filing: emissions left out', jump: 'More than 3 times last year\'s figure: check the filing' };
const ext = (href, text) => (href ? h('a', { href, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, text) : '–');

export async function climateData() { return load('insights/climate').catch(() => null); }

/** Rows with everything the pages need: intensity, change, the carbon cost at a price and its share of profit. */
export function climateRows(C, fund, price = 0, scope = 's12') {
  return Object.entries(C.rows).map(([t, r]) => {
    const em = scope === 's1' ? r.cy.s1 : s12(r.cy);
    const f = (fund && fund.rows[t]) || {};
    const revCr = r.cy.rev ? r.cy.rev / 1e7 : null;
    const cost = em != null ? (em * price) / 1e7 : null; // rupees crore
    const op = revCr != null && f.opm != null ? revCr * f.opm : null;
    const np = revCr != null && f.npm != null ? revCr * f.npm : null;
    const pi = r.py && r.py.int;
    return { t, ...r, s1: r.cy.s1, s2: r.cy.s2, s3: r.cy.s3, s12: s12(r.cy), int: r.cy.int, chg: r.cy.int != null && pi && !r.flag ? r.cy.int / pi - 1 : null, note: FLAG[r.flag] || '',
      ren: r.cy.ren, revCr, opm: f.opm, cost, costRev: cost != null && revCr ? cost / revCr : null,
      costOp: cost != null && op != null && op > 0 ? cost / op : null, costNp: cost != null && np != null && np > 0 ? cost / np : null, loss: op != null && op <= 0,
      rk: r.rank ? `${r.rank[0]} of ${r.rank[1]}` : '–', rkq: r.rank ? r.rank[0] / r.rank[1] : null };
  });
}

export async function render(root, tab) {
  const c = colors();
  const [C, fund] = await Promise.all([climateData(), load('insights/fund').catch(() => null)]);
  if (!C) { root.append(read('The emissions file is not built yet. It is made with the nightly data run.')); return; }
  if (tab === 'carbon') return carbon(root, C, fund, c);
  if (tab === 'how') return how(root, C);
  return ranking(root, C, fund, c);
}

function controls(S, secs, extra = []) {
  return h('div', { class: 'plab-goal' },
    seg({ label: 'Group', options: [['all', 'All NIFTY 500'], ['NIFTY 100', 'NIFTY 100'], ['NIFTY 500', 'Rest of NIFTY 500']], value: S.g, onChange: (v) => { setC({ g: v }); rerender(); } }),
    select({ label: 'Sector', options: [['all', 'All sectors'], ...secs.map((s) => [s, s])], value: S.sec, onChange: (v) => { setC({ sec: v }); rerender(); } }), ...extra);
}

function ranking(root, C, fund, c) {
  const S = getC();
  const all = climateRows(C, fund);
  const secs = [...new Set(all.map((r) => r.sec))].sort();
  const rows = all.filter((r) => (S.g === 'all' || r.g === S.g) && (S.sec === 'all' || r.sec === S.sec));
  const withI = rows.filter((r) => r.int != null && !r.flag);
  const tot = rows.reduce((a, r) => a + (r.s1 || 0), 0);
  const up = withI.filter((r) => r.chg != null), upN = up.filter((r) => r.chg > 0).length;
  const reas = rows.filter((r) => r.assured && /reasonable/i.test(r.assurance || '')).length;
  const k = kpis([
    { l: 'Companies with a filing', v: int(rows.length), d: `latest BRSR, mostly ${mode(rows.map((r) => r.fy))}` },
    { l: 'Scope 1 emissions, total', v: tons(tot), d: 'CO2e a year; Scope 2 is left out because it is a power company\'s Scope 1' },
    { l: 'Median intensity', v: inten(median(withI.map((r) => r.int))), d: 'tonnes CO2e per Rs crore of revenue' },
    { l: 'Intensity rose since last year', v: `${upN} of ${up.length}`, d: 'companies with both years' },
    { l: 'Reasonable assurance', v: pct(rows.length ? reas / rows.length : null, 0), d: 'an auditor checked the emission numbers closely' },
  ]);

  const cols = [
    { key: 't', label: 'Symbol' }, { key: 'n', label: 'Name' }, { key: 'sec', label: 'Sector' },
    { key: 's1', label: 'Scope 1', num: true, fmt: tons, tip: 'Direct emissions: fuel the company burns and its own processes' },
    { key: 's2', label: 'Scope 2', num: true, fmt: tons, tip: 'Emissions from the electricity and heat it buys' },
    { key: 's3', label: 'Scope 3', num: true, fmt: tons, tip: 'Supply chain and product use, as reported; many companies leave it out or report only part' },
    { key: 'int', label: 'Intensity', num: true, fmt: inten, tip: 'Scope 1 + 2 tonnes per Rs crore of revenue' },
    { key: 'chg', label: 'Change in a year', num: true, fmt: (v) => spct(v, 0), cls: (v) => (v > 0.02 ? 'neg' : v < -0.02 ? 'pos' : '') },
    { key: 'rkq', label: 'Rank in sector', num: true, fmt: (v, r) => r.rk, tip: '1 is the lowest intensity among the sector\'s companies with a figure' },
    { key: 'ren', label: 'Renewable energy', num: true, fmt: (v) => pct(v, 0), tip: 'Share of the energy it used that came from renewable sources' },
    { key: 'assurance', label: 'Checked by auditor', fmt: (v, r) => (r.assured ? v || 'Yes' : 'No') },
    { key: 'fy', label: 'Year' }, { key: 'pdf', label: 'Filing', nosort: true, fmt: (v) => ext(v, 'PDF') }, { key: 'note', label: 'Note', cls: (v) => (v ? 'warn' : '') },
  ];
  const pT = panel({ title: 'Emissions of every company', sub: `latest filings, built ${C.built.slice(0, 10)} · click a row for the carbon price test`, span: 12, flush: true, cls: 'wrapcells',
    actions: [h('button', { type: 'button', class: 'btn sm', onclick: () => downloadCSV('finzoid-emissions.csv', rows.map(({ t, n, sec, fy, s1, s2, s3, int: i, chg, ren, assured, assurance, xbrl }) => ({ t, n, sec, fy, scope1_t: s1, scope2_t: s2, scope3_t: s3, t_per_rs_cr: i, change: chg, renewable: ren, assured, assurance, xbrl }))) }, 'Download (CSV)')] });
  pT.body.append(table({ columns: cols, rows, maxHeight: 560, initialSort: ['s12', -1], onRowClick: (r) => { setC({ s: r.t }); location.hash = '#/climate/carbon'; } }));

  // sector medians and biggest emitters
  const bySec = {};
  for (const r of withI) (bySec[r.sec] = bySec[r.sec] || []).push(r.int);
  const sm = Object.entries(bySec).filter(([, a]) => a.length >= 3).map(([s, a]) => [s, median(a), a.length]).sort((a, b) => a[1] - b[1]);
  const pS = panel({ title: 'Emission intensity by sector', sub: 'median of companies with at least 3 in the sector · tonnes per Rs crore, log scale', span: 6 }), cS = chartBox('tall'); pS.body.append(cS);
  const top = rows.filter((r) => r.s12).sort((a, b) => b.s12 - a.s12).slice(0, 15).reverse();
  const pB = panel({ title: 'Largest emitters', sub: 'Scope 1 + 2, million tonnes CO2e a year', span: 6 }), cB = chartBox('tall'); pB.body.append(cB);
  const notes = read('Intensity divides Scope 1 and Scope 2 emissions by revenue, so companies of different sizes can be compared. Compare a company with its own sector: a cement maker will always emit more per rupee than a bank, and that alone says little about how well it is run.',
    'The numbers are what each company reported. Where a filing gave emissions or revenue in a different unit from its label, FinZoid checked them against the company\'s reported intensity and energy use; companies where the two could not be matched are shown without an intensity. See How it works.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, controls(S, secs)), h('div', { class: 's12' }, k), pS.el, pB.el, pT.el, h('div', { class: 's12' }, notes)));
  draw(cS, [bars(sm.map((x) => x[1]), sm.map((x) => x[0]), 'Median intensity', c.accent, { orientation: 'h', customdata: sm.map((x) => x[2]), hovertemplate: '%{y}<br>%{x:,.2f} t per Rs crore<br>%{customdata} companies<extra></extra>' })],
    { xaxis: { type: 'log', title: { text: 'tonnes CO2e per Rs crore' } }, yaxis: { automargin: true }, margin: { l: 10 }, showlegend: false });
  draw(cB, [bars(top.map((r) => r.s12 / 1e6), top.map((r) => r.t), 'Scope 1 + 2', c.neg, { orientation: 'h', text: top.map((r) => r.n), hovertemplate: '%{text}<br>%{x:,.2f} Mt CO2e<extra></extra>' })],
    { xaxis: { title: { text: 'million tonnes CO2e' } }, yaxis: { automargin: true }, margin: { l: 10 }, showlegend: false });
}

function mode(a) { const m = {}; let b = null; for (const x of a) { m[x] = (m[x] || 0) + 1; if (b == null || m[x] > m[b]) b = x; } return b || '–'; }

function carbon(root, C, fund, c) {
  const S = getC();
  const price = S.price, scope = S.scope;
  const all = climateRows(C, fund, price, scope);
  const secs = [...new Set(all.map((r) => r.sec))].sort();
  const rows = all.filter((r) => (S.g === 'all' || r.g === S.g) && (S.sec === 'all' || r.sec === S.sec));
  const withOp = rows.filter((r) => r.costOp != null && !r.flag);
  const over10 = withOp.filter((r) => r.costOp > 0.1).length, over25 = withOp.filter((r) => r.costOp > 0.25).length;
  const totCost = rows.reduce((a, r) => a + (r.cost || 0), 0);
  const ctl = controls(S, secs, [
    numInput({ label: 'Carbon price, Rs per tonne', value: price, onChange: (v) => { setC({ price: Math.max(0, Math.min(50000, v)) }); rerender(); } }),
    seg({ label: 'Emissions charged', options: [['s12', 'Scope 1 + 2'], ['s1', 'Scope 1 only']], value: scope, onChange: (v) => { setC({ scope: v }); rerender(); } }),
  ]);
  const k = kpis([
    { l: 'Carbon cost, all listed here', v: `Rs ${int(totCost)} cr`, d: `a year at Rs ${int(price)} a tonne` },
    { l: 'Cost above 10% of operating profit', v: `${over10} of ${withOp.length}`, d: 'companies with a profit figure', tone: over10 ? 'neg' : '' },
    { l: 'Cost above 25% of operating profit', v: int(over25), d: 'would lose a quarter or more', tone: over25 ? 'neg' : '' },
    { l: 'Median cost', v: pct(median(withOp.map((r) => r.costOp)), 2), d: 'of operating profit' },
  ]);
  const cols = [
    { key: 't', label: 'Symbol' }, { key: 'n', label: 'Name' }, { key: 'sec', label: 'Sector' },
    { key: scope === 's1' ? 's1' : 's12', label: scope === 's1' ? 'Scope 1' : 'Scope 1 + 2', num: true, fmt: tons },
    { key: 'cost', label: 'Carbon cost, Rs cr', num: true, fmt: (v) => (v == null ? '–' : v >= 10 ? int(v) : fmt(v, 2)) },
    { key: 'costRev', label: 'Share of revenue', num: true, fmt: (v) => pct(v, 2) },
    { key: 'opm', label: 'Operating margin', num: true, fmt: (v) => pct(v, 1) },
    { key: 'costOp', label: 'Share of operating profit', num: true, fmt: (v, r) => (r.loss ? 'loss-making' : pct(v, 1)), cls: (v) => (v > 0.25 ? 'neg' : v > 0.1 ? 'warn' : '') },
    { key: 'costNp', label: 'Share of net profit', num: true, fmt: (v) => pct(v, 1) }, { key: 'note', label: 'Note', cls: (v) => (v ? 'warn' : '') },
  ];
  const pT = panel({ title: 'What the carbon price would cost each company', sub: `Rs ${int(price)} a tonne on ${scope === 's1' ? 'Scope 1' : 'Scope 1 and 2'}, nothing passed on to customers · click a row to see one company`, span: 12, flush: true, cls: 'wrapcells',
    actions: [h('button', { type: 'button', class: 'btn sm', onclick: () => downloadCSV('finzoid-carbon-cost.csv', rows.map(({ t, n, sec, s1, s12: e, cost, costRev, opm, costOp, costNp }) => ({ t, n, sec, scope1_t: s1, scope12_t: e, price_rs_t: price, cost_rs_cr: cost, share_revenue: costRev, op_margin: opm, share_op_profit: costOp, share_net_profit: costNp }))) }, 'Download (CSV)')] });
  pT.body.append(table({ columns: cols, rows, maxHeight: 520, initialSort: ['costOp', -1], onRowClick: (r) => { setC({ s: r.t }); rerender(); } }));

  // one company: cost as a share of operating profit as the price rises
  const pick = all.find((r) => r.t === S.s) || all.find((r) => r.costOp != null);
  const opts = all.filter((r) => r.revCr != null).sort((a, b) => a.t.localeCompare(b.t)).map((r) => [r.t, `${r.t} · ${r.n}`]);
  const pO = panel({ title: pick ? `${pick.n} (${pick.t})` : 'One company', sub: pick ? `${pick.sec} · ${pick.fy} filing · the dotted line is your price` : '', span: 6,
    actions: [select({ options: opts, value: pick && pick.t, onChange: (v) => { setC({ s: v }); rerender(); } })] });
  const cO = chartBox();
  if (pick) {
    const em = scope === 's1' ? pick.s1 : pick.s12, op = pick.revCr != null && pick.opm != null ? pick.revCr * pick.opm : null;
    const at = (p) => (em != null ? (em * p) / 1e7 : null);
    pO.body.append(kpis([
      { l: scope === 's1' ? 'Scope 1' : 'Scope 1 + 2', v: tons(em), d: `intensity ${inten(pick.int)} t per Rs cr · sector rank ${pick.rk}` },
      { l: `Cost at Rs ${int(price)} a tonne`, v: at(price) == null ? '–' : `Rs ${at(price) >= 10 ? int(at(price)) : fmt(at(price), 2)} cr`, d: pick.revCr ? `revenue Rs ${int(pick.revCr)} cr` : 'no revenue figure' },
      { l: 'Share of operating profit', v: pick.loss ? 'loss-making' : pct(pick.costOp, 1), d: op ? `operating profit about Rs ${int(op)} cr` : 'no margin figure', tone: pick.costOp > 0.1 ? 'neg' : '' },
    ]), cO);
    const P = Array.from({ length: 41 }, (_, i) => i * 250);
    if (op > 0) draw(cO, [line(P, P.map((p) => (at(p) / op) * 100), 'Share of operating profit', c.neg)],
      { shapes: [vline(price, c.muted, 'dot')], xaxis: { title: { text: 'carbon price, Rs per tonne' } }, yaxis: { title: { text: '% of operating profit' }, rangemode: 'tozero' }, showlegend: false });
    else cO.append(read('There is no positive operating profit figure for this company, so the share cannot be drawn.'));
  }
  // sector medians of share of operating profit
  const bySec = {};
  for (const r of withOp) (bySec[r.sec] = bySec[r.sec] || []).push(r.costOp);
  const sm = Object.entries(bySec).filter(([, a]) => a.length >= 3).map(([s, a]) => [s, median(a)]).sort((a, b) => a[1] - b[1]).slice(-15);
  const pS = panel({ title: 'Hardest-hit sectors', sub: 'median share of operating profit, sectors with at least 3 companies', span: 6 }), cS = chartBox(); pS.body.append(cS);
  const notes = read(`The cost is emissions times the price, with none of it passed on to customers and no cut in emissions, so it shows the largest first hit. Operating margin and net margin come from the latest figures on Yahoo Finance and are multiplied by the revenue in the BRSR filing, so the profit figure is approximate. The filing may cover a different year or only the parent company.`,
    'For scale: India\'s Carbon Credit Trading Scheme, started in 2023, sets emission-intensity targets for industries such as cement, aluminium, chlor-alkali and pulp and paper, and the price of its credits is not yet known. The European Union\'s carbon price has been about 60 to 100 euros a tonne since 2022. Scope 2 is counted by default because a carbon price on power plants would raise electricity prices; charge Scope 1 only to see the direct cost.',
    'This is a what-if calculation, not a forecast and not a recommendation to buy or sell any share.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, ctl), h('div', { class: 's12' }, k), pO.el, pS.el, pT.el, h('div', { class: 's12' }, notes)));
  draw(cS, [bars(sm.map((x) => x[1] * 100), sm.map((x) => x[0]), 'Median share', c.neg, { orientation: 'h', hovertemplate: '%{y}<br>%{x:.2f}% of operating profit<extra></extra>' })],
    { xaxis: { title: { text: '% of operating profit' } }, yaxis: { automargin: true }, margin: { l: 10 }, showlegend: false });
}

function how(root, C) {
  const n = Object.keys(C.rows).length, ni = Object.values(C.rows).filter((r) => r.cy.int != null).length;
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, read(
    '<b>Where the numbers come from.</b> Since 2022-23, SEBI has required the 1,000 largest listed companies to file a Business Responsibility and Sustainability Report (BRSR) each year. It includes the greenhouse gases the company emits, its energy use and whether an outside firm checked these figures. Companies file it on NSE in a machine-readable form (XBRL). FinZoid reads the latest filing of every NIFTY 500 company each night and keeps a company\'s numbers until it files a new report.',
    '<b>Scopes.</b> Scope 1 is what the company emits itself, from fuel it burns and from its processes (cement releases CO2 when limestone is heated). Scope 2 comes from the electricity and heat it buys, because a power plant burned fuel to make them. Scope 3 is everything else in its supply chain and in the use of its products; it is optional and often incomplete, so it is shown but not ranked. All gases are converted to tonnes of CO2 equivalent (CO2e), the amount of CO2 that would trap the same heat.',
    '<b>Intensity.</b> Scope 1 plus Scope 2 divided by revenue, in tonnes per Rs crore. A company with Rs 100 crore of revenue that emits 1,578 tonnes has an intensity of 15.8.',
    `<b>Unit checks.</b> Filings do not always use the unit on their label. Some give revenue in rupees crore while the label says rupees, and some give emissions in million tonnes under the same label as others that use tonnes. FinZoid scales revenue so that it agrees with the company's own reported intensity, or, when that is missing, picks the one scale that gives a sensible price-to-sales ratio. It scales emissions so that Scope 1 + 2 per terajoule of energy used falls in the range real companies show (about 30 to 300 tonnes). Of ${n} companies with a filing, ${ni} have an intensity after these checks; the rest show emissions only. Where no unit fits at all, the emissions are left out, and where a figure is more than three times last year's (or under a third of it), the company is marked for checking and left out of sector ranks and medians.`,
    '<b>Carbon price test.</b> The extra cost is emissions times the price you choose. It is compared with revenue, operating profit and net profit. It assumes the company passes none of the cost to customers and does not cut its emissions, so it is the largest first effect. A lender would then ask whether the company could still pay its interest.',
    '<b>Portfolio footprint.</b> On Portfolio, the Climate tab gives the weighted average carbon intensity of your holdings (each holding\'s intensity times its weight) and your share of each company\'s emissions (what you hold divided by the company\'s market value, times its emissions). Index funds, ETFs and US stocks have no BRSR filing and are left out.',
    '<b>Limits.</b> The data is only as good as each company\'s reporting, and quality varies. Filings cover a financial year that ended months ago. Some companies report only the parent company, others the whole group. Nothing here is investment advice.',
  ))));
}

/** Small panel for the Quote page. */
export async function climatePanel(id) {
  const C = await climateData();
  const r = C && C.rows[id];
  if (!r) return null;
  const e = s12(r.cy), pi = r.py && r.py.int, chg = r.cy.int != null && pi && !r.flag ? r.cy.int / pi - 1 : null;
  const p = panel({ title: 'Emissions', sub: `BRSR filing for ${r.fy}`, span: 4, actions: [h('a', { class: 'btn sm', href: '#/climate/carbon', onclick: () => setC({ s: id }) }, 'Carbon price test')] });
  p.body.append(kpis([
    { l: 'Scope 1 + 2', v: tons(e), d: `Scope 1 ${tons(r.cy.s1)} · Scope 2 ${tons(r.cy.s2)}` },
    { l: 'Intensity', v: inten(r.cy.int), d: `t per Rs crore${r.rank ? ` · ${r.rank[0]} of ${r.rank[1]} in ${r.sec}` : ''}` },
    { l: 'Change in a year', v: spct(chg, 0), d: 'in intensity', tone: chg > 0.02 ? 'neg' : chg < -0.02 ? 'pos' : '' },
    { l: 'Renewable energy', v: pct(r.cy.ren, 0), d: r.assured ? `checked: ${r.assurance || 'yes'}` : 'not checked by an auditor' },
  ]));
  if (r.flag) p.body.append(read(FLAG[r.flag] + '.'));
  return p.el;
}

/** Portfolio → Climate tab. P is the prepared portfolio, value its total in rupees. */
export async function portClimate(root, P, c, value) {
  const [C, fund] = await Promise.all([climateData(), load('insights/fund').catch(() => null)]);
  if (!C) { root.append(read('The emissions file is not built yet.')); return; }
  const rows = P.hs.map((x, i) => {
    const r = C.rows[x.id], f = (fund && fund.rows[x.id]) || {};
    const v = P.w[i] * value, own = r && f.mcap ? v / (f.mcap * 1e7) : null, e = r ? s12(r.cy) : null;
    return { id: x.id, n: r ? r.n : x.id, sec: r ? r.sec : '', w: P.w[i], v, int: r ? r.cy.int : null, e, own, fin: own != null && e != null && !(r && r.flag) ? own * e : null, rk: r && r.rank ? `${r.rank[0]} of ${r.rank[1]}` : '–', ok: !!(r && r.cy.int != null && !r.flag) };
  });
  const cov = rows.filter((r) => r.ok), wc = cov.reduce((a, r) => a + r.w, 0);
  const waci = wc > 0 ? cov.reduce((a, r) => a + r.w * r.int, 0) / wc : null;
  const fin = rows.reduce((a, r) => a + (r.fin || 0), 0);
  // the same money spread over the NIFTY 100 companies with a figure, by market value
  const bench = Object.entries(C.rows).filter(([t, r]) => r.g === 'NIFTY 100' && r.cy.int != null && !r.flag && fund && fund.rows[t] && fund.rows[t].mcap);
  const bm = bench.reduce((a, [t]) => a + fund.rows[t].mcap, 0);
  const bWaci = bm ? bench.reduce((a, [t, r]) => a + (fund.rows[t].mcap / bm) * r.cy.int, 0) : null;
  const k = kpis([
    { l: 'Weighted carbon intensity', v: inten(waci), d: `t per Rs crore of revenue · NIFTY 100 by market value ${inten(bWaci)}`, tone: waci != null && bWaci != null ? (waci > bWaci ? 'neg' : 'pos') : '' },
    { l: 'Your share of emissions', v: tons(fin), d: `CO2e a year, for Rs ${int(value)} invested` },
    { l: 'Covered', v: pct(wc, 0), d: 'of the portfolio has a BRSR figure' },
  ]);
  const pT = panel({ title: 'Holdings', sub: 'intensity from each company\'s latest BRSR filing', span: 12, flush: true });
  pT.body.append(table({ columns: [
    { key: 'n', label: 'Holding' }, { key: 'sec', label: 'Sector' }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v, 1) },
    { key: 'int', label: 'Intensity', num: true, fmt: inten }, { key: 'rk', label: 'Rank in sector' },
    { key: 'e', label: 'Company Scope 1 + 2', num: true, fmt: tons }, { key: 'own', label: 'Your share of the company', num: true, fmt: (v) => (v == null ? '–' : v < 1e-6 ? '<0.0001%' : pct(v, 4)) },
    { key: 'fin', label: 'Your share of emissions', num: true, fmt: tons },
  ], rows, maxHeight: 0, initialSort: ['fin', -1] }));
  const pC = panel({ title: 'Where your emissions come from', sub: 'your share of each company\'s Scope 1 + 2', span: 12 }), cC = chartBox(); pC.body.append(cC);
  const notes = read('Weighted carbon intensity adds up each holding\'s intensity times its weight, using only holdings with a figure. Your share of emissions assumes you own the same fraction of the company\'s emissions as of its market value; this is the usual way investors count "financed emissions".',
    'Index funds, ETFs and US stocks have no BRSR filing and are left out. Intensity is compared only with what each company reported, so see <a href="#/climate/how">how the numbers are checked</a>.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pC.el, pT.el, h('div', { class: 's12' }, notes)));
  const d = rows.filter((r) => r.fin > 0).sort((a, b) => a.fin - b.fin);
  if (d.length) draw(cC, [bars(d.map((r) => r.fin), d.map((r) => r.id), 'Your share', c.accent, { orientation: 'h', hovertemplate: '%{y}<br>%{x:,.1f} t CO2e<extra></extra>' })],
    { xaxis: { title: { text: 'tonnes CO2e a year' } }, yaxis: { automargin: true }, margin: { l: 10 }, showlegend: false });
  else cC.append(read('None of your holdings has a BRSR emissions figure.'));
}
