// Liquidity of a Portfolio Lab portfolio: days and cost to sell each holding, the liquidation schedule,
// and the liquidity-adjusted VaR of Bangia, Diebold, Schuermann and Stroh (1999). Uses insights/liquidity.json.
import { load } from './data.js';
import { exitCost, grade } from './liq.js';

export async function portLiq(P, value, part = 0.1, var99 = null) {
  const L = await load('insights/liquidity').catch(() => null);
  if (!L) return null;
  const rows = P.ids.map((id, i) => {
    const a = P.M.byId.get(id), x = P.w[i] * value, m = L.rows[id];
    const base = { id, name: P.names[i], w: P.w[i], value: x };
    if (id.startsWith('MF:')) return { ...base, kind: 'fund', note: 'Mutual fund: redeemed at the day\'s NAV, money in 1 to 3 working days; no market impact (an exit load may apply).', days: 1, cost: 0, costRs: 0, lAddRs: 0 };
    if (id.startsWith('US:')) return { ...base, kind: 'us', note: 'US stock or ETF: not measured here; large US shares trade billions of dollars a day.', days: null, cost: null };
    if (!m) return { ...base, kind: a.kind, note: a.kind === 'index' ? 'An index is not traded itself; it is held through an ETF or futures.' : 'No volume data.', days: null, cost: null };
    const e = exitCost(m, x, part);
    const gd = grade(m.score);
    return { ...base, kind: 'stock', adv: m.adv, amihud: m.amihud, cs: m.cs, ar: m.ar, roll: m.roll, zero: m.zero, score: m.score, grade: gd ? gd[1] : '', gradeTxt: gd ? gd[2] : '', share: e.q,
      days: e.days, impact: e.impact, half: e.half, cost: e.cost, costRs: e.costRs, lAdd: e.lAdd, lAddRs: e.lAddRs };
  });
  const measured = rows.filter((r) => r.days != null);
  const wM = measured.reduce((a, r) => a + r.w, 0);
  const sched = [1, 2, 5, 10, 20].map((d) => ({ d, sold: measured.reduce((a, r) => a + r.w * Math.min(1, d / Math.max(r.days, 1e-9)), 0) / (wM || 1) }));
  const costRs = measured.reduce((a, r) => a + (r.costRs || 0), 0), lAddRs = measured.reduce((a, r) => a + (r.lAddRs || 0), 0);
  const stocks = rows.filter((r) => r.kind === 'stock'), wS = stocks.reduce((a, r) => a + r.w, 0);
  const wavg = (k) => (wS ? stocks.reduce((a, r) => a + r.w * (r[k] || 0), 0) / wS : null);
  const varRs = var99 != null ? var99 * value : null;
  return {
    date: L.date, window: L.window, n: L.n, part, value, rows, sched, costRs, cost: costRs / value, lAddRs, lAdd: lAddRs / value,
    varRs, lvarRs: varRs != null ? varRs + lAddRs : null, maxDays: measured.length ? Math.max(...measured.map((r) => r.days)) : null,
    score: wavg('score'), amihud: wavg('amihud'), cs: wavg('cs'), wStocks: wS, worst: stocks.slice().sort((a, b) => b.days - a.days)[0] || null,
    thin: stocks.filter((r) => r.score < 40), med: L.med,
  };
}
