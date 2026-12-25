// Signal backtest for a Portfolio Lab portfolio: start with today's holdings as they stood N trading days ago and follow
// three plans to today: (1) hold everything, (2) the FinZoid automated trading system, (3) technical-analysis rules.
// Every decision uses only data up to that day's close and is carried out at the NEXT day's close, with Indian charges.
// The automated system combines the Algo Trader's machine-learning rank (published 5 trading days late, so the newest
// days reuse the latest published rank), news sentiment for the stock and the market, the stock's trend, a volatility
// check, the market regime (NIFTY 50 against its 200-day average) and a stop-loss of 3 ATRs below the entry price.
import { load } from './data.js';
import * as T from './ta.js';
import { judge, barsFor, SETS } from '../modules/plab_signals.js';

export const COST = 0.0017;      // per side, as in the Algo Trader: STT, stamp duty, fees, GST and slippage
const RF_D = 0.065 / 252;        // idle cash earns about a liquid-fund rate
const MINTRADE = 0.1;            // skip exposure changes smaller than 10% of the holding

const sd = (a) => { if (a.length < 2) return null; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const day = (s) => s.slice(0, 10);

// news: per-day market tone and, per stock, the headlines tagged to it
function newsIndex(news) {
  const tone = new Map((news && news.daily) || []);
  const by = new Map();
  for (const it of (news && news.items) || []) {
    if (it.s == null || !(it.cos || []).length || it.cos.length > 2) continue;
    for (const t of it.cos) { if (!by.has(t)) by.set(t, []); by.get(t).push({ d: day(it.time), s: it.s }); }
  }
  const tdays = [...tone.keys()].sort();
  return {
    from: tdays[0] || null,
    market(d) { const k = tdays.filter((x) => x <= d).slice(-5); return k.length ? k.reduce((a, x) => a + tone.get(x)[0], 0) / k.length : null; },
    stock(t, d) {
      const a = by.get(t); if (!a) return { avg: null, bad: false, n: 0 };
      const d5 = new Date(Date.parse(d) - 5 * 864e5).toISOString().slice(0, 10), d3 = new Date(Date.parse(d) - 3 * 864e5).toISOString().slice(0, 10);
      const w = a.filter((x) => x.d > d5 && x.d <= d), neg = w.filter((x) => x.d > d3 && x.s < -0.5).length;
      const avg = w.length ? w.reduce((s, x) => s + x.s, 0) / w.length : null;
      return { avg, n: w.length, bad: neg >= 2 && avg != null && avg < -0.3 };
    },
  };
}

// rank history of the machine-learning model: the rank for a day is the latest published rank on or before it
function rankIndex(H) {
  if (!H) return { get: () => null, asof: null };
  const D = H.dates;
  return {
    asof: H.asof,
    get(t, d) {
      const r = H.rows[t]; if (!r) return null;
      let lo = 0, hi = D.length - 1, k = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (D[m] <= d) { k = m; lo = m + 1; } else hi = m - 1; }
      for (let j = k; j >= 0 && j > k - 10; j--) if (r[j] != null) return r[j] / 100;
      return null;
    },
  };
}

/**
 * P: Portfolio Lab data; L: lab settings (value, cost, sig); N: horizon in trading days; ta: 'trend' or 'swing'.
 * Holdings are sized as today: shares = (weight x value) / today's price, so "hold" is what those shares really did.
 */
export async function signalBacktest(P, L, N, ta = 'trend') {
  const V = L.value || 1000000, o = { stop: 0.15, maxW: 0.25, ...(L.sig || {}) };
  const [news, hist, nifty] = await Promise.all([load('news').catch(() => null), load('insights/algo/score_hist').catch(() => null), barsFor('NIFTY50')]);
  const NX = newsIndex(news), RK = rankIndex(hist);
  const n200 = T.sma(nifty.c, 200), nIdx = new Map(nifty.D.map((d, i) => [d, i]));
  const dates = P.A.dates.slice(-(N + 1));
  if (dates.length < 2) return null;
  const d0 = dates[0];
  const plans = { hold: { name: 'Hold everything' }, auto: { name: 'Automated trading system' }, tech: { name: `Technical analysis (${SETS[ta].name.toLowerCase()})` } };
  for (const k of Object.keys(plans)) Object.assign(plans[k], { eq: new Array(dates.length).fill(0), charges: 0, trades: 0, log: [] });
  const per = [];
  for (let k = 0; k < P.ids.length; k++) {
    const id = P.ids[k], name = P.M.byId.get(id)?.name || id;
    let B;
    try { B = await barsFor(id); } catch (e) { B = null; }
    if (!B) continue;
    const idx = new Map(B.D.map((d, i) => [d, i]));
    const at = (d) => { let i = idx.get(d); if (i == null) { i = B.D.findIndex((x) => x > d) - 1; if (i < 0) i = B.D.length - 1; } return i; };
    const pxT = B.c[B.c.length - 1], qty = (P.w[k] * V) / pxT;
    const ind = { s50: T.sma(B.c, 50), s200: T.sma(B.c, 200), rsi: T.rsi(B.c, 14), bb: T.bollinger(B.c), ch: B.ohlc ? T.chandelier(B.h, B.l, B.c) : null, atr: B.ohlc ? T.atr(B.h, B.l, B.c, 14) : null };
    const isFund = id.startsWith('MF:'), isUS = id.startsWith('US:');
    const cost = (L.cost && L.cost[id] && L.cost[id].p) || null;
    const row = { id, name, start: qty * B.c[at(d0)], hold: 0, auto: 0, tech: 0, last: {} };
    // the decision functions: each returns a target exposure (share of this holding's money kept in the stock) and a reason
    const techAt = (i, cur) => {
      const n = i, px = B.c[n], s50 = ind.s50[n], s200 = ind.s200[n];
      const trend = s200 == null ? 'mixed' : px > s50 && s50 > s200 ? 'up' : px < s50 && s50 < s200 ? 'down' : 'mixed';
      const a = { px, cost, trend, s50, s200, rsi: ind.rsi[n], pb: ind.bb.pctB[n], ch: ind.ch ? ind.ch[n] : null, r6: n > 126 ? px / B.c[n - 126] - 1 : 0, w: P.w[k], rc: null, volRatio: null, credit: null, news: null, newsN: 0, ivRank: null };
      const j = judge(ta, a, o);
      const e = j.v === 'Exit' ? 0 : j.v === 'Trim' ? Math.min(cur, 0.5) : j.v === 'Add' ? 1 : cur;
      return { e, v: j.v, why: j.why.join('; ') || (trend === 'mixed' ? 'mixed trend: no rule triggered' : 'no rule triggered') };
    };
    const st = { entry: null, base: 1 };
    const autoAt = (i, d, cur) => {
      const px = B.c[i], s50 = ind.s50[i], s200 = ind.s200[i];
      const why = [];
      let score = 0;
      const rk = isFund || isUS ? null : RK.get(id, d);
      if (rk != null) { score += (rk - 0.5) * 4; why.push(`model rank ${Math.round(rk * 100)}%`); }
      if (s200 != null) { if (px > s50 && s50 > s200) { score += 1; why.push('uptrend'); } else if (px < s50 && s50 < s200) { score -= 1; why.push('downtrend'); } }
      const nw = isFund || isUS ? { avg: null, bad: false, n: 0 } : NX.stock(id, d);
      if (nw.bad) { score -= 3; why.push('negative news'); } else if (nw.avg != null && nw.n >= 2) { score += nw.avg * 2; why.push(`news tone ${nw.avg.toFixed(2)}`); }
      const mt = NX.market(d);
      if (mt != null && mt < -0.2) { score -= 0.5; why.push('market news negative'); }
      // stop-loss: 3 ATRs below the entry price
      if (st.entry == null) st.entry = px;
      const stop = ind.atr && ind.atr[i] != null ? st.entry - 3 * ind.atr[i] : null;
      if (score >= 0.5) st.base = 1; else if (score <= -1.5) st.base = 0;
      if (stop != null && px < stop && st.base > 0) { st.base = 0; why.push('stop-loss hit'); }
      // risk scaling: market regime and the stock's own volatility
      let scale = 1;
      const ni = nIdx.get(d);
      if (ni != null && n200[ni] != null && nifty.c[ni] < n200[ni]) { scale *= 0.5; why.push('NIFTY below its 200-day average'); }
      if (!isFund && i > 260) {
        const r = []; for (let j = i - 251; j <= i; j++) r.push(Math.log(B.c[j] / B.c[j - 1]));
        const vr = sd(r.slice(-21)) / sd(r);
        if (vr > 1.5) { scale *= 0.5; why.push(`volatility ${vr.toFixed(1)} times normal`); }
      }
      const e = st.base * scale;
      const v = e === 0 ? 'Sell' : e > cur + 1e-9 ? 'Buy' : e < cur - 1e-9 ? 'Reduce' : 'Hold';
      if (rk == null && !isFund && !isUS) why.push('not in the model\'s NIFTY 100 list');
      return { e, v, why: why.join('; ') || 'no signal' };
    };
    // run each plan
    for (const plan of ['hold', 'auto', 'tech']) {
      let sh = qty, cash = 0, cur = 1, pend = null;
      st.entry = null; st.base = 1;
      const pl = plans[plan];
      for (let t = 0; t < dates.length; t++) {
        const i = at(dates[t]), px = B.c[i];
        if (t > 0) cash *= 1 + RF_D;
        // carry out yesterday's decision at today's close
        if (pend && Math.abs(pend.e - cur) >= MINTRADE - 1e-9) {
          const tot = sh * px + cash, want = pend.e * tot, dv = want - sh * px;
          const fee = isFund ? 0 : Math.abs(dv) * COST;
          sh += dv / px; cash -= dv + fee; pl.charges += fee; pl.trades++;
          pl.log.push({ d: dates[t], id, name, act: dv > 0 ? 'Buy' : 'Sell', value: Math.abs(dv), px, why: pend.why });
          cur = pend.e;
          if (plan === 'auto' && dv > 0) st.entry = px;
        }
        pend = null;
        pl.eq[t] += sh * px + cash;
        if (plan !== 'hold') {
          const dec = plan === 'auto' ? autoAt(i, dates[t], cur) : techAt(i, cur);
          if (t < dates.length - 1) pend = dec;
          else row.last[plan] = dec; // today's reading, for the next session
        }
      }
      row[plan] = sh * B.c[at(dates[dates.length - 1])] + cash;
    }
    row.hasModel = !isFund && !isUS && hist && hist.rows[id] != null;
    per.push(row);
  }
  const start = per.reduce((a, r) => a + r.start, 0);
  for (const pl of Object.values(plans)) { pl.end = pl.eq[pl.eq.length - 1]; pl.pnl = pl.end - start; pl.ret = pl.pnl / start; pl.log.sort((a, b) => (a.d < b.d ? -1 : 1)); }
  return { dates, start, plans, per, N: dates.length - 1, modelAsof: RK.asof, newsFrom: NX.from, ta };
}
