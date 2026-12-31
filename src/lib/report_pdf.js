// Typesets the report blocks (report_doc.js) as an A4 PDF in the style of a LaTeX article:
// Latin Modern fonts, numbered sections, justified paragraphs with indents, booktabs tables and vector charts.
import { PDFDocument, rgb, degrees } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const PW = 595.28, PH = 841.89, ML = 72, MR = 72, MT = 74, MB = 78;
const TW = PW - ML - MR;
const BODY = 10.95, LEAD = 13.6, PARINDENT = 16;
const K = rgb(0, 0, 0);
const COL = { blue: rgb(0.08, 0.24, 0.55), red: rgb(0.70, 0.12, 0.12), gray: rgb(0.45, 0.45, 0.45), green: rgb(0.10, 0.45, 0.22), orange: rgb(0.80, 0.42, 0.05) };
const FONTS = { reg: 'lmroman10-regular', bold: 'lmroman10-bold', it: 'lmroman10-italic', title: 'lmroman17-regular', head: 'lmroman12-bold', r12: 'lmroman12-regular' };

async function assetBytes(rel) {
  const base = (import.meta.env && import.meta.env.BASE_URL) || './';
  if (typeof window === 'undefined') { const fs = await import('node:fs'); return fs.readFileSync(new URL(`../../public/${rel}`, import.meta.url)); }
  const r = await fetch(`${base}${rel}`);
  if (!r.ok) throw new Error(rel + ' not found');
  return new Uint8Array(await r.arrayBuffer());
}
async function fontBytes(name) {
  const base = (import.meta.env && import.meta.env.BASE_URL) || './';
  if (typeof window === 'undefined') { const fs = await import('node:fs'); return fs.readFileSync(new URL(`../../public/fonts/lm/${name}.otf`, import.meta.url)); }
  const r = await fetch(`${base}fonts/lm/${name}.otf`);
  if (!r.ok) throw new Error('font ' + name + ' not found');
  return new Uint8Array(await r.arrayBuffer());
}

export async function renderPDF(doc) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const F = {};
  const raw = {};
  for (const [k, n] of Object.entries(FONTS)) { raw[k] = await fontBytes(n); F[k] = await pdf.embedFont(raw[k], { subset: false }); }
  const fk = fontkit.create(raw.reg);
  const LIG = fk.hasGlyphForCodePoint(0xFB01) && fk.hasGlyphForCodePoint(0xFB00);
  const lig = (s) => (LIG ? s.replace(/ffi/g, '\uFB03').replace(/ffl/g, '\uFB04').replace(/ff/g, '\uFB00').replace(/fi/g, '\uFB01').replace(/fl/g, '\uFB02') : s);
  const W = (t, f, sz) => f.widthOfTextAtSize(t, sz);
  let MK = null;   // the FinZoid mark, on the title page and in each page header
  try { MK = await pdf.embedPng(await assetBytes('brand/mark-light-600.png')); } catch (e) { MK = null; }

  pdf.setTitle(`FinZoid by Sumukha · ${doc.meta.title} · ${doc.meta.date}`);
  pdf.setAuthor('Sumukha K Nayak');
  pdf.setSubject(doc.meta.kind ? `${doc.meta.kind} from FinZoid` : 'Portfolio analysis report from FinZoid');
  pdf.setCreator('FinZoid by Sumukha');
  pdf.setProducer('FinZoid by Sumukha');
  pdf.setKeywords(['portfolio', 'risk', 'performance', 'FinZoid']);

  let page = null, y = 0, pno = 0;
  const newPage = () => {
    page = pdf.addPage([PW, PH]); pno++;
    y = PH - MT;
    const ps = String(pno);
    page.drawText(ps, { x: PW / 2 - W(ps, F.reg, 10) / 2, y: MB - 34, size: 10, font: F.reg, color: K });
    const fl = 'FinZoid by Sumukha', fr = 'Made by Sumukha K Nayak';
    page.drawText(fl, { x: ML, y: MB - 34, size: 8, font: F.it, color: rgb(0.35, 0.35, 0.35) });
    page.drawText(fr, { x: PW - MR - W(fr, F.it, 8), y: MB - 34, size: 8, font: F.it, color: rgb(0.35, 0.35, 0.35) });
    if (pno > 1) {
      const lt = `FinZoid by Sumukha  ·  ${doc.meta.kind || 'Portfolio Report'}`, rt = doc.meta.date;
      let lx = ML;
      if (MK) { const mh = 11, mw = mh * MK.width / MK.height; page.drawImage(MK, { x: ML, y: PH - 49, width: mw, height: mh }); lx += mw + 5; }
      page.drawText(lt, { x: lx, y: PH - 48, size: 9, font: F.it, color: K });
      page.drawText(rt, { x: PW - MR - W(rt, F.it, 9), y: PH - 48, size: 9, font: F.it, color: K });
      page.drawLine({ start: { x: ML, y: PH - 52 }, end: { x: PW - MR, y: PH - 52 }, thickness: 0.4, color: K });
    }
  };
  const room = (h) => y - h >= MB;
  const need = (h) => { if (!room(h)) newPage(); };

  // ---- inline text: **bold** pieces, split into words
  const pieces = (text, base) => {
    const out = []; const re = /\*\*(.+?)\*\*/g; let i = 0, m;
    while ((m = re.exec(text))) { if (m.index > i) out.push({ t: text.slice(i, m.index), f: base }); out.push({ t: m[1], f: base === F.it ? F.it : F.bold }); i = m.index + m[0].length; }
    if (i < text.length) out.push({ t: text.slice(i), f: base });
    return out;
  };
  const words = (text, base) => {
    const ws = []; let cur = [];
    for (const p of pieces(text, base)) {
      const parts = p.t.split(/( +)/);
      for (const part of parts) {
        if (/^ +$/.test(part)) { if (cur.length) { ws.push(cur); cur = []; } continue; }
        if (part) cur.push({ t: lig(part), f: p.f });
      }
    }
    if (cur.length) ws.push(cur);
    return ws;
  };
  const wWidth = (w, sz) => w.reduce((a, p) => a + W(p.t, p.f, sz), 0);
  const breakLines = (ws, sz, width, first = 0) => {
    const sp = W(' ', F.reg, sz), lines = []; let line = [], lw = 0, avail = width - first;
    for (const w of ws) {
      const ww = wWidth(w, sz);
      if (line.length && lw + sp + ww > avail) { lines.push({ ws: line, w: lw, avail }); line = []; lw = 0; avail = width; }
      lw += (line.length ? sp : 0) + ww; line.push(w);
    }
    if (line.length) lines.push({ ws: line, w: lw, avail, last: true });
    return lines;
  };
  const drawLine = (ln, x, yy, sz, justify, color = K) => {
    const sp = W(' ', F.reg, sz);
    const gaps = ln.ws.length - 1;
    const extra = justify && !ln.last && gaps > 0 ? (ln.avail - ln.w) / gaps : 0;
    let xx = x;
    for (const w of ln.ws) {
      for (const p of w) { page.drawText(p.t, { x: xx, y: yy, size: sz, font: p.f, color }); xx += W(p.t, p.f, sz); }
      xx += sp + (extra > 0 && extra < sp * 3 ? extra : 0);
    }
  };
  const paragraph = (text, { indent = true, size = BODY, lead = LEAD, x0 = ML, width = TW, font = F.reg, align = 'justify' } = {}) => {
    const ws = words(text, font);
    const lines = breakLines(ws, size, width, indent ? PARINDENT : 0);
    lines.forEach((ln, i) => {
      if (!room(lead)) newPage();
      y -= lead;
      const x = x0 + (i === 0 && indent ? PARINDENT : 0);
      if (align === 'center') drawLine(ln, x0 + (width - ln.w) / 2, y, size, false);
      else drawLine(ln, x, y, size, align === 'justify');
    });
  };

  // ---- blocks
  let sec = 0, sub = 0, app = false, afterHead = false;
  newPage();
  for (const b of doc.blocks) {
    if (b.t === 'title') {
      if (MK) { const mh = 74, mw = mh * MK.width / MK.height; page.drawImage(MK, { x: PW / 2 - mw / 2, y: y - mh, width: mw, height: mh }); y -= mh + 8; }
      y -= 30;
      const bs = 28, bw = W(b.brand, F.head, bs); page.drawText(b.brand, { x: PW / 2 - bw / 2, y, size: bs, font: F.head });
      y -= 30;
      const tw = W(b.title, F.title, 17.28); page.drawText(b.title, { x: PW / 2 - tw / 2, y, size: 17.28, font: F.title });
      y -= 14;
      page.drawLine({ start: { x: PW / 2 - 90, y }, end: { x: PW / 2 + 90, y }, thickness: 0.5, color: K });
      y -= 24;
      const aw = W(b.author, F.r12, 12); page.drawText(b.author, { x: PW / 2 - aw / 2, y, size: 12, font: F.r12 });
      y -= 18;
      const dw = W(b.date, F.r12, 12); page.drawText(b.date, { x: PW / 2 - dw / 2, y, size: 12, font: F.r12 });
      y -= 28;
      continue;
    }
    if (b.t === 'abstract') {
      const hw = W('Abstract', F.bold, 10); y -= 12; page.drawText('Abstract', { x: PW / 2 - hw / 2, y, size: 10, font: F.bold });
      y -= 4;
      paragraph(b.text, { size: 10, lead: 12.2, x0: ML + 28, width: TW - 56, indent: true });
      y -= 10; afterHead = false;
      continue;
    }
    if (b.t === 'appendix') { app = true; sec = 0; continue; }
    if (b.t === 'sec') {
      sec++; sub = 0;
      if (!room(14 + 18 + LEAD * 4)) newPage(); else y -= 14;
      const label = app ? `Appendix ${String.fromCharCode(64 + sec)}` : String(b.n || sec);
      y -= 14.4;
      page.drawText(label, { x: ML, y, size: 14.4, font: F.head });
      page.drawText(lig(b.title), { x: ML + W(label, F.head, 14.4) + 14.4, y, size: 14.4, font: F.head });
      y -= 8; afterHead = true;
      continue;
    }
    if (b.t === 'sub') {
      sub++;
      if (!room(12 + 14 + LEAD * 4)) newPage(); else y -= 12;
      const label = `${sec}.${sub}`;
      y -= 12;
      page.drawText(label, { x: ML, y, size: 12, font: F.head });
      page.drawText(lig(b.title), { x: ML + W(label, F.head, 12) + 12, y, size: 12, font: F.head });
      y -= 5; afterHead = true;
      continue;
    }
    if (b.t === 'p') {
      paragraph(b.text, { indent: !(b.noindent || afterHead), size: b.small ? 9 : BODY, lead: b.small ? 11 : LEAD, align: b.small ? 'left' : 'justify' });
      afterHead = false;
      continue;
    }
    if (b.t === 'list') {
      y -= 3;
      for (const it of b.items) {
        const lines = breakLines(words(it, F.reg), BODY, TW - 22);
        lines.forEach((ln, i) => {
          if (!room(LEAD)) newPage();
          y -= LEAD;
          if (i === 0) page.drawText('\u2022', { x: ML + 9, y, size: BODY, font: F.reg });
          drawLine(ln, ML + 22, y, BODY, true);
        });
        y -= 2;
      }
      y -= 3; afterHead = false;
      continue;
    }
    if (b.t === 'defs') {
      y -= 2;
      for (const [term, def] of b.items) {
        const lines = breakLines(words(`**${term}.** ${def}`, F.reg), 10, TW - 14);
        lines.forEach((ln, i) => { if (!room(12.4)) newPage(); y -= 12.4; drawLine(ln, ML + (i ? 14 : 0), y, 10, true); });
        y -= 2.5;
      }
      afterHead = false;
      continue;
    }
    if (b.t === 'table') { table(b); afterHead = false; continue; }
    if (b.t === 'fig') { figure(b); afterHead = false; continue; }
  }

  // ---- tables (booktabs style)
  function table(b) {
    let sz = b.small ? 9 : 10;
    const sep = 5;
    const cols = b.cols;
    const all = [...b.rows, ...(b.total ? [b.total] : []), ...(b.after || [])];
    const textW = (t, s, f = F.reg) => { const ws = words(String(t ?? ''), f); return ws.reduce((a, w) => a + wWidth(w, s), 0) + Math.max(0, ws.length - 1) * W(' ', F.reg, s); };
    const measure = (s) => {
      const nat = cols.map((c, j) => Math.max(textW(c.h, s), ...all.map((r) => textW(r[j], s, r === b.total ? F.bold : F.reg))) + 2 * sep + 1.5); // 1.5 pt slack: line breaking measures words a hair wider
      return cols.map((c, j) => (c.w ? c.w * TW : nat[j]));
    };
    let ws = measure(sz);
    while (ws.reduce((a, v) => a + v, 0) > TW && sz > 7) { sz -= 0.5; ws = measure(sz); }
    const total = ws.reduce((a, v) => a + v, 0);
    if (total > TW) { const f = TW / total; ws = ws.map((v) => v * f); }
    const tw = Math.min(TW, ws.reduce((a, v) => a + v, 0));
    const x0 = ML + (TW - tw) / 2;
    const lead = sz * 1.22;
    const cellLines = (txt, j) => breakLines(words(String(txt ?? ''), F.reg), sz, ws[j] - 2 * sep);
    const rowH = (r) => Math.max(1, ...cols.map((_, j) => cellLines(r[j], j).length)) * lead + 2.2;
    const drawRow = (r, bold = false) => {
      const h = rowH(r);
      cols.forEach((c, j) => {
        let x = x0 + ws.slice(0, j).reduce((a, v) => a + v, 0);
        const ls = cellLines(bold && r[j] !== '' && r[j] != null ? `**${r[j]}**` : r[j], j);
        ls.forEach((ln, k) => {
          const yy = y - lead * (k + 1) + 0.6;
          if (c.a === 'r') drawLine(ln, x + ws[j] - sep - ln.w, yy, sz, false);
          else drawLine(ln, x + sep, yy, sz, false);
        });
      });
      y -= h;
    };
    const rule = (t, gapAbove = 1.6, gapBelow = 1.6) => { y -= gapAbove; page.drawLine({ start: { x: x0, y }, end: { x: x0 + tw, y }, thickness: t, color: K }); y -= gapBelow; };
    const head = () => { rule(0.8, 0, 2.6); drawRow(cols.map((c) => c.h)); rule(0.5, 0.6, 2.6); };
    const cap = `Table ${b.n}: `;
    const capLines = breakLines(words(cap + b.caption, F.reg), BODY, TW);
    const first = Math.min(3, b.rows.length);
    const fixed = 10 + capLines.length * LEAD + 4 + rowH(cols.map((c) => c.h)) + 8;
    const whole = fixed + all.reduce((a, r) => a + rowH(r), 0) + 6;
    const keep = whole < (PH - MT - MB) * 0.6;
    if (!room(keep ? whole : fixed + b.rows.slice(0, first).reduce((a, r) => a + rowH(r), 0))) newPage(); else y -= 10;
    capLines.forEach((ln) => { y -= LEAD; drawLine(ln, capLines.length === 1 ? ML + (TW - ln.w) / 2 : ML, y, BODY, capLines.length > 1); });
    y -= 4;
    head();
    const groups = new Set(b.groups || []);
    b.rows.forEach((r, i) => {
      if (!room(rowH(r) + 4)) { rule(0.8, 0, 0); newPage(); y -= 4; const c2 = `Table ${b.n} (continued)`; y -= LEAD; page.drawText(c2, { x: ML + (TW - W(c2, F.reg, BODY)) / 2, y, size: BODY, font: F.reg }); y -= 4; head(); }
      if (groups.has(i)) { y -= 1.5; page.drawLine({ start: { x: x0 + 3, y }, end: { x: x0 + tw - 3, y }, thickness: 0.3, color: K }); y -= 1.5; }
      drawRow(r);
    });
    if (b.total) { rule(0.5, 0.6, 2.6); drawRow(b.total, true); }
    if (b.after) { rule(0.5, 0.6, 2.6); for (const r of b.after) { if (!room(rowH(r) + 4)) { rule(0.8, 0, 0); newPage(); head(); } drawRow(r); } }
    rule(0.8, 0.6, 0);
    y -= 10;
  }

  // ---- charts (pgfplots style: axis box, inward ticks, legend box)
  function nice(lo, hi, n = 5) {
    const span = hi - lo || Math.abs(hi) || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
    const a = Math.floor(lo / step) * step, out = [];
    for (let v = a; v <= hi + step * 1e-9; v += step) if (v >= lo - step * 1e-9) out.push(+v.toFixed(10));
    return { ticks: out, step };
  }
  function fmtTick(v, step) { const d = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step))); const s = Math.abs(v).toFixed(d); return (v < 0 && +s !== 0 ? '\u2212' : '') + Number(s).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }); }

  function figure(b) {
    const C = b.chart;
    const cw = TW * 0.9, ch = TW * (C.h || 0.4);
    const capLines = breakLines(words(`Figure ${b.n}: ${b.caption}`, F.reg), BODY, TW);
    // category labels turn by 50 degrees when they do not fit side by side
    const labs = C.kind === 'bars' ? C.cats.map((c) => (c.length > 14 ? c.slice(0, 13) + '…' : c)) : [];
    const lsz = labs.length > 8 ? 6.5 : 7.5;
    const rot = labs.length && labs.reduce((a, t) => a + W(t, F.reg, lsz) + 4, 0) > (cw - 26) * 0.95;
    const TH = (50 * Math.PI) / 180;
    const drop = rot ? Math.max(...labs.map((t) => W(t, F.reg, lsz))) * Math.sin(TH) : 0;
    const H = 10 + ch + 34 + drop + capLines.length * LEAD + 12;
    need(H);
    y -= 10;
    const ax = ML + (TW - cw) / 2 + 26, aw = cw - 26, top = y, ay = y - ch; // axis box: x from ax, y from ay to top
    const series = C.series || [];
    let ys = series.flatMap((s) => s.y);
    if (C.bands) ys = ys.concat(C.bands.flatMap(([a, bb]) => [...a, ...bb]));
    if (C.kind === 'bars') ys = ys.concat([0]);
    if (series.some((s) => s.fill)) ys = ys.concat([0]);
    let lo = Math.min(...ys.filter(Number.isFinite)), hi = Math.max(...ys.filter(Number.isFinite));
    const pad = (hi - lo) * 0.05 || 1; lo -= C.kind === 'bars' && lo >= 0 ? 0 : pad; hi += pad;
    const T = nice(lo, hi, 6);
    lo = Math.min(lo, T.ticks[0]); hi = Math.max(hi, T.ticks[T.ticks.length - 1]);
    const Y = (v) => ay + (v - lo) / (hi - lo) * ch;
    const n = C.kind === 'bars' ? C.cats.length : C.x.length;
    const X = C.kind === 'bars' ? (i) => ax + (i + 0.5) * aw / n : (i) => ax + (n > 1 ? i / (n - 1) : 0.5) * aw;
    const path = (pts) => pts.map(([x, yy], i) => `${i ? 'L' : 'M'}${(x - ax).toFixed(2)} ${(top - yy).toFixed(2)}`).join(' ');
    const svg = (d, o) => page.drawSvgPath(d, { x: ax, y: top, ...o });
    // bands and fills first
    for (const [a, bb, shade] of C.bands || []) {
      const pts = a.map((v, i) => [X(i), Y(v)]).concat(bb.map((v, i) => [X(i), Y(v)]).reverse());
      svg(path(pts) + ' Z', { color: rgb(shade, shade, shade + 0.02), borderWidth: 0 });
    }
    const step = Math.max(1, Math.floor(n / 360));
    const idx = []; for (let i = 0; i < n; i += step) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    if (C.kind !== 'bars') for (const s of series) if (s.fill) {
      const pts = [[X(0), Y(0)], ...idx.map((i) => [X(i), Y(s.y[i])]), [X(n - 1), Y(0)]];
      svg(path(pts) + ' Z', { color: rgb(0.97, 0.86, 0.86), borderWidth: 0 });
    }
    // zero line and ticks
    if (lo < 0 && hi > 0) page.drawLine({ start: { x: ax, y: Y(0) }, end: { x: ax + aw, y: Y(0) }, thickness: 0.3, color: rgb(0.6, 0.6, 0.6) });
    for (const t of T.ticks) {
      const yy = Y(t); if (yy < ay - 0.5 || yy > top + 0.5) continue;
      page.drawLine({ start: { x: ax, y: yy }, end: { x: ax + 3, y: yy }, thickness: 0.4, color: K });
      page.drawLine({ start: { x: ax + aw - 3, y: yy }, end: { x: ax + aw, y: yy }, thickness: 0.4, color: K });
      const s = fmtTick(t, T.step); page.drawText(s, { x: ax - 4 - W(s, F.reg, 8), y: yy - 2.6, size: 8, font: F.reg });
    }
    if (C.ylabel) page.drawText(C.ylabel, { x: ML + (TW - cw) / 2 - 6, y: ay + ch / 2 - W(C.ylabel, F.reg, 8.5) / 2, size: 8.5, font: F.reg, rotate: degrees(90) });
    // x ticks
    if (C.kind === 'bars') {
      labs.forEach((s, i) => {
        const w = W(s, F.reg, lsz);
        if (rot) page.drawText(s, { x: X(i) - w * Math.cos(TH) + 2, y: ay - 7 - w * Math.sin(TH), size: lsz, font: F.reg, rotate: degrees(50) });
        else page.drawText(s, { x: X(i) - w / 2, y: ay - 11, size: lsz, font: F.reg });
      });
    } else if (C.dates) {
      const D = C.x, y0 = +D[0].slice(0, 4), y1 = +D[n - 1].slice(0, 4);
      const marks = [];
      if (y1 - y0 >= 2) { const every = Math.ceil((y1 - y0 + 1) / 8); D.forEach((d, i) => { if (i > 0 && d.slice(0, 4) !== D[i - 1].slice(0, 4) && (+d.slice(0, 4) - y0) % every === 0) marks.push([i, d.slice(0, 4)]); }); }
      else { const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; D.forEach((d, i) => { if (i > 0 && d.slice(5, 7) !== D[i - 1].slice(5, 7) && (+d.slice(5, 7) - 1) % 3 === 0) marks.push([i, `${MN[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`]); }); }
      for (const [i, s] of marks) { const x = X(i); page.drawLine({ start: { x, y: ay }, end: { x, y: ay + 3 }, thickness: 0.4, color: K }); page.drawText(s, { x: x - W(s, F.reg, 8) / 2, y: ay - 11, size: 8, font: F.reg }); }
    } else {
      const xt = nice(C.x[0], C.x[n - 1], 6);
      for (const t of xt.ticks) { const i = C.x.indexOf(t); if (i < 0) continue; const x = X(i); page.drawLine({ start: { x, y: ay }, end: { x, y: ay + 3 }, thickness: 0.4, color: K }); const s = String(t); page.drawText(s, { x: x - W(s, F.reg, 8) / 2, y: ay - 11, size: 8, font: F.reg }); }
    }
    if (C.xlabel) page.drawText(C.xlabel, { x: ax + aw / 2 - W(C.xlabel, F.reg, 8.5) / 2, y: ay - 23, size: 8.5, font: F.reg });
    // data
    if (C.kind === 'bars') {
      const k = series.length, gw = aw / n * 0.7, bw = gw / k;
      series.forEach((s, j) => s.y.forEach((v, i) => {
        const x = X(i) - gw / 2 + j * bw + bw * 0.08, y0 = Y(Math.max(0, Math.min(v, hi))), y1 = Y(Math.min(0, v));
        page.drawRectangle({ x, y: Math.min(y0, y1), width: bw * 0.84, height: Math.abs(y0 - y1), color: COL[s.color] || COL.gray, borderWidth: 0 });
      }));
    } else {
      for (const s of series) {
        const pts = idx.filter((i) => Number.isFinite(s.y[i])).map((i) => [X(i), Y(s.y[i])]);
        svg(path(pts), { borderColor: COL[s.color] || K, borderWidth: s.width || 1, borderDashArray: s.dash ? [3, 2] : undefined, borderLineCap: 1 });
      }
    }
    // axis box
    page.drawRectangle({ x: ax, y: ay, width: aw, height: ch, borderColor: K, borderWidth: 0.5 });
    // legend
    const named = series.filter((s) => s.name);
    if (named.length > 1 || C.kind === 'bars') {
      const lw = Math.max(...named.map((s) => W(s.name, F.reg, 8))) + 26, lh = named.length * 10.5 + 5;
      // bar charts: put the legend over the lower half of the bars
      const half = (a0, a1) => Math.max(...series.flatMap((q) => q.y.slice(a0, a1)).filter(Number.isFinite), -Infinity);
      const right = C.kind === 'bars' && half(0, Math.ceil(n / 2)) > half(Math.ceil(n / 2), n);
      const lx = right ? ax + aw - 6 - lw : ax + 6, ly = top - 6 - lh;
      page.drawRectangle({ x: lx, y: ly, width: lw, height: lh, color: rgb(1, 1, 1), borderColor: K, borderWidth: 0.4 });
      named.forEach((s, i) => {
        const yy = top - 6 - 10.5 * (i + 1) + 1;
        if (C.kind === 'bars') page.drawRectangle({ x: lx + 4, y: yy, width: 12, height: 5, color: COL[s.color] || COL.gray });
        else page.drawLine({ start: { x: lx + 4, y: yy + 2.5 }, end: { x: lx + 17, y: yy + 2.5 }, thickness: s.width || 1, color: COL[s.color] || K, dashArray: s.dash ? [3, 2] : undefined });
        page.drawText(s.name, { x: lx + 21, y: yy, size: 8, font: F.reg });
      });
    }
    y = ay - (C.xlabel ? 30 : 18) - drop;
    capLines.forEach((ln) => { y -= LEAD; drawLine(ln, capLines.length === 1 ? ML + (TW - ln.w) / 2 : ML, y, BODY, capLines.length > 1); });
    y -= 12;
  }

  return pdf.save();
}
