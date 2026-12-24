// Lazy loader for the JSON files in public/data. Each file is fetched once.
import { REMOTE_SITE } from '../config.js';
import { isApp } from './native.js';

const cache = new Map();
const BASE = import.meta.env.BASE_URL || './';

async function getJSON(url, ms) {
  const ctl = new AbortController();
  const t = ms ? setTimeout(() => ctl.abort(), ms) : null;
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { if (t) clearTimeout(t); }
}

function fetchData(name) {
  const local = () => getJSON(`${BASE}data/${name}.json`).catch((e) => { throw new Error(`Could not load ${name} (${e.message})`); });
  // In the installed app, prefer the hosted site's fresher copy; use the built-in one if offline or slow.
  return isApp() && REMOTE_SITE
    ? getJSON(`${REMOTE_SITE.replace(/\/?$/, '/')}data/${name}.json`, 6000).catch(local)
    : local();
}

export function load(name) {
  if (!cache.has(name)) cache.set(name, fetchData(name));
  return cache.get(name);
}

// A fresh copy, skipping the in-page cache (used to spot new data while a page stays open).
export const fresh = (name) => fetchData(name);

// Convert {col: [..]} into an array of row objects.
export function rows(cols) {
  const keys = Object.keys(cols);
  const n = cols[keys[0]].length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) { const r = {}; for (const k of keys) r[k] = cols[k][i]; out[i] = r; }
  return out;
}
