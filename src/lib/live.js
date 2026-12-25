// Delayed intraday prices (made by scripts/build_live.py from Yahoo Finance, delayed by up to about 15 minutes).
// Two copies may exist: one on the site, refreshed with every news run (every 3 hours), and one on the
// repository's "live" branch, refreshed every 10 minutes in market hours once that job runs. The newest wins.
// Pages call ready() before reading quotes; a 'finzoid-live' event fires when newer prices arrive.
import { fresh } from './data.js';
import { LIVE_BRANCH_URL } from '../config.js';

let Q = null, readyP = null, started = false;

async function branchCopy() {
  if (!LIVE_BRANCH_URL) return null;
  try {
    const r = await fetch(`${LIVE_BRANCH_URL}?m=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}

async function pull() {
  const [a, b] = await Promise.all([branchCopy(), fresh('live/quotes').catch(() => null)]);
  const best = [a, b].filter((x) => x && x.built).sort((x, y) => (y.built > x.built ? 1 : -1))[0];
  if (best && (!Q || best.built > Q.built)) {
    const first = !Q;
    Q = best;
    if (!first) window.dispatchEvent(new CustomEvent('finzoid-live', { detail: Q }));
  }
  return Q;
}

// Resolves once the first copy has been read, or after 4 seconds without one.
export function ready() {
  if (!readyP) readyP = Promise.race([pull(), new Promise((r) => setTimeout(r, 4000))]);
  return readyP;
}

// Keep prices fresh while FinZoid is open: every minute in market hours, every 10 minutes otherwise.
export function startLive() {
  if (started) return;
  started = true;
  ready();
  const tick = async () => { if (!document.hidden) await pull(); setTimeout(tick, anyOpen() ? 60000 : 600000); };
  setTimeout(tick, 60000);
}

export const liveData = () => Q;
const nowS = () => Date.now() / 1000;

// A market counts as open if its session is today and the clock is inside trading hours.
export function isOpen(m) {
  const mk = Q && Q[m];
  if (!mk || !mk.date) return false;
  const t = nowS(), [a, b] = sessionHours(m, mk.date);
  return t >= a && t <= b;
}
export const anyOpen = () => isOpen('in') || isOpen('us');

// Start and end of the trading session in epoch seconds: NSE 09:15 to 15:30 IST, US 09:30 to 16:00 New York time.
export function sessionHours(m, date) {
  const [y, mo, d] = date.split('-').map(Number);
  if (m === 'in') return [Date.UTC(y, mo - 1, d, 3, 45) / 1000, Date.UTC(y, mo - 1, d, 10, 0) / 1000];
  const noon = new Date(Date.UTC(y, mo - 1, d, 12));
  const nyHour = +noon.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false });
  const off = 12 - nyHour; // hours New York is behind UTC (5 in winter, 4 in summer)
  return [Date.UTC(y, mo - 1, d, 9 + off, 30) / 1000, Date.UTC(y, mo - 1, d, 16 + off, 0) / 1000];
}

// Latest delayed quote for a symbol ('RELIANCE', 'NIFTY50', 'US:AAPL'), or null.
export function quote(id) {
  if (!Q) return null;
  const us = id.startsWith('US:'), m = us ? 'us' : 'in', mk = Q[m], t = us ? id.slice(3) : id;
  const r = mk && mk.rows && mk.rows[t];
  if (!r || r.p == null) return null;
  const last = r.e0 + 60 * r.m[r.m.length - 1] + 300; // each 5-minute bar's price is the price at its end
  const date = t === 'USDINR' ? new Date((r.e0 + 19800) * 1000).toISOString().slice(0, 10) : mk.date;
  return { ...r, id, m, date, ts: Math.min(last, nowS()), open: isOpen(m) };
}

export function timeLabel(ts, m) {
  const d = new Date(ts * 1000);
  return m === 'us'
    ? d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }) + ' New York'
    : d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) + ' IST';
}

// Add today's delayed price to daily bars as a partial bar, when it is newer than the last close.
export function withLive(B, id) {
  const q = quote(id);
  if (!q || !(q.date > B.D[B.D.length - 1])) return B;
  const add = (a, v) => (a ? [...a, v] : a);
  return {
    ...B, D: [...B.D, q.date], o: add(B.o, B.ohlc ? q.o : q.p), h: add(B.h, B.ohlc ? Math.max(q.h, q.p) : q.p), l: add(B.l, B.ohlc ? Math.min(q.l, q.p) : q.p),
    c: [...B.c, q.p], v: B.v ? [...B.v, q.v] : B.v, live: { ts: q.ts, label: timeLabel(q.ts, q.m), open: q.open },
  };
}
