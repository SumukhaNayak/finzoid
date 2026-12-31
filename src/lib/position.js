// One stock, and optionally one open position in it: everything a holder needs to decide what to do next.
// Breakeven after charges and margin (MTF) interest, the odds of reaching it within a few days from the stock's own
// past, tomorrow's likely range, a reading of where trend, flows, futures, news and the market point, with the record
// of that reading on the stock's own history, the link with NIFTY 50, risk, levels, dividends and news.
// Used by Stocks → Analysis (position panel) and by the position report (report_pos.js). Readings, not advice.
import * as T from './ta.js';
import { charges } from '../modules/paper.js';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const quant = (a, p) => { const s = a.filter((x) => isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const k = (s.length - 1) * p, i = Math.floor(k); return s[i] + (s[Math.min(s.length - 1, i + 1)] - s[i]) * (k - i); };
const sd = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, v) => x + (v - m) ** 2, 0) / (a.length - 1)) : null; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sd8 = (d) => (d ? `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}` : '–');
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
// standard normal distribution function (Abramowitz and Stegun 7.1.26, error below 1.5e-7)
export function Phi(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } return saa && sbb ? sab / Math.sqrt(saa * sbb) : null; };

// news sectors in news.json, matched from the NSE industry of the stock
const NEWS_SECTOR = { 'Oil Gas & Consumable Fuels': 'Energy', Power: 'Energy', 'Automobile and Auto Components': 'Auto', 'Fast Moving Consumer Goods': 'FMCG', 'Metals & Mining': 'Metals', 'Information Technology': 'IT', Healthcare: 'Pharma', Realty: 'Realty' };

// ------------------------------------------------------------------ position money
// Breakeven price: the sale price at which the money received after selling charges pays back the purchase,
// the buying charges and the margin interest up to that day.
function econ(pos, px, today) {
  if (!pos || !(pos.q > 0) || !(pos.avg > 0)) return null;
  const q = pos.q, cost = q * pos.avg, cb = charges('in', 'buy', cost, q).total;
  const mtf = !!pos.mtf, own = mtf ? Math.min(1, Math.max(0.05, pos.own ?? 0.5)) : 1, rate = mtf ? (pos.rate ?? 0.1499) : 0;
  const funded = cost * (1 - own), perDay = (funded * rate) / 365;
  const held = pos.buyDate ? Math.max(0, daysBetween(pos.buyDate, today)) : 0;
  const intSoFar = perDay * held;
  const be = (extraCal) => {
    const need = cost + cb + perDay * (held + extraCal);
    let P = need / q;
    for (let k = 0; k < 5; k++) P = (need + charges('in', 'sell', q * P, q).total) / q;
    return P;
  };
  const value = q * px, sellNow = charges('in', 'sell', value, q).total;
  const netNow = value - sellNow - cost - cb - intSoFar;
  const ownMoney = cost * own + cb;
  // trading day k after today is about 1.4 calendar days per trading day (weekends)
  const beAt = (k) => be(Math.round(k * 1.4));
  const atPrice = (P, k = 0) => q * P - charges('in', 'sell', q * P, q).total - cost - cb - perDay * (held + Math.round(k * 1.4));
  return { q, avg: pos.avg, cost, cb, mtf, own, rate, funded, perDay, held, intSoFar, value, sellNow, gross: q * (px - pos.avg), netNow, ownMoney, be0: be(0), beAt, atPrice, buyDate: pos.buyDate || null,
    // price at which the loss uses up half, or all, of the money put in
    halfOwn: (cost + cb - 0.5 * ownMoney) / q, allOwn: (cost + cb - ownMoney) / q };
}

// For each past start s, did a high reach c[s] × (1 + up(k)) on some day k ≤ N, and did a low reach c[s] × (1 − dn) first?
function touch(B, from, N, upAt, dn) {
  let n = 0, hit = 0, fellFirst = 0; const days = [];
  for (let s = from; s + N < B.c.length; s++) {
    n++;
    const e = B.c[s]; let fell = false;
    for (let k = 1; k <= N; k++) {
      if (!fell && B.l[s + k] <= e * (1 - dn)) fell = true;
      if (B.h[s + k] >= e * (1 + upAt(k))) { hit++; days.push(k); if (fell) fellFirst++; break; }
    }
  }
  return { n, hit: n ? hit / n : null, med: median(days), fellFirst: n ? fellFirst / n : null };
}
function fallOdds(B, from, N, dn) {
  let n = 0, f = 0;
  for (let s = from; s + N < B.c.length; s++) { n++; for (let k = 1; k <= N; k++) if (B.l[s + k] <= B.c[s] * (1 - dn)) { f++; break; } }
  return n ? f / n : null;
}

// price-based readings that can be worked out for every past day, so their record can be measured
function priceScore(B, N, nMap, i, ind) {
  const { s20, s50, s200, rsi, v20 } = ind, c = B.c[i];
  const out = {};
  if (s200[i] != null) { const k = (c > s20[i]) + (c > s50[i]) + (c > s200[i]); out.trend = k === 3 ? 1 : k === 0 ? -1 : 0; }
  if (i >= 5) { const r5 = c / B.c[i - 5] - 1; out.mom = r5 > 0.02 ? 1 : r5 < -0.02 ? -1 : 0; }
  if (rsi[i] != null) out.rsi = rsi[i] >= 70 ? -1 : rsi[i] <= 30 ? 1 : 0;
  const j = nMap.get(B.D[i]), j20 = nMap.get(B.D[i - 20]);
  if (i >= 20 && j != null && j20 != null) { const rel = (c / B.c[i - 20] - 1) - (N.c[j] / N.c[j20] - 1); out.rel = rel > 0.03 ? 1 : rel < -0.03 ? -1 : 0; }
  if (B.v && v20[i - 1] && B.v[i]) { const vr = B.v[i] / v20[i - 1], ch = c / B.c[i - 1] - 1; out.vol = vr >= 1.5 ? (ch > 0 ? 1 : ch < 0 ? -1 : 0) : 0; }
  if (j != null && ind.n50[j] != null && j >= 20) { const up = N.c[j] > ind.n50[j], r20 = N.c[j] / N.c[j - 20] - 1; out.mkt = up && r20 > 0 ? 1 : !up && r20 < 0 ? -1 : 0; }
  return out;
}

export function analysePosition(X, pos) {
  const { B, N, u, f, deliv, news, iv, fut, scores, liq, divs } = X;
  const today = X.today, n = B.c.length - 1, px = B.c[n], d1 = px / B.c[n - 1] - 1;
  const R = { id: X.id, name: X.name, sector: u.s || '', ind: f ? f.ind : null, date: B.D[n], live: B.live || null, px, d1, today };
  R.E = econ(pos, px, today);
  const rets = B.c.slice(1).map((v, i) => v / B.c[i] - 1);
  const look = Math.min(750, B.c.length - 61); // the last three years (or all the history there is)
  const from = Math.max(1, B.c.length - 1 - look);
  R.histFrom = B.D[from]; R.histN = B.c.length - 1 - from;

  // ---------------- volatility: recent (EWMA, lambda 0.94), 20-day, and priced in options
  let v = 0; const r2 = rets.slice(-500); v = r2.slice(0, 20).reduce((a, x) => a + x * x, 0) / 20; for (const x of r2) v = 0.94 * v + 0.06 * x * x;
  R.volD = Math.sqrt(v); R.volA = R.volD * Math.sqrt(252);
  R.rv20 = sd(rets.slice(-20)) * Math.sqrt(252);
  R.iv = iv && iv.iv ? { iv: iv.iv / 100, rank: iv.rank, rv20: iv.rv20 != null ? iv.rv20 / 100 : null, term: iv.term || [] } : null;
  const sigA = R.iv ? R.iv.iv : R.volA; // for the formula estimate, options volatility when there is one
  R.sigSrc = R.iv ? 'options' : 'recent prices';

  // ---------------- breakeven odds (with a position) or plain move odds (without)
  const HZ = [1, 2, 3, 5, 10, 20, 40, 60];
  if (R.E) {
    const E = R.E;
    R.need0 = E.be0 / px - 1;
    R.odds = HZ.map((H) => {
      const t = touch(B, from, H, (k) => E.beAt(k) / px - 1, 0.05);
      const need = E.beAt(H) / px - 1;
      const formula = need <= 0 ? 1 : Math.min(1, 2 * (1 - Phi(Math.log(1 + need) / (sigA * Math.sqrt(H / 252)))));
      return { H, be: E.beAt(H), need, hist: t.hit, med: t.med, formula, fall5: fallOdds(B, from, H, 0.05), fall10: fallOdds(B, from, H, 0.10), n: t.n };
    });
  }
  R.moves = [0.02, 0.05, 0.10].map((m) => ({ m, rows: [1, 3, 5, 10, 20].map((H) => ({ H, up: touch(B, from, H, () => m, 1).hit, dn: fallOdds(B, from, H, m) })) }));

  // ---------------- tomorrow
  const recent = rets.slice(-look);
  const upAll = recent.filter((x) => x > 0).length / recent.length;
  const bucket = (x) => (x >= 0.02 ? 'up2' : x <= -0.02 ? 'dn2' : 'flat');
  const bT = bucket(d1), after = [];
  for (let i = from; i < n; i++) if (bucket(B.c[i] / B.c[i - 1] - 1) === bT) after.push(B.c[i + 1] / B.c[i] - 1);
  R.tom = {
    upAll, nAll: recent.length, meanAll: mean(recent),
    bucket: bT, nAfter: after.length, upAfter: after.length ? after.filter((x) => x > 0).length / after.length : null, meanAfter: mean(after),
    lo68: px * Math.exp(-R.volD), hi68: px * Math.exp(R.volD), lo95: px * Math.exp(-1.96 * R.volD), hi95: px * Math.exp(1.96 * R.volD),
    ivD: R.iv ? R.iv.iv / Math.sqrt(252) : null,
  };

  // ---------------- link with NIFTY 50
  const nMap = new Map(N.D.map((d, i) => [d, i]));
  const pairs = [];
  for (let i = 1; i <= n; i++) { const j = nMap.get(B.D[i]); const j0 = nMap.get(B.D[i - 1]); if (j != null && j0 != null) pairs.push({ d: B.D[i], s: B.c[i] / B.c[i - 1] - 1, m: N.c[j] / N.c[j0] - 1 }); }
  const win = (k) => pairs.slice(-k);
  const beta = (P) => { const mm = mean(P.map((x) => x.m)), ms = mean(P.map((x) => x.s)); let c = 0, vv = 0; for (const x of P) { c += (x.s - ms) * (x.m - mm); vv += (x.m - mm) ** 2; } return vv ? c / vv : null; };
  const y1 = win(250);
  const upM = y1.filter((x) => x.m > 0), dnM = y1.filter((x) => x.m < 0);
  R.mkt = {
    c60: corr(win(60).map((x) => x.s), win(60).map((x) => x.m)), c250: corr(y1.map((x) => x.s), y1.map((x) => x.m)), c500: corr(win(500).map((x) => x.s), win(500).map((x) => x.m)),
    beta: beta(y1), beta60: beta(win(60)), n: y1.length,
    upWith: upM.length ? upM.filter((x) => x.s > 0).length / upM.length : null, dnWith: dnM.length ? dnM.filter((x) => x.s < 0).length / dnM.length : null,
    avgOnUp: mean(upM.map((x) => x.s)), avgOnDn: mean(dnM.map((x) => x.s)), nUp: upM.length, nDn: dnM.length,
  };
  R.mkt.r2 = R.mkt.c250 != null ? R.mkt.c250 ** 2 : null;
  // rolling 60-day correlation over the last two years, for the chart
  const rc = [], rcD = [];
  for (let k = Math.max(60, pairs.length - 500); k <= pairs.length; k += 5) { const P = pairs.slice(k - 60, k); rc.push(corr(P.map((x) => x.s), P.map((x) => x.m))); rcD.push(P[P.length - 1].d); }
  R.mkt.roll = { d: rcD, c: rc };
  // relative performance
  const perf = (k) => { if (n - k < 0) return null; const j = nMap.get(B.D[n]), j0 = nMap.get(B.D[n - k]); return { k, s: px / B.c[n - k] - 1, m: j != null && j0 != null ? N.c[j] / N.c[j0] - 1 : null }; };
  R.rel = [[5, '1 week'], [21, '1 month'], [63, '3 months'], [126, '6 months'], [252, '1 year']].map(([k, l]) => ({ l, ...perf(k) })).filter((x) => x.s != null);
  // growth of Rs 100 over the last year, stock against NIFTY 50
  const g0 = Math.max(0, n - 252), jn0 = nMap.get(B.D[g0]);
  R.growth = { d: B.D.slice(g0), s: B.c.slice(g0).map((x) => (100 * x) / B.c[g0]), m: B.D.slice(g0).map((d) => { const j = nMap.get(d); return j != null && jn0 != null ? (100 * N.c[j]) / N.c[jn0] : null; }) };

  // ---------------- risk
  const r500 = rets.slice(-500);
  const r5 = []; for (let i = Math.max(5, B.c.length - 500); i < B.c.length; i++) r5.push(B.c[i] / B.c[i - 5] - 1);
  R.risk = { var95: -quant(r500, 0.05), var99: -quant(r500, 0.01), var95w: -quant(r5, 0.05), var99w: -quant(r5, 0.01), n: r500.length };
  const yr = B.c.slice(-252), hiY = Math.max(...B.h.slice(-252)), loY = Math.min(...B.l.slice(-252));
  let peak = yr[0], mdd = 0; for (const x of yr) { peak = Math.max(peak, x); mdd = Math.min(mdd, x / peak - 1); }
  R.risk.mdd1y = mdd; R.risk.hiY = hiY; R.risk.loY = loY; R.risk.fromHi = px / hiY - 1; R.risk.fromLo = px / loY - 1;
  R.risk.worst = pairs.slice(-252).slice().sort((a, b) => a.s - b.s).slice(0, 5);
  R.risk.best = pairs.slice(-252).slice().sort((a, b) => b.s - a.s).slice(0, 3);

  // ---------------- outcome after H trading days, from the stock's own past (all starts in the window)
  R.outcome = [3, 5, 10, 20].map((H) => {
    const out = []; for (let s = from; s + H < B.c.length; s++) out.push(B.c[s + H] / B.c[s] - 1);
    const qs = [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => quant(out, p));
    return { H, n: out.length, qs, up: out.filter((x) => x > 0).length / out.length, avg: mean(out), beHit: R.E ? out.filter((x) => px * (1 + x) >= R.E.beAt(H)).length / out.length : null };
  });

  // ---------------- levels and technicals
  const s20 = T.sma(B.c, 20), s50 = T.sma(B.c, 50), s200 = T.sma(B.c, 200), rsi = T.rsi(B.c, 14), atr = T.atr(B.h, B.l, B.c, 14), mac = T.macd(B.c);
  const v20 = B.v ? T.sma(B.v.map((x) => x || 0), 20) : [];
  const n50 = T.sma(N.c, 50);
  R.ta = { s20: s20[n], s50: s50[n], s200: s200[n], rsi: rsi[n], atr: atr[n], atrP: atr[n] / px, macd: mac && mac.hist ? mac.hist[n] : null, vr: B.v && v20[n - 1] ? B.v[n] / v20[n - 1] : null };
  const H = B.h[n], L = B.l[n], C = B.c[n], P = (H + L + C) / 3;
  const hi20 = Math.max(...B.h.slice(-20)), lo20 = Math.min(...B.l.slice(-20));
  R.levels = [['52-week high', hiY], ['20-day high', hi20], ['Pivot R2', P + (H - L)], ['Pivot R1', 2 * P - L], ['Pivot', P], ['Pivot S1', 2 * P - H], ['Pivot S2', P - (H - L)], ['20-day low', lo20], ['52-week low', loY],
    ['20-day average', s20[n]], ['50-day average', s50[n]], ['200-day average', s200[n]], ...(R.E ? [['Your breakeven today', R.E.be0], ['Your buy price', R.E.avg]] : [])]
    .filter((x) => x[1] != null && isFinite(x[1])).map(([l, v2]) => ({ l, v: v2, d: v2 / px - 1 })).sort((a, b) => b.v - a.v);

  // ---------------- flows: delivery, volume, futures
  const dv = deliv && deliv.rows ? deliv.rows[X.id] : null;
  if (dv) {
    const pxm = new Map(B.D.map((d, i) => [d, i]));
    const pts = deliv.dates.map((d, k) => { const i = pxm.get(d); return { d, p: dv[k], ch: i ? B.c[i] / B.c[i - 1] - 1 : null }; }).filter((x) => x.p != null);
    const last = pts[pts.length - 1], avg20 = mean(pts.slice(-21, -1).map((x) => x.p)), r20 = pts.slice(-20);
    R.deliv = { last, avg20, upD: mean(r20.filter((x) => x.ch > 0).map((x) => x.p)), dnD: mean(r20.filter((x) => x.ch < 0).map((x) => x.p)), pts };
  }
  if (B.v) {
    let upV = 0, dnV = 0; const clv = [];
    for (let i = B.c.length - 20; i < B.c.length; i++) { const ch = B.c[i] - B.c[i - 1]; if (ch > 0) upV += B.v[i] || 0; else if (ch < 0) dnV += B.v[i] || 0; const rg = B.h[i] - B.l[i]; if (rg > 0) clv.push(((B.c[i] - B.l[i]) - (B.h[i] - B.c[i])) / rg); }
    R.press = { ratio: dnV ? upV / dnV : null, clv: mean(clv) };
  }
  if (fut && fut.length > 3) {
    const rows = fut.slice(-11).map((x) => ({ d: x[0], spot: x[1], f: x[3], oi: (x[5] || 0) + (x[10] || 0) + (x[15] || 0), exp: x[2], lot: x[17] }));
    const out = rows.slice(1).map((x, k) => { const p0 = rows[k], dp = x.f / p0.f - 1, doi = p0.oi ? x.oi / p0.oi - 1 : 0;
      return { ...x, dp, doi, lab: Math.abs(doi) < 0.005 ? 'Little change' : dp >= 0 && doi > 0 ? 'Long build-up' : dp < 0 && doi > 0 ? 'Short build-up' : dp >= 0 ? 'Short covering' : 'Long unwinding' }; }).reverse();
    const l = out[0];
    R.fo = { out: out.slice(0, 6), l, basis: l.spot ? l.f / l.spot - 1 : null, oi5: rows.length > 5 ? rows[rows.length - 1].oi / rows[rows.length - 6].oi - 1 : null, p5: rows.length > 5 ? rows[rows.length - 1].f / rows[rows.length - 6].f - 1 : null };
  }
  if (liq) R.liq = { adv: liq.adv, medv: liq.medv, sharesDay: liq.adv && px ? (liq.adv * 1e7) / px : null };

  // ---------------- news: the stock, its sector, the whole market
  const cut = (d) => new Date(Date.parse(today + 'T00:00:00Z') - d * 864e5).toISOString().slice(0, 10);
  const nameKey = (() => {
    const generic = /^(ltd|limited|india|industries|industry|company|co|corporation|corp|the|and|of|enterprises)$/i;
    const w = String(X.name || '').replace(/\(.*?\)/g, ' ').replace(/[^A-Za-z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean);
    while (w.length && /^the$/i.test(w[0])) w.shift();
    if (w.length >= 2 && !generic.test(w[1])) return w.slice(0, 2).join(' ');
    return w[0] && w[0].length >= 4 && !generic.test(w[0]) ? w[0] : null;
  })();
  const nameRe = nameKey ? new RegExp('\\b' + nameKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '\\b', 'i') : null;
  const idRe = new RegExp('\\b' + X.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
  const items = (news && news.items ? news.items : []).filter((x) => String(x.time).slice(0, 10) >= cut(30) && ((x.cos || []).includes(X.id) || (nameRe && nameRe.test(x.title)) || idRe.test(x.title)))
    .sort((a, b) => (b.time > a.time ? 1 : -1));
  const wk = items.filter((x) => String(x.time).slice(0, 10) >= cut(7));
  R.news = { items: items.slice(0, 12), n30: items.length, n7: wk.length, tone7: wk.length ? mean(wk.map((x) => +x.s || 0)) : null, tone30: items.length ? mean(items.map((x) => +x.s || 0)) : null, built: news ? news.built : null };
  const secName = NEWS_SECTOR[u.s] || null;
  const secRow = secName && news && news.sectors ? news.sectors.find((x) => x[0] === secName) : null;
  R.news.sector = secRow ? { name: secRow[0], tone: secRow[1], n: secRow[2] } : null;
  const daily = news && news.daily ? news.daily : [];
  const d3 = daily.slice(-3);
  R.news.market = d3.length ? { tone: mean(d3.map((x) => x[1])), n: d3.reduce((a, x) => a + x[2], 0), from: d3[0][0], to: d3[d3.length - 1][0] } : null;
  // how well the day's market news tone has matched the next day's NIFTY move
  const tn = daily.filter((x) => x[4] != null && x[2] >= 10);
  R.news.check = tn.length >= 30 ? { n: tn.length, corr: corr(tn.map((x) => x[1]), tn.map((x) => x[4])), upWhenPos: (() => { const a = tn.filter((x) => x[1] > 0); return a.length ? a.filter((x) => x[4] > 0).length / a.length : null; })(), upWhenNeg: (() => { const a = tn.filter((x) => x[1] <= 0); return a.length ? a.filter((x) => x[4] > 0).length / a.length : null; })() } : null;

  // ---------------- dividends and results
  R.divs = (divs || []).slice(-6).reverse();
  R.nextEx = f && f.div_d && f.div_d >= today ? { d: f.div_d, amt: f.div || null } : null;
  R.lastEx = f && f.div_d && f.div_d < today ? { d: f.div_d, amt: f.div || null } : null;
  R.results = f && f.res ? { d: f.res, est: !!f.res_est, days: daysBetween(today, f.res) } : null;
  R.f = f || null;
  R.model = scores && scores.rows && scores.rows[X.id] ? { rank: scores.rows[X.id][1], asof: scores.asof, delay: scores.delay } : null;

  // ---------------- where the readings point
  const ind = { s20, s50, s200, rsi, v20, n50 };
  const ps = priceScore(B, N, nMap, n, ind);
  const F = [];
  const add = (key, name, sc, txt) => F.push({ key, name, s: sc, txt });
  if (ps.trend != null) add('trend', 'Trend', ps.trend, `Price is ${[px > s20[n], px > s50[n], px > s200[n]].filter(Boolean).length === 3 ? 'above all three' : [px > s20[n], px > s50[n], px > s200[n]].some(Boolean) ? `above ${[px > s20[n], px > s50[n], px > s200[n]].filter(Boolean).length}` : 'below all three'} of its 20, 50 and 200-day averages (Rs ${s20[n].toFixed(1)}, ${s50[n].toFixed(1)}, ${s200[n].toFixed(1)}).`);
  if (ps.mom != null) add('mom', 'Last 5 days', ps.mom, `The price ${px >= B.c[n - 5] ? 'rose' : 'fell'} ${(Math.abs(px / B.c[n - 5] - 1) * 100).toFixed(1)}% over the last five sessions.`);
  if (ps.rsi != null) add('rsi', 'RSI (14 days)', ps.rsi, `RSI is ${rsi[n].toFixed(0)}. ${rsi[n] >= 70 ? 'Above 70 the stock is stretched and often pauses or slips back.' : rsi[n] <= 30 ? 'Below 30 the stock is oversold and often bounces.' : 'Between 30 and 70 it says little either way.'}`);
  if (ps.rel != null) { const jn = nMap.get(B.D[n]), jn20 = nMap.get(B.D[n - 20]); const rel = (px / B.c[n - 20] - 1) - (N.c[jn] / N.c[jn20] - 1); add('rel', 'Against NIFTY, 20 days', ps.rel, `Over 20 sessions the stock did ${isFinite(rel) ? (Math.abs(rel) * 100).toFixed(1) + ' points ' + (rel >= 0 ? 'better' : 'worse') : 'about the same'} than the NIFTY 50.`); }
  if (ps.vol != null) add('vol', 'Volume, last session', ps.vol, R.ta.vr != null ? `Volume was ${R.ta.vr.toFixed(1)} times its 20-day average while the price ${d1 >= 0 ? 'rose' : 'fell'} ${(Math.abs(d1) * 100).toFixed(1)}%.${R.ta.vr >= 1.5 ? ` Heavy volume on a ${d1 >= 0 ? 'rise' : 'fall'} shows strong ${d1 >= 0 ? 'buying' : 'selling'}.` : ' Volume was not unusual.'}` : 'No volume figure.');
  if (ps.mkt != null) { const j = N.c.length - 1; add('mkt', 'Market (NIFTY 50)', ps.mkt, `NIFTY 50 is ${N.c[j] > n50[j] ? 'above' : 'below'} its 50-day average and ${N.c[j] >= N.c[j - 20] ? 'up' : 'down'} ${(Math.abs(N.c[j] / N.c[j - 20] - 1) * 100).toFixed(1)}% over 20 sessions.`); }
  if (R.deliv && R.deliv.last && R.deliv.avg20) {
    const L2 = R.deliv.last, hi = L2.p >= R.deliv.avg20 * 1.2;
    add('deliv', 'Delivery', hi ? (L2.ch > 0 ? 1 : L2.ch < 0 ? -1 : 0) : 0, `${L2.p.toFixed(0)}% of shares traded on ${sd8(L2.d)} were taken into demat accounts, against a 20-day average of ${R.deliv.avg20.toFixed(0)}%${hi ? `, high on a ${L2.ch >= 0 ? 'rising' : 'falling'} day` : ''}.`);
  }
  if (R.fo) { const lb = R.fo.l.lab; add('fo', 'Futures positions', lb === 'Long build-up' || lb === 'Short covering' ? 1 : lb === 'Short build-up' || lb === 'Long unwinding' ? -1 : 0, `${lb} on ${sd8(R.fo.l.d)}: futures price ${R.fo.l.dp >= 0 ? 'up' : 'down'} ${(Math.abs(R.fo.l.dp) * 100).toFixed(1)}%, open positions ${R.fo.l.doi >= 0 ? 'up' : 'down'} ${(Math.abs(R.fo.l.doi) * 100).toFixed(1)}%.`); }
  if (R.news.tone7 != null) add('news', 'News about the company', R.news.tone7 > 0.15 ? 1 : R.news.tone7 < -0.15 ? -1 : 0, `${R.news.n7} headline${R.news.n7 > 1 ? 's' : ''} in the last 7 days, average tone ${R.news.tone7 >= 0 ? '+' : '−'}${Math.abs(R.news.tone7).toFixed(2)} on a scale from −1 to +1.`);
  else add('news', 'News about the company', 0, 'No headline naming the company in the last 7 days.');
  if (R.news.sector) add('sec', `News about the sector (${R.news.sector.name})`, R.news.sector.tone > 0.15 ? 1 : R.news.sector.tone < -0.15 ? -1 : 0, `${R.news.sector.n} recent sector headlines, average tone ${R.news.sector.tone >= 0 ? '+' : '−'}${Math.abs(R.news.sector.tone).toFixed(2)}.`);
  if (R.news.market) add('mnews', 'Market news', R.news.market.tone > 0.1 ? 1 : R.news.market.tone < -0.1 ? -1 : 0, `${R.news.market.n} market headlines from ${sd8(R.news.market.from)} to ${sd8(R.news.market.to)}, average tone ${R.news.market.tone >= 0 ? '+' : '−'}${Math.abs(R.news.market.tone).toFixed(2)}.`);
  if (R.model) add('model', 'FinZoid stock-ranking model', R.model.rank >= 0.8 ? 1 : R.model.rank <= 0.2 ? -1 : 0, `Ranked ${Math.round(R.model.rank * 100)} out of 100 in the NIFTY 100 on ${sd8(R.model.asof)} (published ${R.model.delay} trading days late).`);
  const tot = F.reduce((a, x) => a + x.s, 0), avail = F.length;
  const ratio = avail ? tot / avail : 0;
  R.read = { F, tot, avail, ratio, up: F.filter((x) => x.s > 0).length, dn: F.filter((x) => x.s < 0).length,
    word: ratio >= 0.3 ? 'point upward' : ratio >= 0.12 ? 'lean slightly upward' : ratio <= -0.3 ? 'point downward' : ratio <= -0.12 ? 'lean slightly downward' : 'are mixed', dir: ratio >= 0.12 ? 1 : ratio <= -0.12 ? -1 : 0 };

  // the record of the price-based part on this stock's own history: what followed days with a similar score
  const keys = ['trend', 'mom', 'rsi', 'rel', 'vol', 'mkt'];
  const sNow = keys.reduce((a, k) => a + (ps[k] || 0), 0);
  const grp = (s) => (s >= 2 ? 'up' : s <= -2 ? 'dn' : 'mid');
  const G = { up: [], mid: [], dn: [] };
  for (let i = Math.max(200, from - 500); i + 5 < B.c.length; i++) {
    const p = priceScore(B, N, nMap, i, ind); const s = keys.reduce((a, k) => a + (p[k] || 0), 0);
    G[grp(s)].push({ r1: B.c[i + 1] / B.c[i] - 1, r3: B.c[i + 3] / B.c[i] - 1, r5: B.c[i + 5] / B.c[i] - 1 });
  }
  const sum = (a) => (a.length ? { n: a.length, up1: a.filter((x) => x.r1 > 0).length / a.length, up5: a.filter((x) => x.r5 > 0).length / a.length, m1: mean(a.map((x) => x.r1)), m3: mean(a.map((x) => x.r3)), m5: mean(a.map((x) => x.r5)) } : null);
  R.record = { now: sNow, nowG: grp(sNow), up: sum(G.up), mid: sum(G.mid), dn: sum(G.dn), all: sum([...G.up, ...G.mid, ...G.dn]), from: B.D[Math.max(200, from - 500)] };
  const rg = R.record[R.record.nowG], ra = R.record.all;
  R.record.edge5 = rg && ra ? rg.up5 - ra.up5 : null;
  R.record.useful = !!(R.record.up && R.record.dn && R.record.up.n >= 30 && R.record.dn.n >= 30 && R.record.up.m5 > R.record.dn.m5);
  return R;
}
