// Meaning matcher for the help panel: a small sentence model (all-MiniLM-L6-v2) that runs in the browser.
// It turns a question into 384 numbers that describe its meaning, and compares them with the stored numbers
// of every question FinZoid can answer (public/helpmodel/vec.json). It does not write text.
// The files (about 34 MB) load once, only when the help panel is opened.
import { makeTokenizer } from './wordpiece.js';
import { corpus } from './helpcorpus.js';
import { isApp } from './native.js';
import { REMOTE_SITE } from '../config.js';

let state = 'idle';        // idle | loading | ready | failed | off
let loading = null;
let session = null, ort = null, encode = null;
let V = null;              // [{k, x, v: Float32Array}]
const listeners = new Set();

const base = () => (isApp() && REMOTE_SITE ? REMOTE_SITE.replace(/\/?$/, '/') : new URL(import.meta.env.BASE_URL, location.href).href) + 'helpmodel/';
const setState = (s) => { state = s; listeners.forEach((f) => f(s)); };
export const meaningState = () => state;
export function onMeaning(f) { listeners.add(f); return () => listeners.delete(f); }

// Phones with data saver on do not download the model; the panel then uses word matching only.
export function canLoad() { return !(navigator.connection && navigator.connection.saveData) && typeof WebAssembly === 'object'; }

export function loadMeaning() {
  if (loading) return loading;
  if (!canLoad()) { setState('off'); return Promise.resolve(false); }
  setState('loading');
  loading = (async () => {
    const B = base();
    ort = await import(/* @vite-ignore */ B + 'ort.wasm.bundle.min.mjs');
    ort.env.wasm.wasmPaths = B;
    ort.env.wasm.numThreads = 1;
    const [sess, vocab, vec] = await Promise.all([
      ort.InferenceSession.create(B + 'minilm.onnx', { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }),
      fetch(B + 'vocab.json').then((r) => r.json()),
      fetch(B + 'vec.json').then((r) => r.json()),
    ]);
    session = sess; encode = makeTokenizer(vocab);
    const raw = Int8Array.from(atob(vec.v), (c) => c.charCodeAt(0) << 24 >> 24);
    const stored = new Map(vec.items.map(([k, x], i) => [k + '\u0000' + x, Float32Array.from(raw.subarray(i * vec.dim, (i + 1) * vec.dim), (a) => a * vec.scale[i])]));
    // Questions added or reworded since vec.json was made are embedded here.
    V = [];
    for (const it of corpus()) for (const x of it.x) V.push({ k: it.k, x, v: stored.get(it.k + '\u0000' + x) || await embed(x) });
    setState('ready');
    return true;
  })().catch((e) => { console.warn('help: meaning matcher not available', e); setState('failed'); return false; });
  return loading;
}

export async function embed(text) {
  const ids = encode(text);
  const n = ids.length;
  const t = (a) => new ort.Tensor('int64', BigInt64Array.from(a, BigInt), [1, n]);
  const out = await session.run({ input_ids: t(ids), attention_mask: t(ids.map(() => 1)), token_type_ids: t(ids.map(() => 0)) });
  const h = out.last_hidden_state.data, d = out.last_hidden_state.dims[2];
  const v = new Float32Array(d);
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) v[j] += h[i * d + j];
  let s = 0; for (let j = 0; j < d; j++) { v[j] /= n; s += v[j] * v[j]; }
  s = Math.sqrt(s) || 1; for (let j = 0; j < d; j++) v[j] /= s;
  return v;
}

// The best matches for a question: [{k, s, x}], one per item, highest similarity first (s from -1 to 1).
export async function nearest(q, n = 5) {
  if (state !== 'ready') return [];
  const qv = await embed(q);
  const best = new Map();
  for (const it of V) {
    let s = 0; for (let j = 0; j < qv.length; j++) s += qv[j] * it.v[j];
    const b = best.get(it.k); if (!b || s > b.s) best.set(it.k, { k: it.k, s, x: it.x });
  }
  return [...best.values()].sort((a, b) => b.s - a.s).slice(0, n);
}
