// News: hand-label headlines and measure how often FinBERT and the word lists agree with a human.
import { h, panel, kpis, table, read, button, downloadCSV } from '../lib/ui.js';
import { load } from '../lib/data.js';

const KEY = 'finzoid-labels';
const CLS = ['Negative', 'Neutral', 'Positive'];
const fbClass = (s) => (s > 0.25 ? 2 : s < -0.25 ? 0 : 1);
const lmClass = (s) => (s > 0 ? 2 : s < 0 ? 0 : 1);
const getL = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const setL = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* private mode */ } };

function scores(pairs) {
  // pairs: [[truth, predicted]]
  const cm = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const [t, p] of pairs) cm[t][p]++;
  const n = pairs.length;
  const acc = n ? (cm[0][0] + cm[1][1] + cm[2][2]) / n : null;
  const f1 = [0, 1, 2].map((k) => {
    const tp = cm[k][k], fp = cm[0][k] + cm[1][k] + cm[2][k] - tp, fn = cm[k][0] + cm[k][1] + cm[k][2] - tp;
    return tp ? (2 * tp) / (2 * tp + fp + fn) : 0;
  });
  return { cm, acc, macroF1: n ? (f1[0] + f1[1] + f1[2]) / 3 : null, n };
}

export async function label(root) {
  const N = await load('news');
  const items = N.items.slice().sort((a, b) => (a.time < b.time ? 1 : -1));
  const key = (x) => x.link || x.title;
  let L = getL();
  const k = kpis([]);
  const pQ = panel({ title: 'Label this headline', sub: 'Would a market reader see it as good, bad or neutral for the company or market named?', span: 12 });
  const pS = panel({ title: 'How well do the models agree with you?', span: 12, flush: true });
  const note = read('FinBERT was trained on English financial news from other markets, so its accuracy on Indian headlines has to be measured, not assumed. Label a few hundred headlines here and this page reports accuracy and macro-F1 for FinBERT and for the Loughran–McDonald word lists against your labels, with the confusion matrix. Labels stay in this browser; export them to keep them or to share them for a combined test set.',
    'A useful target is 300 labels: with that many, a 95% confidence interval on accuracy is about ±5 percentage points.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pQ.el, pS.el, h('div', { class: 's12' }, note)));
  const next = () => items.find((x) => L[key(x)] == null);
  function paintQ() {
    pQ.body.innerHTML = '';
    const x = next();
    if (!x) { pQ.body.append(read('Every headline in the archive is labelled. New ones arrive every 3 hours.')); return; }
    const go = (v) => { L[key(x)] = v; setL(L); paintQ(); paintS(); };
    pQ.body.append(h('div', { class: 'lab-q' }, h('div', { class: 'lab-t' }, x.title), h('div', { class: 'sub' }, `${x.source} · ${String(x.time).slice(0, 10)}`)),
      h('div', { class: 'lab-b' }, button('Negative (1)', () => go(0), 'neg-btn'), button('Neutral (2)', () => go(1)), button('Positive (3)', () => go(2), 'pos-btn'), button('Skip', () => go(-1), 'ghost sm')));
  }
  function paintS() {
    const lab = items.filter((x) => L[key(x)] != null && L[key(x)] >= 0);
    const fb = scores(lab.map((x) => [L[key(x)], fbClass(x.s)]));
    const lm = scores(lab.map((x) => [L[key(x)], lmClass(x.lm)]));
    const ci = fb.n ? 1.96 * Math.sqrt(fb.acc * (1 - fb.acc) / fb.n) : null;
    k.update([
      { l: 'Your labels', v: String(lab.length), d: 'target 300' },
      { l: 'FinBERT accuracy', v: fb.acc == null ? '–' : (fb.acc * 100).toFixed(1) + '%', d: ci == null ? '' : `± ${(ci * 100).toFixed(1)} pts (95%)` },
      { l: 'FinBERT macro-F1', v: fb.macroF1 == null ? '–' : fb.macroF1.toFixed(3) },
      { l: 'Word-list accuracy', v: lm.acc == null ? '–' : (lm.acc * 100).toFixed(1) + '%', d: `macro-F1 ${lm.macroF1 == null ? '–' : lm.macroF1.toFixed(3)}` },
    ]);
    pS.body.innerHTML = '';
    if (!lab.length) { pS.body.append(read('Scores appear after your first label.')); return; }
    const rows = [];
    for (const [name, s] of [['FinBERT', fb], ['Word lists', lm]]) for (let t = 0; t < 3; t++) rows.push({ m: name, t: CLS[t], p0: s.cm[t][0], p1: s.cm[t][1], p2: s.cm[t][2] });
    pS.body.append(table({ columns: [{ key: 'm', label: 'Model' }, { key: 't', label: 'Your label' }, { key: 'p0', label: 'Model: negative', num: true }, { key: 'p1', label: 'Model: neutral', num: true }, { key: 'p2', label: 'Model: positive', num: true }], rows, maxHeight: 0 }),
      h('div', { style: { padding: '8px 12px', display: 'flex', gap: '8px' } },
        button('Export labels (CSV)', () => downloadCSV('finzoid_headline_labels.csv', lab.map((x) => [String(x.time).slice(0, 10), x.source, x.title, CLS[L[key(x)]], CLS[fbClass(x.s)], CLS[lmClass(x.lm)], x.s, x.lm]), ['date', 'source', 'headline', 'your_label', 'finbert', 'word_lists', 'finbert_score', 'lexicon_score']), 'sm'),
        button('Clear my labels', () => { if (confirm('Delete all your labels from this browser?')) { L = {}; setL(L); paintQ(); paintS(); } }, 'sm ghost')));
  }
  const keys = (e) => {
    if (!root.isConnected) { window.removeEventListener('keydown', keys); return; }
    if (e.target.matches('input, textarea, select')) return;
    const x = next(); if (!x) return;
    if (['1', '2', '3'].includes(e.key) && document.activeElement?.tagName !== 'INPUT') { e.stopImmediatePropagation(); L[key(x)] = +e.key - 1; setL(L); paintQ(); paintS(); }
  };
  window.addEventListener('keydown', keys, true);
  paintQ(); paintS();
  return () => window.removeEventListener('keydown', keys, true);
}
