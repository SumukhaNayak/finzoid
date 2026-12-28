// Personal settings kept in this browser (watchlist, display name, recent pages), synced to the account when signed in.
// Synced to the signed-in account by cloud.js; nothing else is sent anywhere.
const KEY = 'finzoid-me';
const blank = () => ({ port: [], name: '', watch: ['NIFTY50', 'RELIANCE', 'HDFCBANK', 'INFY', 'TCS'], recent: [], since: new Date().toISOString().slice(0, 10) });

export function getMe() {
  try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return blank(); }
}
export function setMe(patch) {
  const me = Object.assign(getMe(), patch);
  try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { /* private mode */ }
  window.dispatchEvent(new CustomEvent('finzoid-me'));
  return me;
}
export function toggleWatch(t) {
  const w = getMe().watch;
  return setMe({ watch: w.includes(t) ? w.filter((x) => x !== t) : [...w, t] }).watch;
}
export function isWatched(t) { return getMe().watch.includes(t); }
export function addRecent(entry) {
  const r = getMe().recent.filter((x) => x.href !== entry.href);
  setMe({ recent: [entry, ...r].slice(0, 8) });
}
export function resetMe() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } window.dispatchEvent(new CustomEvent('finzoid-me')); }
