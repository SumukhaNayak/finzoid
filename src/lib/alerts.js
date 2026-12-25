// Price alerts kept in this browser (and synced when signed in). Checked when the site opens and when new data arrives.
import { getMe, setMe } from './store.js';
import { load } from './data.js';
import { priceMap } from './pengine.js';

async function lastTwo(a) {
  let vals;
  if (a.m === 'us') {
    const [cal, r] = await Promise.all([load('us/cal'), load('us/px/' + a.t)]);
    vals = r.c.map((c, i) => [cal[i], c]).filter((x) => x[1] != null);
  } else {
    const m = await priceMap(a.t);
    vals = [...m.entries()];
  }
  return [vals[vals.length - 1], vals[vals.length - 2]];
}

export function describe(a) {
  const cur = a.m === 'us' ? '$' : 'Rs ';
  return a.kind === 'above' ? `${a.t} closes at or above ${cur}${a.v}` : a.kind === 'below' ? `${a.t} closes at or below ${cur}${a.v}` : `${a.t} moves ${a.v}% or more in a day`;
}

// Returns alerts that fired now. Each alert fires once; it can be re-armed on My FinZoid.
export async function check() {
  const list = getMe().alerts || [];
  const fired = [];
  let changed = false;
  for (const a of list) {
    if (a.hit) continue;
    try {
      const [[d, last], [, prev]] = await lastTwo(a);
      if (d <= a.created) continue; // only closes published after the alert was set
      const mv = (last / prev - 1) * 100;
      const ok = a.kind === 'above' ? last >= a.v : a.kind === 'below' ? last <= a.v : Math.abs(mv) >= a.v;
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
