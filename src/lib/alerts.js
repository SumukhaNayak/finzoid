// Price alerts kept in this browser (and synced when signed in). Checked when the site opens and whenever newer prices
// arrive, so during market hours they use the delayed price (up to about 15 minutes old) as well as each close.
import { getMe, setMe } from './store.js';
import { load } from './data.js';
import { priceMap } from './pengine.js';
import { rsi, sma } from './ta.js';

async function series(a) {
  let vals;
  if (a.m === 'us') {
    const [cal, r] = await Promise.all([load('us/cal'), load('us/px/' + a.t)]);
    vals = r.c.map((c, i) => [cal[i], c]).filter((x) => x[1] != null);
  } else {
    const m = await priceMap(a.t);
    vals = [...m.entries()];
  }
  return vals;
}
const TECH = new Set(['rsi_below', 'rsi_above', 'cross_up', 'cross_dn']);

export function describe(a) {
  const cur = a.m === 'us' ? '$' : 'Rs ';
  if (a.kind === 'rsi_below') return `${a.t} RSI (14 days) closes at or below ${a.v}`;
  if (a.kind === 'rsi_above') return `${a.t} RSI (14 days) closes at or above ${a.v}`;
  if (a.kind === 'cross_up') return `${a.t} closes above its ${a.v}-day average (from below)`;
  if (a.kind === 'cross_dn') return `${a.t} closes below its ${a.v}-day average (from above)`;
  return a.kind === 'above' ? `${a.t} at or above ${cur}${a.v}` : a.kind === 'below' ? `${a.t} at or below ${cur}${a.v}` : `${a.t} moves ${a.v}% or more in a day`;
}

// Returns alerts that fired now. Each alert fires once; it can be switched on again on the Watchlist page.
export async function check() {
  const list = getMe().alerts || [];
  const fired = [];
  let changed = false;
  for (const a of list) {
    if (a.hit) continue;
    try {
      const vals = await series(a);
      const [d, last] = vals[vals.length - 1], prev = vals[vals.length - 2][1];
      if (d <= a.created) continue; // only closes published after the alert was set
      const mv = (last / prev - 1) * 100;
      let ok;
      if (TECH.has(a.kind)) {
        const c = vals.map((x) => x[1]), n = c.length - 1;
        if (a.kind.startsWith('rsi')) { const r = rsi(c, 14)[n]; ok = r != null && (a.kind === 'rsi_below' ? r <= a.v : r >= a.v); }
        else { const s = sma(c, Math.round(a.v)); ok = s[n] != null && s[n - 1] != null && (a.kind === 'cross_up' ? c[n] > s[n] && c[n - 1] <= s[n - 1] : c[n] < s[n] && c[n - 1] >= s[n - 1]); }
      } else ok = a.kind === 'above' ? last >= a.v : a.kind === 'below' ? last <= a.v : Math.abs(mv) >= a.v;
      if (ok) { a.hit = { d, px: last, mv: +mv.toFixed(2) }; fired.push(a); changed = true; }
    } catch (e) { /* symbol data missing */ }
  }
  if (changed) setMe({ alerts: list });
  return fired;
}

export async function latestDate(m) {
  if (m === 'us') return (await load('us/index')).date;
  const cal = await load('portal/cal');
  return cal[cal.length - 1];
}
