// Collects every Portfolio Lab analysis for one portfolio into a single object.
// Used by the Decisions tab and by the PDF and LaTeX report writers.
import * as E from './pengine.js';
import { quote as liveQuote, timeLabel } from './live.js';
import { full, monthly } from './metrics.js';
import { modelView, outlook, scenarios, sectors, alerts, decisions, scorecard } from './panalysis.js';
import { computeSignals } from '../modules/plab_signals.js';
import { portLiq } from './pliq.js';
import { downside } from './downside.js';
import { scorePortfolio } from './pscore.js';

let memo = { key: null, p: null };

export function collect(P, L) {
  const key = JSON.stringify([P.ids, P.w, P.A.dates[0], P.A.dates[P.A.dates.length - 1], L.sig, L.cost, L.cap, L.value, L.liqPart]);
  if (memo.key === key) return memo.p;
  memo = { key, p: build(P, L) };
  memo.p.catch(() => { memo = { key: null, p: null }; });
  return memo.p;
}

async function build(P, L) {
  const D = P.A.dates, V = L.value || 1000000;
  const M = full(P.r, P.rb, D);
  const MB = full(P.rb, null, D);
  const per = P.ids.map((id, i) => { const a = P.M.byId.get(id); return { id, name: P.names[i], kind: a.kind, sector: a.sector, w: P.w[i], m: full(P.A.R[i], P.rb, D) }; });
  // contribution to the arithmetic annual return: weight x average daily return x 252 (daily rebalanced mix)
  per.forEach((x, i) => { x.contrib = P.w[i] * P.A.R[i].reduce((a, v) => a + v, 0) / P.r.length * 252; });
  const rc = E.riskContrib(P.A.R, P.w);
  per.forEach((x, i) => { x.risk = rc.share[i]; });
  const v99 = E.varAll(P.r, P.A.R, P.w, 0.99), v95 = E.varAll(P.r, P.A.R, P.w, 0.95);
  const win = Math.min(500, Math.max(120, P.r.length - 250));
  const kp = E.kupiec(P.r, win, Math.min(250, P.r.length - win));
  const corr = E.corrMatrix(P.A.R);
  const stress = await E.stress(P.ids, P.w, per.map((x) => x.m.beta));
  const vol = P.r.length >= 400 ? E.volModels(P.r, Math.min(250, Math.floor(P.r.length / 3))) : null;
  const opt = P.w.length >= 2 ? E.optimise(P.A.R, Math.max(L.cap || 0.4, 1 / P.w.length + 1e-9)) : null;
  const [sig, model, scen, al] = await Promise.all([computeSignals(P, L).catch(() => null), modelView(P), scenarios(P), alerts(P)]);
  const liq = await portLiq(P, V, (L.liqPart || 10) / 100, v99[0].v).catch(() => null);
  const cone = outlook(P);
  const sec = sectors(P);
  const mon = monthly(D, P.r), monB = new Map(monthly(D, P.rb));
  const yr = E.yearly(D, P.r), yrB = new Map(E.yearly(D, P.rb));
  const roll = P.r.length > 300 ? E.rolling(P.r, P.rb) : null;
  const dec = decisions({ P, M, sig, model, kp, rc, opt, cone, al, maxW: sig ? sig.o.maxW : 0.25 });
  if (liq) {
    for (const r of liq.rows) {
      if (r.kind !== 'stock') continue;
      if (r.days > 1) dec.push({ pri: 2, area: 'Liquidity', who: r.name, text: `needs ${r.days.toFixed(1)} days to sell at ${Math.round(liq.part * 100)}% of daily volume; estimated exit cost ${(r.cost * 100).toFixed(2)}%`, link: 'liq' });
      else if (r.score < 20) dec.push({ pri: 3, area: 'Liquidity', who: r.name, text: `liquidity grade E (score ${Math.round(r.score)} of 100): thinly traded compared with other NIFTY 500 stocks, so spreads and price impact are higher`, link: 'liq' });
    }
    dec.sort((a, b) => a.pri - b.pri);
  }
  const card = scorecard({ M, model, cone, P, sig });
  const eff = 1 / P.w.reduce((a, w) => a + w * w, 0);
  const sig1 = P.A.R.map((x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length) * Math.sqrt(252));
  const divRatio = P.w.reduce((a, w, i) => a + w * sig1[i], 0) / rc.vol;
  const down = downside(P);
  // during market hours the last day is today's delayed price, not a close
  const metaE = await E.meta(), nq = liveQuote('NIFTY50');
  const liveAt = metaE.liveDay && D[D.length - 1] === metaE.liveDay && nq ? timeLabel(nq.ts, 'in') : null;
  const R = {
    date: D[D.length - 1], liveAt, start: D[0], days: P.r.length, value: V, window: L.from,
    P, M, MB, per, rc, v99, v95, kp, corr, stress, vol, opt, sig, model, scen, al, cone, sec, mon, monB, yr, yrB, roll, dec, card, eff, divRatio, liq,
    growth: E.growth(P.r), growthB: E.growth(P.rb), down,
  };
  R.score = scorePortfolio(R);
  return R;
}
