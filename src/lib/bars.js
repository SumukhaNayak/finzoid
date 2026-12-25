// Daily bars for one symbol, adjusted for splits, bonuses and dividends so indicators do not jump on corporate actions.
// Indian series have open, high, low, close and volume; US series have closes only.
import { load } from './data.js';

export async function bars(id) {
  if (id.startsWith('US:')) {
    const [cal, r] = await Promise.all([load('us/cal'), load('us/px/' + id.slice(3))]);
    const D = [], c = [];
    cal.forEach((d, i) => { const v = r.a[i] ?? r.c[i]; if (v != null) { D.push(d); c.push(v); } });
    return { id, D, o: c.slice(), h: c.slice(), l: c.slice(), c, v: null, ohlc: false, cur: '$' };
  }
  const [cal, r] = await Promise.all([load('portal/cal'), load('portal/px/' + id)]);
  const s = +r.s, D = [], o = [], h = [], l = [], c = [], v = [];
  for (let i = 0; i < r.c.length; i++) {
    const cl = r.c[i], ad = r.a ? r.a[i] : cl;
    if (cl == null || ad == null || !cl) continue;
    const f = ad / cl;
    const hi = (r.h[i] ?? cl) * f, lo = (r.l[i] ?? cl) * f;
    D.push(cal[s + i]); c.push(ad); o.push((r.o[i] ?? cl) * f); h.push(Math.max(hi, ad)); l.push(Math.min(lo, ad));
    v.push(r.v && r.v[i] != null ? r.v[i] / f : null);
  }
  const hasV = v.some((x) => x > 0);
  return { id, D, o, h, l, c, v: hasV ? v : null, ohlc: true, cur: 'Rs ' };
}

export function slice(B, from) {
  const i = Math.max(0, B.D.findIndex((d) => d >= from));
  const cut = (a) => (a ? a.slice(i) : a);
  return { ...B, D: cut(B.D), o: cut(B.o), h: cut(B.h), l: cut(B.l), c: cut(B.c), v: cut(B.v) };
}
