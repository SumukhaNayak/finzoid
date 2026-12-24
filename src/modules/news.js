// News and Sentiment: latest market headlines, their tone (FinBERT and Loughran-McDonald) and the market's reaction.
import { h, panel, chartBox, kpis, select, seg, table, read, debounce } from '../lib/ui.js';
import { draw, colors, bars, dots, line, withAlpha } from '../lib/chart.js';
import { load } from '../lib/data.js';
import * as M from '../lib/math.js';
import { label } from './news2.js';
import { fmt, pct, spct, int } from '../lib/format.js';

export const meta = {
  title: 'News and Sentiment',
  sub: 'Latest Indian market headlines, the tone of each one scored by a finance language model, and how the market moved after it.',
  tabs: [['feed', 'Latest news'], ['pulse', 'Sentiment pulse'], ['study', 'Does news move prices?'], ['analyse', 'Try the analyser'], ['label', 'Test the models']],
};

export async function render(root, tab, params = {}) {
  return { feed, pulse, study, analyse, label }[tab](root, params);
}

const CITE = 'Tone: FinBERT (Araci 2019; ProsusAI/finbert, trained on financial news) and the Loughran and McDonald (2011) finance word lists with a short market-headline extension. Reaction: event-study abnormal return, stock minus beta × NIFTY 50 (MacKinlay 1997). Headlines link to their publishers. Implementation: Sumukha K Nayak.';
const toneWord = (s) => (s > 0.25 ? 'Positive' : s < -0.25 ? 'Negative' : 'Neutral');
const toneCls = (s) => (s > 0.25 ? 'pos' : s < -0.25 ? 'neg' : 'neu');
const fdt = (iso) => { const d = new Date(iso); return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }); };

function toneBar(s) {
  const w = Math.abs(s) * 50;
  return h('div', { class: 'tone', title: `FinBERT tone ${s.toFixed(2)} (from −1 negative to +1 positive)` },
    h('div', { class: 'tone-track' }, h('div', { class: 'tone-mid' }), h('div', { class: `tone-fill ${toneCls(s)}`, style: { width: w + '%', left: s >= 0 ? '50%' : 50 - w + '%' } })),
    h('span', { class: `tone-v ${toneCls(s)}` }, (s > 0 ? '+' : '') + s.toFixed(2)));
}
function reaction(x, pxLast) {
  if (x.rx && x.rx.length) {
    return h('div', { class: 'rx' }, ...x.rx.map(([c, r, ab, b]) => h('span', { class: 'rx-i', title: `Return on ${x.ev}: ${spct(r, 2)}. Beta ${b}. Abnormal = return − beta × NIFTY.` },
      h('b', {}, c), ' ', h('span', { class: r >= 0 ? 'pos' : 'neg' }, spct(r, 1)), h('span', { class: 'faint' }, ' abn '), h('span', { class: ab >= 0 ? 'pos' : 'neg' }, spct(ab, 1)))));
  }
  if (!x.ev || x.ev > pxLast) return h('span', { class: 'faint', title: 'The first session after this headline is newer than the price data in this build' }, 'awaiting close');
  if (x.mkt != null && (x.mac.length || x.sec.length)) return h('span', { class: 'rx-i', title: `NIFTY 50 on ${x.ev}` }, 'NIFTY ', h('span', { class: x.mkt >= 0 ? 'pos' : 'neg' }, spct(x.mkt, 2)));
  return h('span', { class: 'faint' }, '–');
}

// ------------------------------------------------------------------ Latest news
async function feed(root, params) {
  const N = await load('news');
  const items = N.items;
  const now = new Date(N.built);
  const within = (hrs) => items.filter((x) => now - new Date(x.time) <= hrs * 3600e3);
  const avg = (a) => (a.length ? M.mean(a.map((x) => x.s)) : null);
  const d1 = within(24), d7 = within(24 * 7);
  const mood = avg(d1.length >= 5 ? d1 : d7);
  const k = kpis([
    { l: 'Market mood (last 24 h)', v: mood == null ? '–' : toneWord(mood), tone: mood > 0.1 ? 'pos' : mood < -0.1 ? 'neg' : '', d: mood == null ? '' : `average tone ${mood.toFixed(2)} over ${d1.length >= 5 ? d1.length : d7.length} headlines` },
    { l: 'Average tone, 7 days', v: avg(d7) == null ? '–' : avg(d7).toFixed(2) },
    { l: 'Positive / negative (7 days)', v: `${d7.filter((x) => x.s > 0.25).length} / ${d7.filter((x) => x.s < -0.25).length}` },
    { l: 'Headlines collected', v: int(items.length), d: `updated ${fdt(N.built)}` },
  ]);
  const st = { q: (params?.q || '').toLowerCase(), src: 'all', tag: 'all', tone: 'all', days: params?.q ? 9999 : 7 };
  const srcs = [...new Set(items.map((x) => x.source))].sort();
  const tags = [...new Set(items.flatMap((x) => [...x.mac, ...x.sec]))].sort();
  const q = h('input', { type: 'search', placeholder: 'Search headlines or a company…', 'aria-label': 'Search', value: params?.q || '' });
  q.addEventListener('input', debounce(() => { st.q = q.value.trim().toLowerCase(); upd(); }, 100));
  const pF = panel({ title: 'Headlines', badge: 'live', span: 12, flush: true });
  const ctl = h('div', { class: 'controls row', style: { padding: '12px 14px' } },
    h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Search')), q),
    select({ label: 'Theme or sector', options: [['all', 'All'], ...tags], value: st.tag, onChange: (v) => { st.tag = v; upd(); } }),
    select({ label: 'Tone', options: [['all', 'All'], ['pos', 'Positive'], ['neg', 'Negative'], ['neu', 'Neutral']], value: st.tone, onChange: (v) => { st.tone = v; upd(); } }),
    select({ label: 'Source', options: [['all', 'All'], ...srcs], value: st.src, onChange: (v) => { st.src = v; upd(); } }),
    seg({ label: 'Period', options: [[1, '24 h'], [7, '7 days'], [9999, 'All']], value: st.days, onChange: (v) => { st.days = +v; upd(); } }));
  const list = h('div', { class: 'news-list' });
  pF.body.append(ctl, list);
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, pF.el),
    h('p', { class: 'desc', html: `<b>How to read a row.</b> The bar is the headline's tone from FinBERT, from −1 (negative) to +1 (positive). The tags show which companies, sectors and economic themes it mentions. The last column shows how the market moved in the first trading session after the headline: for a company, its return and its <b>abnormal</b> return (the part not explained by the market that day); for macro news, the NIFTY 50 move. Prices in this build run to ${N.px_last}. Many things move a price on any day, so one reaction does not prove the news caused it.` }),
    h('p', { class: 'desc' }, CITE)));
  const upd = () => {
    const rows = items.filter((x) => (now - new Date(x.time) <= st.days * 864e5)
      && (st.src === 'all' || x.source === st.src) && (st.tag === 'all' || x.mac.includes(st.tag) || x.sec.includes(st.tag))
      && (st.tone === 'all' || toneCls(x.s) === st.tone) && (!st.q || x.title.toLowerCase().includes(st.q) || x.cos.some((c) => c.toLowerCase().includes(st.q))));
    list.innerHTML = '';
    if (!rows.length) { list.append(h('p', { class: 'desc', style: { padding: '14px' } }, 'No headlines match these filters.')); return; }
    rows.slice(0, 250).forEach((x) => list.append(h('div', { class: 'news-row' },
      h('div', { class: 'news-meta' }, h('span', { class: 'mono' }, fdt(x.time)), h('span', {}, x.source)),
      h('div', { class: 'news-main' },
        h('a', { href: x.link, target: '_blank', rel: 'noopener noreferrer', class: 'news-t' }, x.title),
        h('div', { class: 'tags' }, ...x.cos.map((c) => h('span', { class: 'tag co' }, c)), ...x.sec.map((s) => h('span', { class: 'tag' }, s)), ...x.mac.map((m) => h('span', { class: 'tag mac' }, m)))),
      toneBar(x.s),
      h('div', { class: 'news-rx' }, reaction(x, N.px_last)))));
    if (rows.length > 250) list.append(h('p', { class: 'desc', style: { padding: '10px 14px' } }, `Showing the latest 250 of ${rows.length}. Narrow the filters to see others.`));
  };
  upd();
}

// ------------------------------------------------------------------ Sentiment pulse
async function pulse(root) {
  const N = await load('news');
  const c = colors();
  const D = N.daily.filter((r) => r[2] >= 3);
  const p1 = panel({ title: 'Daily news tone and NIFTY 50', sub: 'days with at least 3 headlines', badge: 'live', span: 12 });
  const c1 = chartBox(), c1b = chartBox();
  p1.body.append(h('div', { class: 'grid' }, h('div', { class: 's6' }, c1), h('div', { class: 's6' }, c1b)));
  const p2 = panel({ title: 'Tone vs market move', badge: 'live', span: 6 });
  const seg2 = seg({ options: [['same', 'Same day'], ['next', 'Next day']], value: 'same', onChange: (v) => drawSc(v) });
  const c2 = chartBox(); const note2 = h('p', { class: 'desc' });
  p2.body.append(seg2, c2, note2);
  const p3 = panel({ title: 'Sector tone', sub: 'average FinBERT tone of headlines that mention each sector', badge: 'live', span: 6 });
  const c3 = chartBox(); p3.body.append(c3);
  const p4 = panel({ title: 'Economic themes in the news', sub: 'tone and the usual route to Indian markets', badge: 'live', span: 12, flush: true });
  p4.body.append(table({ columns: [
    { key: 0, label: 'Theme' }, { key: 2, label: 'Headlines', num: true },
    { key: 1, label: 'Average tone', num: true, fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(2), cls: (v) => (v > 0.1 ? 'pos' : v < -0.1 ? 'neg' : '') },
    { key: 3, label: 'How it usually reaches markets (textbook link, not a forecast)', cls: 'wrap', nosort: true },
  ], rows: N.themes.map((r) => Object.assign({}, r)), maxHeight: 0, initialSort: [2, -1] }));
  root.append(h('div', { class: 'stack' }, h('div', { class: 'grid' }, p1.el, p2.el, p3.el, p4.el), h('p', { class: 'desc' }, CITE)));
  const d = D.map((r) => r[0]);
  draw(c1, [bars(d, D.map((r) => r[1]), 'Average tone', D.map((r) => (r[1] >= 0 ? withAlpha(c.pos, 0.8) : withAlpha(c.neg, 0.8))), { hovertemplate: '%{x}<br>Tone %{y:.2f}<extra></extra>' })],
    { yaxis: { title: { text: 'Average headline tone' }, range: [-1, 1] }, showlegend: false, bargap: 0.25 });
  draw(c1b, [bars(d, D.map((r) => (r[3] == null ? null : r[3] * 100)), 'NIFTY 50 return', D.map((r) => (r[3] >= 0 ? withAlpha(c.pos, 0.55) : withAlpha(c.neg, 0.55))), { hovertemplate: '%{x}<br>NIFTY %{y:.2f}%<extra></extra>' })],
    { yaxis: { title: { text: 'NIFTY 50 return that day (%)' } }, showlegend: false, bargap: 0.25 });
  const drawSc = (mode) => {
    const j = mode === 'same' ? 3 : 4;
    const pts = D.filter((r) => r[j] != null);
    const x = pts.map((r) => r[1]), y = pts.map((r) => r[j] * 100);
    const rho = pts.length > 3 ? M.corr(x, y) : NaN;
    const f = pts.length > 3 ? M.linfit(x, y) : null;
    const xs = [Math.min(...x), Math.max(...x)];
    draw(c2, [dots(x, y, 'Day', c.accent, { text: pts.map((r) => r[0]), hovertemplate: '%{text}<br>Tone %{x:.2f}<br>NIFTY %{y:.2f}%<extra></extra>' }), ...(f ? [line(xs, xs.map((v) => f.a + f.b * v), 'Fitted line', c.c[0])] : [])],
      { xaxis: { title: { text: 'Average tone of that day\'s headlines' } }, yaxis: { title: { text: `NIFTY 50 return, ${mode === 'same' ? 'same' : 'next'} day (%)` } } });
    const t = pts.length > 3 ? rho * Math.sqrt((pts.length - 2) / (1 - rho * rho)) : NaN;
    note2.innerHTML = `Correlation <b>${isFinite(rho) ? rho.toFixed(2) : '–'}</b> over <b>${pts.length}</b> days (t ≈ ${isFinite(t) ? t.toFixed(1) : '–'}). ${mode === 'same' ? 'Same-day links are expected: reporters describe what the market did, so tone partly follows price.' : 'The next-day link is the one a trader would care about. With about a month of headlines the sample is small, so treat any pattern as a hint, not proof.'}`;
  };
  drawSc('same');
  const S = N.sectors.slice().sort((a, b) => a[1] - b[1]);
  draw(c3, [bars(S.map((r) => r[1]), S.map((r) => `${r[0]} (${r[2]})`), 'Tone', S.map((r) => (r[1] >= 0 ? withAlpha(c.pos, 0.8) : withAlpha(c.neg, 0.8))), { orientation: 'h', hovertemplate: '%{y}: %{x:.2f}<extra></extra>' })],
    { xaxis: { title: { text: 'Average tone' }, range: [-1, 1] }, showlegend: false, margin: { l: 110 } });
}

// ------------------------------------------------------------------ Event study
async function study(root) {
  const N = await load('news');
  const c = colors();
  const ev = [];
  N.items.forEach((x) => (x.rx || []).forEach(([co, r, ab, b]) => ev.push({ co, r, ab, b, s: x.s, title: x.title, day: x.ev, src: x.source, link: x.link })));
  const pos = ev.filter((e) => e.s > 0.25), neg = ev.filter((e) => e.s < -0.25), neu = ev.filter((e) => Math.abs(e.s) <= 0.25);
  const avg = (a) => (a.length ? M.mean(a.map((e) => e.ab)) : null);
  const hit = (a, sign) => (a.length ? a.filter((e) => Math.sign(e.ab) === sign).length / a.length : null);
  const k = kpis([
    { l: 'Company news with a measured reaction', v: int(ev.length) },
    { l: 'Avg abnormal return, positive news', v: avg(pos) == null ? '–' : spct(avg(pos), 2), tone: avg(pos) > 0 ? 'pos' : 'neg', d: `${pos.length} cases · ${hit(pos, 1) == null ? '–' : pct(hit(pos, 1), 0)} moved up` },
    { l: 'Avg abnormal return, negative news', v: avg(neg) == null ? '–' : spct(avg(neg), 2), tone: avg(neg) < 0 ? 'pos' : 'neg', d: `${neg.length} cases · ${hit(neg, -1) == null ? '–' : pct(hit(neg, -1), 0)} moved down` },
    { l: 'Avg abnormal return, neutral news', v: avg(neu) == null ? '–' : spct(avg(neu), 2), d: `${neu.length} cases` },
  ]);
  const p1 = panel({ title: 'Headline tone vs abnormal return', sub: 'one dot per company mention', badge: 'live', span: 7 });
  const c1 = chartBox('tall'); p1.body.append(c1);
  const p2 = panel({ title: 'Method', span: 5 });
  p2.body.append(read(
    '<b>Event day</b>: the first trading session after the headline. If it came out before 3:30 pm IST, that same day; otherwise the next trading day.',
    '<b>Abnormal return</b> = stock return − β × NIFTY 50 return, with β estimated from the 250 trading days before the event. This removes the part of the move that was just the whole market.',
    '<b>Reading the result</b>: if tone carries information, positive headlines should have positive abnormal returns on average and negative ones negative. A month of headlines gives a few dozen cases, so the averages are noisy. Some headlines also report a move that already happened ("shares jump 5%"), which flatters the link.',
    'This is the classic event-study design of MacKinlay (1997), applied to news tone as in Tetlock (2007).'));
  const p3 = panel({ title: 'All measured cases', badge: 'live', span: 12, flush: true });
  p3.body.append(table({ columns: [
    { key: 'day', label: 'Event day' }, { key: 'co', label: 'Stock' },
    { key: 's', label: 'Tone', num: true, fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(2), cls: (v) => (v > 0.25 ? 'pos' : v < -0.25 ? 'neg' : '') },
    { key: 'r', label: 'Return', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'ab', label: 'Abnormal', num: true, fmt: (v) => spct(v, 2), cls: (v) => (v >= 0 ? 'pos' : 'neg') },
    { key: 'b', label: 'Beta', num: true, fmt: (v) => fmt(v, 2) },
    { key: 'title', label: 'Headline', cls: 'wrap', fmt: (v, r) => h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer' }, v) },
  ], rows: ev, maxHeight: 480, initialSort: ['day', -1] }));
  root.append(h('div', { class: 'stack' }, k, h('div', { class: 'grid' }, p1.el, p2.el, p3.el), h('p', { class: 'desc' }, CITE)));
  const f = ev.length > 3 ? M.linfit(ev.map((e) => e.s), ev.map((e) => e.ab * 100)) : null;
  draw(c1, [dots(ev.map((e) => e.s), ev.map((e) => e.ab * 100), 'Case', c.accent, { text: ev.map((e) => `${e.co} · ${e.day}`), hovertemplate: '%{text}<br>Tone %{x:.2f}<br>Abnormal %{y:.2f}%<extra></extra>' }),
    ...(f ? [line([-1, 1], [f.a - f.b, f.a + f.b], 'Fitted line', c.c[0])] : [])],
  { xaxis: { title: { text: 'FinBERT tone of the headline' }, range: [-1.05, 1.05] }, yaxis: { title: { text: 'Abnormal return on event day (%)' } } });
}

// ------------------------------------------------------------------ Analyser
async function analyse(root) {
  const L = await load('lexicon');
  const POS = new Set([...L.pos, ...L.xpos]), NEG = new Set([...L.neg, ...L.xneg]), NOT = new Set(L.negators);
  const XP = new Set(L.xpos), XN = new Set(L.xneg);
  const phrases = [...L.xpos, ...L.xneg].filter((p) => p.includes(' '));
  const ta = h('textarea', { rows: 5, 'aria-label': 'Text to analyse', placeholder: 'Paste a headline or a paragraph…' });
  ta.value = 'Sensex slumps 900 points as FPI outflows deepen and the rupee hits a record low; IT stocks gain on weak rupee';
  const out = h('div');
  const k = kpis([]);
  const p1 = panel({ title: 'Type or paste any financial text', badge: 'live', span: 12 });
  p1.body.append(ta, k, out);
  const p2 = panel({ title: 'How this works', span: 12 });
  p2.body.append(read(
    'This box uses the <b>Loughran–McDonald</b> finance word lists (2,350 negative and 352 positive words, built from company annual reports), plus a short extension for market headlines such as "rally" and "slump" (marked with *). A negating word such as "not" or "despite" within three words before flips the sign.',
    '<b>Score</b> = (positive hits − negative hits) ÷ all hits, from −1 to +1. It is fully transparent: every word that counted is highlighted.',
    'The headlines on the other tabs are scored with <b>FinBERT</b>, a neural network that reads the whole sentence. It handles context the word list cannot ("profit falls less than feared" is good news), but it is too large to run inside the app, so it is applied when the data is built.',
    'Word lists from the R package lexicon (Rinker), derived from Loughran and McDonald (2011), "When is a liability not a liability?", Journal of Finance 66(1). Implementation: Sumukha K Nayak.'));
  root.append(h('div', { class: 'stack' }, h('div', { class: 'grid' }, p1.el, p2.el)));
  const run = () => {
    const text = ta.value;
    const parts = text.split(/([A-Za-z][A-Za-z'\-&]*)/);
    const lower = parts.map((p) => p.toLowerCase());
    let s = 0, n = 0, np = 0, nn = 0;
    const words = []; for (let i = 1; i < parts.length; i += 2) words.push(i);
    const marks = new Map();
    words.forEach((pi, wi) => {
      const w = lower[pi];
      let v = POS.has(w) ? 1 : NEG.has(w) ? -1 : 0;
      if (!v) return;
      const prev = words.slice(Math.max(0, wi - 3), wi).map((j) => lower[j]);
      const flipped = prev.some((p) => NOT.has(p));
      if (flipped) v = -v;
      s += v; n++; v > 0 ? np++ : nn++;
      marks.set(pi, { v, flipped, ext: XP.has(w) || XN.has(w) });
    });
    const joined = ' ' + words.map((j) => lower[j]).join(' ') + ' ';
    phrases.forEach((ph) => { if (joined.includes(' ' + ph + ' ')) { const v = XP.has(ph) ? 1 : -1; s += v; n++; v > 0 ? np++ : nn++; } });
    const score = n ? s / n : 0;
    k.update([
      { l: 'Score', v: (score > 0 ? '+' : '') + score.toFixed(2), tone: score > 0.1 ? 'pos' : score < -0.1 ? 'neg' : '' },
      { l: 'Reading', v: toneWord(score) }, { l: 'Positive words', v: String(np) }, { l: 'Negative words', v: String(nn) },
    ]);
    out.innerHTML = '';
    const para = h('p', { class: 'analysed' });
    parts.forEach((p, i) => {
      const m = marks.get(i);
      para.append(m ? h('mark', { class: m.v > 0 ? 'mpos' : 'mneg', title: (m.flipped ? 'sign flipped by a negating word · ' : '') + (m.ext ? 'market-headline extension' : 'Loughran–McDonald list') }, p + (m.ext ? '*' : '')) : p);
    });
    out.append(para);
  };
  ta.addEventListener('input', debounce(run, 120));
  run();
}
