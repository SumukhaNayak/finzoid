// Portfolio Lab analysis shared by the Outlook and Decisions tabs and the downloadable report:
// the Algo Trader model's view of each holding, a one-year outlook, market scenarios, sector mix,
// holdings alerts and a rule-based list of decisions. Every output is the result of the rules stated with it.
import * as E from './pengine.js';
import { load } from './data.js';
import { mean, std, quantile } from './math.js';

export const QNAME = { 5: 'Top fifth', 4: 'Upper middle', 3: 'Middle', 2: 'Lower middle', 1: 'Bottom fifth' };

// ---------------------------------------------------------------- Algo Trader model view
// Scores are the model's probability that a stock beats the median NIFTY 100 stock over the next 5 trading days,
// published 5 trading days late. Each fifth of the ranking comes with its out-of-sample record since 2018.
export async function modelView(P) {
  const S = await load('insights/algo/scores').catch(() => null);
  if (!S || !S.rows) return null;
  const avg = mean(S.q.map((x) => x.fx));
  const q = S.q.map((x) => ({ ...x, rel: x.fx - avg }));
  const rows = P.ids.map((id, i) => {
    const s = S.rows[id];
    if (!s) return { id, name: P.names[i], w: P.w[i], cov: false };
    const k = Math.min(5, Math.max(1, Math.ceil(s[1] * 5)));
    return { id, name: P.names[i], w: P.w[i], cov: true, p: s[0], rank: s[1], q: k, qn: QNAME[k], rel: q[k - 1].rel, hit: q[k - 1].hit };
  });
  const cv = rows.filter((r) => r.cov), cw = cv.reduce((a, r) => a + r.w, 0);
  const score = cw ? cv.reduce((a, r) => a + r.w * r.rank, 0) / cw : null;
  return { asof: S.asof, delay: S.delay, horizon: S.horizon, from: S.from, q, spread: S.spread, ic: S.ic, icPos: S.ic_pos, folds: S.folds, rows, coverage: cw, score, n: Object.keys(S.rows).length };
}

// ---------------------------------------------------------------- one-year outlook
// Monthly steps. Shocks are real 21-day log returns of this portfolio, centred, rescaled each month to the GARCH(1,1)
// variance forecast for that month (high volatility now fades towards the long-run level). Drift: half the past
// average log return plus half the risk-free rate, because past averages are a noisy guide to future returns.
export function outlook(P, { months = 12, paths = 5000, seed = 21 } = {}) {
  const r = P.r, n = r.length;
  const lr = r.map((x) => Math.log(1 + x));
  const sdH = std(lr);
  let h1, lrv, phi, model;
  if (n >= 400) {
    const V = E.volModels(r, Math.min(250, Math.floor(n / 3)));
    phi = V.garch.a + V.garch.b; lrv = V.garch.om / (1 - phi); h1 = V.next['GARCH(1,1)']; model = 'GARCH(1,1)';
  } else {
    h1 = E.ewmaSigma(r).next ** 2; lrv = sdH * sdH; phi = 0.97; model = 'EWMA, fading to the past average';
  }
  const varDay = (t) => lrv + (h1 - lrv) * Math.pow(phi, t - 1);
  const mScale = Array.from({ length: months }, (_, m) => { let s = 0; for (let t = m * 21 + 1; t <= (m + 1) * 21; t++) s += varDay(t); return Math.sqrt(s / 21) / sdH; });
  const blocks = []; for (let i = 0; i + 21 <= n; i++) { let s = 0; for (let j = i; j < i + 21; j++) s += lr[j]; blocks.push(s); }
  const bm = mean(blocks), cb = blocks.map((b) => b - bm);
  const driftM = 0.5 * mean(lr) * 21 + 0.5 * Math.log(1 + E.RF) / 12;
  const rnd = E.mulberry(seed);
  const fan = Array.from({ length: months + 1 }, () => new Float64Array(paths));
  for (let p = 0; p < paths; p++) {
    let v = 0; fan[0][p] = 1;
    for (let m = 1; m <= months; m++) { v += driftM + cb[Math.floor(rnd() * cb.length)] * mScale[m - 1]; fan[m][p] = Math.exp(v); }
  }
  const qs = [0.05, 0.25, 0.5, 0.75, 0.95];
  const band = qs.map((q) => fan.map((a) => quantile(a, q)));
  const end = fan[months];
  const at = [1, 3, 6, 12].filter((m) => m <= months).map((m) => ({ m, p5: quantile(fan[m], 0.05) - 1, p25: quantile(fan[m], 0.25) - 1, p50: quantile(fan[m], 0.5) - 1, p75: quantile(fan[m], 0.75) - 1, p95: quantile(fan[m], 0.95) - 1, loss: fan[m].filter((x) => x < 1).length / paths }));
  return {
    months, band, at, model, volNow: Math.sqrt(h1 * 252), volLR: Math.sqrt(lrv * 252), drift: Math.exp(driftM * 12) - 1, pastDrift: Math.exp(mean(lr) * 252) - 1,
    pLoss: end.filter((x) => x < 1).length / paths, pRf: end.filter((x) => x > 1 + E.RF).length / paths, pDown10: end.filter((x) => x < 0.9).length / paths, pDown20: end.filter((x) => x < 0.8).length / paths,
    mean: mean(Array.from(end)) - 1, nBlocks: blocks.length,
  };
}

// ---------------------------------------------------------------- market scenarios (weekly regressions)
export const FACTORS = [
  ['NIFTY50', 'NIFTY 50', [-0.1, -0.2]],
  ['BANKNIFTY', 'NIFTY Bank', [-0.1]],
  ['NIFTYIT', 'NIFTY IT', [-0.1]],
  ['GOLDBEES', 'Gold (rupees)', [0.1]],
  ['USDINR', 'US dollar in rupees', [0.05]],
];
export async function scenarios(P) {
  const D = P.A.dates, g = E.growth(P.r);
  const maps = await Promise.all(FACTORS.map(([id]) => E.priceMap(id).catch(() => null)));
  const idx = []; for (let i = 0; i < D.length; i += 5) idx.push(i);
  const pw = []; for (let k = 1; k < idx.length; k++) pw.push(g[idx[k]] / g[idx[k - 1]] - 1);
  const out = [];
  FACTORS.forEach(([id, name, shocks], j) => {
    const m = maps[j]; if (!m) return;
    const lastBefore = (d) => { for (let i = D.indexOf(d); i >= 0; i--) { const v = m.get(D[i]); if (v != null) return v; } return null; };
    const fx = [], py = [];
    for (let k = 1; k < idx.length; k++) {
      const a = lastBefore(D[idx[k - 1]]), b = lastBefore(D[idx[k]]);
      if (a && b) { fx.push(b / a - 1); py.push(pw[k - 1]); }
    }
    if (fx.length < 30) return;
    const mx = mean(fx), my = mean(py);
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < fx.length; i++) { sxy += (fx[i] - mx) * (py[i] - my); sxx += (fx[i] - mx) ** 2; syy += (py[i] - my) ** 2; }
    const beta = sxy / sxx, r2 = sxy * sxy / (sxx * syy);
    const se = Math.sqrt(Math.max(syy - beta * sxy, 0) / (fx.length - 2) / sxx);
    for (const s of shocks) out.push({ id, name, shock: s, beta, r2, t: beta / se, n: fx.length, port: beta * s });
  });
  return out;
}

// ---------------------------------------------------------------- mix by sector and asset type
export function sectors(P) {
  const m = new Map();
  P.ids.forEach((id, i) => {
    const a = P.M.byId.get(id);
    const k = a.kind === 'fund' ? `Mutual fund: ${a.sector}` : a.kind === 'index' ? 'Index' : a.kind === 'gold/fx' ? 'Gold' : a.kind === 'US stock' ? 'US stocks' : a.sector || 'Other';
    m.set(k, (m.get(k) || 0) + P.w[i]);
  });
  return [...m].map(([k, w]) => ({ k, w })).sort((a, b) => b.w - a.w);
}

// ---------------------------------------------------------------- holdings alerts (credit, options, news, falls)
export async function alerts(P) {
  const [cw, iv, nw] = await Promise.all([load('insights/credit_watch').catch(() => ({ rows: [] })), load('insights/iv_latest').catch(() => ({ rows: {} })), load('news').catch(() => ({ items: [] }))]);
  const C = new Map(cw.rows.map((r) => [r.s, r]));
  const last = nw.items.length ? nw.items.map((x) => x.time).sort().pop() : '';
  const cut = last ? new Date(new Date(last).getTime() - 14 * 864e5).toISOString().slice(0, 16) : '';
  const list = [];
  const rows = P.ids.map((id, i) => {
    const a = P.M.byId.get(id), cr = C.get(id), o = iv.rows[id] || (id === 'NIFTY50' ? iv.rows.NIFTY : null);
    const news = nw.items.filter((x) => x.time >= cut && (x.cos || []).includes(id));
    const sent = news.length ? news.reduce((s, x) => s + (x.s || 0), 0) / news.length : null;
    if (cr && (cr.flag_up || cr.flag_hi)) list.push({ id, name: a.name, kind: 'credit', text: `credit warning: Merton default probability ${(cr.pd * 100).toFixed(2)}%${cr.flag_up ? `, up ${cr.ratio6m.toFixed(1)} times in six months` : ''}` });
    if (o && o.rank >= 80) list.push({ id, name: a.name, kind: 'options', text: `options price unusually high volatility (IV rank ${Math.round(o.rank)})` });
    if (sent != null && sent < -0.3 && news.length >= 2) list.push({ id, name: a.name, kind: 'news', text: `${news.length} headlines in two weeks, mostly negative` });
    return { id, name: a.name, w: P.w[i], pd: cr ? cr.pd : null, dd: cr ? cr.dd : null, iv: o ? o.iv : null, rank: o ? o.rank : null, n: news.length, s: sent, head: news[0] || null };
  });
  return { rows, list };
}

// ---------------------------------------------------------------- decisions
// One list from every check. Priority: 1 act now under the rules, 2 review, 3 note.
export function decisions({ P, M, sig, model, kp, rc, opt, cone, al, maxW = 0.25 }) {
  const out = [];
  const add = (pri, area, who, text, link) => out.push({ pri, area, who, text, link });
  if (sig) for (const r of sig.rows) {
    if (r.v === 'Exit' || r.v === 'Trim') add(r.v === 'Exit' ? 1 : 2, 'Signals', r.name, `${r.v}: ${r.why.join('; ')}`, 'signals');
    else if (r.v === 'Watch') add(2, 'Signals', r.name, `Watch: ${r.why.join('; ')}`, 'signals');
    if (r.tax && /short-term until/.test(r.tax)) add(3, 'Tax', r.name, `Tax: ${r.tax}`, 'signals');
  }
  const capped = new Set(sig ? sig.rows.filter((r) => r.v === 'Trim' && r.why.some((x) => /cap/.test(x))).map((r) => r.name) : []);
  P.w.forEach((w, i) => { if (w > maxW && !capped.has(P.names[i])) add(2, 'Concentration', P.names[i], `${(w * 100).toFixed(0)}% of the portfolio, above the ${(maxW * 100).toFixed(0)}% limit`, 'risk'); });
  if (rc) P.w.forEach((w, i) => { if (rc.share[i] > Math.max(0.15, 1.5 * w)) add(2, 'Risk', P.names[i], `${(rc.share[i] * 100).toFixed(0)}% of the risk on ${(w * 100).toFixed(0)}% of the money`, 'risk'); });
  const eff = 1 / P.w.reduce((a, w) => a + w * w, 0);
  if (P.w.length > 1 && eff < 4) add(2, 'Concentration', 'Portfolio', `only ${eff.toFixed(1)} effective holdings (1 / sum of squared weights); fewer than 4 means a few names drive the result`, 'risk');
  if (model) for (const r of model.rows) {
    if (r.cov && r.q === 1) add(3, 'Model', r.name, `Algo model ranks it in the bottom fifth of the NIFTY 100 (rank ${(r.rank * 100).toFixed(0)}%, as of ${model.asof})`, 'outlook');
    if (r.cov && r.q === 5) add(3, 'Model', r.name, `Algo model ranks it in the top fifth of the NIFTY 100 (rank ${(r.rank * 100).toFixed(0)}%, as of ${model.asof})`, 'outlook');
  }
  if (kp && kp.p < 0.05) add(2, 'Risk', 'Portfolio', `VaR backtest failed: ${kp.x} losses beyond the 99% VaR in ${kp.n} days against ${kp.expected.toFixed(1)} expected; plain historical VaR understates risk here`, 'risk');
  if (M.cur < -0.1) add(2, 'Drawdown', 'Portfolio', `${(-M.cur * 100).toFixed(1)}% below its last peak today`, 'perf');
  if (M.alphaT != null && M.alphaT > 2) add(3, 'Performance', 'Portfolio', `alpha of ${(M.alpha * 100).toFixed(1)}% a year with t = ${M.alphaT.toFixed(1)}: unlikely to be luck alone`, 'perf');
  if (M.active != null && M.active < -0.02) add(3, 'Performance', 'Portfolio', `CAGR ${(Math.abs(M.active) * 100).toFixed(1)} points a year below NIFTY 50 over the window; an index fund would have done better`, 'perf');
  if (opt) {
    const mr = opt.sets['Minimum risk'], cur = opt.desc(P.w);
    if (mr.vol < cur.vol * 0.85) add(3, 'Optimiser', 'Portfolio', `the minimum-risk mix of the same holdings has ${(mr.vol * 100).toFixed(1)}% volatility against ${(cur.vol * 100).toFixed(1)}% now`, 'opt');
  }
  if (cone && cone.pDown20 > 0.1) add(2, 'Outlook', 'Portfolio', `${(cone.pDown20 * 100).toFixed(0)}% chance of a fall of 20% or more over the next year in the simulation`, 'outlook');
  if (al) for (const a of al.list) add(a.kind === 'credit' ? 1 : 2, 'Alerts', a.name, a.text, 'intel');
  out.sort((a, b) => a.pri - b.pri);
  return out;
}

// A short scorecard: each line compares the portfolio with a stated yardstick.
export function scorecard({ M, model, cone, P, sig }) {
  const eff = 1 / P.w.reduce((a, w) => a + w * w, 0);
  const g = (ok, mid) => (ok ? 'Good' : mid ? 'Fair' : 'Weak');
  const rows = [
    ['Return', g(M.active >= 0.01, M.active > -0.01), `CAGR ${(M.cagr * 100).toFixed(1)}% vs NIFTY 50 ${(M.bcagr * 100).toFixed(1)}%`],
    ['Risk-adjusted return', g(M.sharpe >= M.bsharpe + 0.1, M.sharpe > M.bsharpe - 0.1), `Sharpe ${M.sharpe.toFixed(2)} vs NIFTY 50 ${M.bsharpe.toFixed(2)}`],
    ['Downside', g(M.dnCap != null && M.dnCap < 0.9, M.dnCap != null && M.dnCap <= 1.05), `down-market capture ${M.dnCap == null ? '–' : (M.dnCap * 100).toFixed(0) + '%'}; worst fall ${(M.mdd * 100).toFixed(1)}%`],
    ['Diversification', g(eff >= 6, eff >= 4), `${eff.toFixed(1)} effective holdings of ${P.w.length}`],
  ];
  if (model && model.score != null) rows.push(['Algo model view', g(model.score >= 0.6, model.score >= 0.4), `weighted rank ${(model.score * 100).toFixed(0)}% on ${(model.coverage * 100).toFixed(0)}% of the money (as of ${model.asof})`]);
  if (cone) rows.push(['One-year outlook', g(cone.pLoss < 0.25, cone.pLoss < 0.4), `${(cone.pLoss * 100).toFixed(0)}% chance of a loss in the simulation`]);
  if (sig) { const ex = sig.rows.filter((r) => r.v === 'Exit').length; rows.push(['Rule signals', g(ex === 0, ex <= 1), `${sig.rows.filter((r) => r.v === 'Add' || r.v === 'Hold').length} add or hold, ${ex} exit`]); }
  return rows;
}
