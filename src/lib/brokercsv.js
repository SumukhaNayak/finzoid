// Read a holdings file downloaded from a broker or a depository (Zerodha Console, Groww, Upstox, Angel One,
// ICICIdirect, HDFC Securities, NSDL/CDSL statements saved as CSV, and similar). Columns are found by their
// headings; each row is matched to a FinZoid symbol by ISIN first, then by trading symbol, then by company name.
import { load } from './data.js';

// split CSV text into rows of cells (quotes, commas inside quotes, semicolon or tab separated files)
export function parseCSV(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
  const sep = [',', ';', '\t'].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c));
}

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(ltd|limited|the|co|company|corporation|corp|inc|india|industries|ind)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const num = (s) => { const v = parseFloat(String(s || '').replace(/[₹,\s]|rs\.?/gi, '')); return isFinite(v) ? v : null; };

const COL = {
  isin: (h) => /\bisin\b/.test(h),
  sym: (h) => /^(instrument|symbol|trading ?symbol|tradingsymbol|scrip|scrip ?(code|name|symbol)|stock ?(symbol|code)?|ticker|nse ?symbol|security ?(code|symbol)?)$/.test(h),
  name: (h) => /^(stock ?name|company ?(name)?|security ?name|name|scrip ?name|scheme ?(name)?|fund ?name|instrument ?name|description)$/.test(h),
  qty: (h) => /^(qty\.?|quantity|units|balance|holding|holdings|net ?qty|total ?qty|total ?quantity|quantity ?available|available ?qty|free ?qty|qty ?available|current ?qty|no\.? ?of ?shares|shares)$/.test(h) || /\b(qty|quantity|units)\b/.test(h),
  avg: (h) => /(avg|average)\.? ?(cost|price|buy|buy price|rate)|buy ?(avg|average|price)|purchase ?(price|rate)|cost ?price|avg$/.test(h),
};

// Returns { rows: [{ id, name, q, p, raw }], missed: [raw names], note }
export async function readHoldings(text, M) {
  const R = parseCSV(text);
  if (!R.length) throw new Error('The file is empty.');
  // the heading row is the first row with a quantity column and a symbol, name or ISIN column
  let hi = -1, cols = null;
  for (let i = 0; i < Math.min(R.length, 30); i++) {
    const hs = R[i].map((x) => x.toLowerCase().replace(/[*:]/g, '').replace(/\s+/g, ' ').trim());
    const find = (f) => hs.findIndex((x) => f(x));
    const c = { isin: find(COL.isin), sym: find(COL.sym), name: find(COL.name), qty: find(COL.qty), avg: find(COL.avg) };
    if (c.qty >= 0 && (c.isin >= 0 || c.sym >= 0 || c.name >= 0)) { hi = i; cols = c; break; }
  }
  if (hi < 0) throw new Error('Could not find the columns. The file needs a quantity column and a symbol, name or ISIN column.');
  // ISIN to NSE symbol, from the latest NSE cash-market file
  const cm = await load('portal/cm_latest').catch(() => null);
  const byIsin = new Map((cm && cm.rows ? cm.rows : []).map((r) => [String(r[2]).toUpperCase(), r[0]]));
  const ids = [...M.byId.values()];
  const byName = new Map(); ids.forEach((a) => { const k = norm(a.name.replace(/\(US, in Rs\)/, '')); if (k && !byName.has(k)) byName.set(k, a.id); });
  const out = new Map(), missed = [];
  for (const r of R.slice(hi + 1)) {
    const q = num(r[cols.qty]);
    if (!(q > 0)) continue;
    const isin = cols.isin >= 0 ? String(r[cols.isin] || '').toUpperCase() : '';
    const symRaw = cols.sym >= 0 ? r[cols.sym] : '', nameRaw = cols.name >= 0 ? r[cols.name] : '';
    let id = null;
    if (isin && byIsin.has(isin) && M.byId.has(byIsin.get(isin))) id = byIsin.get(isin);
    if (!id && symRaw) {
      const s = symRaw.toUpperCase().replace(/^(NSE|BSE)\s*[:-]\s*/, '').replace(/[-.](EQ|BE|NS|BO|BZ|SM)$/i, '').replace(/\s+/g, '');
      if (M.byId.has(s)) id = s;
    }
    if (!id && (nameRaw || symRaw)) {
      const k = norm(nameRaw || symRaw);
      if (byName.has(k)) id = byName.get(k);
      else if (k.length >= 4) {
        const hit = ids.find((a) => { const n = norm(a.name); return n && (n.startsWith(k) || k.startsWith(n)); });
        if (hit) id = hit.id;
      }
    }
    const label = nameRaw || symRaw || isin;
    if (!id) { missed.push(label); continue; }
    const p = cols.avg >= 0 ? num(r[cols.avg]) : null;
    const prev = out.get(id);
    if (prev) { const tq = prev.q + q; prev.p = prev.p && p ? (prev.p * prev.q + p * q) / tq : prev.p || p; prev.q = tq; }
    else out.set(id, { id, name: M.byId.get(id).name, q, p: p > 0 ? p : null, raw: label });
  }
  return { rows: [...out.values()], missed, cols };
}
