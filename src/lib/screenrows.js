// The rows the Stocks screener works on: NIFTY 500 technicals, company ratios, delivery and today's delayed price.
// Shared by the screener page and the start-up check of saved screens with alerts.
import { load } from './data.js';
import { liveData } from './live.js';
import { parse, test } from './query.js';
import { getMe, setMe } from './store.js';

export async function universeRows() {
  const [scan, fund, uni, dv] = await Promise.all([load('insights/ta_scan'), load('insights/fund').catch(() => null), load('portal/universe'), load('insights/deliv').catch(() => null)]);
  // delivery of the last session and its 20-day average, volume against its 20-day average
  const k = dv ? dv.dates.length - 1 : -1;
  const dvOf = (t) => {
    if (!dv || !dv.rows[t]) return {};
    const d = dv.rows[t], prev = d.slice(Math.max(0, k - 20), k).filter((x) => x != null), avg = prev.length >= 10 ? prev.reduce((a, x) => a + x, 0) / prev.length : null;
    return { dl: d[k], dr: d[k] != null && avg ? d[k] / avg : null, vr: dv.last && dv.last[t] ? dv.last[t][1] : null };
  };
  const LQ = liveData(), live = LQ && LQ.in && LQ.in.date > scan.date;
  const name = new Map(uni.series.map((x) => [x.t, x.n]));
  return { scan, fund, rows: scan.rows.filter((r) => r.mrank != null).map((r) => {
    const f = (fund && fund.rows[r.t]) || {}, q = live && LQ.in.rows[r.t];
    // the scan's pb is the Bollinger position; the company ratio of the same name must win
    return { ...r, ...f, ...dvOf(r.t), bbp: r.pb, pb: f.pb ?? null, n: name.get(r.t) || r.t, px: q ? q.p : r.c, d1: q && q.prev ? q.p / q.prev - 1 : r.ch1 };
  }) };
}

// saved screens with alerts on: which companies joined or left since the last data update
export async function checkScreens() {
  const desk = getMe().desk || {};
  const saved = desk.scrSaved || [];
  if (!saved.some((x) => x.watch)) return [];
  const { scan, rows } = await universeRows();
  const name = new Map(rows.map((r) => [r.t, r.n]));
  const out = [];
  let changed = false;
  for (const x of saved) {
    if (!x.watch) continue;
    let tree; try { tree = parse(x.q); } catch (e) { continue; }
    const now = rows.filter((r) => test(tree, r) === true).map((r) => r.t).sort();
    if (x.date && x.date < scan.date && x.members) {
      const was = new Set(x.members), is = new Set(now);
      const joined = now.filter((t) => !was.has(t)), left = x.members.filter((t) => !is.has(t));
      if (joined.length || left.length) out.push({ n: x.n, q: x.q, joined: joined.map((t) => name.get(t) || t), left: left.map((t) => name.get(t) || t), date: scan.date });
    }
    if (x.date !== scan.date) { x.members = now; x.date = scan.date; changed = true; }
  }
  if (changed) setMe({ desk: { ...desk, scrSaved: saved } });
  return out;
}
// start watching a saved screen from today's members
export async function watchScreen(n, on) {
  const desk = getMe().desk || {};
  const saved = (desk.scrSaved || []).map((x) => ({ ...x }));
  const x = saved.find((y) => y.n === n); if (!x) return;
  x.watch = !!on;
  if (on) { const { scan, rows } = await universeRows(); let tree; try { tree = parse(x.q); } catch (e) { return; } x.members = rows.filter((r) => test(tree, r) === true).map((r) => r.t).sort(); x.date = scan.date; }
  setMe({ desk: { ...desk, scrSaved: saved } });
}
