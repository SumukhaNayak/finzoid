// Watchlist, price alerts and settings. Saved in this browser and, when signed in, to the account.
import { h, panel, kpis, table, button, read, chartBox } from '../lib/ui.js';
import { draw, colors, line, bars } from '../lib/chart.js';
import { load } from '../lib/data.js';
import { spct, pct, rs } from '../lib/format.js';
import { getMe, setMe, toggleWatch, resetMe } from '../lib/store.js';
import { saveText } from '../lib/native.js';
import { cloudOn, currentUser, signIn, signOut, signInGoogle, savedProviders } from '../lib/cloud.js';
import { isApp } from '../lib/native.js';

export const meta = { title: 'My FinZoid', sub: 'Your watchlist and settings. Saved in this browser, no account needed.', tabs: [['watch', 'Watchlist'], ['port', 'My portfolio'], ['alerts', 'Price alerts'], ['settings', 'Settings and backup']] };

export async function render(root, tab) {
  return tab === 'settings' ? settings(root) : tab === 'port' ? portfolio(root) : tab === 'alerts' ? alerts(root) : watch(root);
}

// Summary numbers for one series from its adjusted closes.
async function summary(t, cal) {
  const r = await load('portal/px/' + t);
  const a = r.a.map((x, i) => x ?? r.c[i]);
  // during market hours, today's delayed price is the newest point
  const L = await import('../lib/live.js'); await L.ready();
  const q = L.quote(t), lastD = cal[r.s + a.length - 1];
  let liveTs = null;
  if (q && q.date > lastD) { a.push(q.p); r.c = [...r.c, q.p]; cal = [...cal.slice(0, r.s + a.length - 1), q.date]; liveTs = L.timeLabel(q.ts, 'in') + (q.open ? '' : ' (close)'); }
  let n = a.length - 1; while (n > 0 && a[n] == null) n--;
  const back = (k) => { let i = n - k; while (i > 0 && a[i] == null) i--; return i >= 0 && a[i] ? a[n] / a[i] - 1 : null; };
  const lr = [];
  for (let i = Math.max(1, n - 251); i <= n; i++) if (a[i] && a[i - 1]) lr.push(Math.log(a[i] / a[i - 1]));
  const m = lr.reduce((s, x) => s + x, 0) / lr.length;
  const sd = Math.sqrt(lr.reduce((s, x) => s + (x - m) ** 2, 0) / (lr.length - 1));
  let peak = -Infinity, mdd = 0;
  for (let i = Math.max(0, n - 251); i <= n; i++) if (a[i]) { peak = Math.max(peak, a[i]); mdd = Math.min(mdd, a[i] / peak - 1); }
  return { t, date: cal[r.s + n], live: liveTs, close: r.c[n] ?? a[n], d1: back(1), m1: back(21), y1: back(252), vol: sd * Math.sqrt(252), mdd };
}

async function watch(root) {
  const [uni, cal] = await Promise.all([load('portal/universe'), load('portal/cal')]);
  const U = new Map(uni.series.map((u) => [u.t, u]));
  const me = getMe();
  const k = kpis([]);
  const pW = panel({ title: me.name ? `${me.name}'s watchlist` : 'Watchlist', sub: 'Click a row to open its quote page', badge: 'live', span: 12, flush: true });
  const opts = h('datalist', { id: 'fz-uni' }, ...uni.series.map((u) => h('option', { value: u.t }, `${u.n} (${u.s})`)));
  const add = h('input', { type: 'search', list: 'fz-uni', placeholder: 'Add a stock or index, e.g. TCS', 'aria-label': 'Add to watchlist' });
  const msg = h('span', { class: 'sub' });
  const doAdd = () => {
    const t = add.value.trim().toUpperCase();
    if (!U.has(t)) { msg.textContent = t ? `${t} is not one of the ${U.size} stocks, ETFs and indices on FinZoid.` : ''; return; }
    if (!getMe().watch.includes(t)) toggleWatch(t);
    add.value = ''; msg.textContent = ''; paint();
  };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
  const bar = h('div', { class: 'wl-bar' }, add, opts, button('Add', doAdd, 'primary sm'), msg);
  const box = h('div');
  pW.body.append(bar, box);
  const note = read('Returns use prices adjusted for splits and dividends. Volatility is the annualised standard deviation of daily log returns over the last 252 trading days. While NSE is open, the last price is delayed by about 15 minutes; otherwise it is the latest close.');
  root.append(h('div', { class: 'grid' }, h('div', { class: 's12' }, k), pW.el, h('div', { class: 's12' }, note)));

  async function paint() {
    const list = getMe().watch.filter((t) => U.has(t));
    box.innerHTML = '';
    if (!list.length) { box.append(h('div', { class: 'read', style: { margin: '0 14px 14px' } }, 'Your watchlist is empty. Add a stock or index above.')); k.update([]); return; }
    const rows = (await Promise.all(list.map((t) => summary(t, cal).catch(() => null)))).filter(Boolean);
    const best = rows.slice().sort((a, b) => (b.y1 ?? -9) - (a.y1 ?? -9))[0];
    const calm = rows.slice().sort((a, b) => a.vol - b.vol)[0];
    const up = rows.filter((r) => r.d1 > 0).length;
    k.update([
      { l: 'Series watched', v: String(rows.length), d: rows[0].live ? `delayed price, ${rows[0].live}` : `close of ${rows[0].date}` },
      { l: 'Up on the last day', v: `${up} of ${rows.length}`, tone: up * 2 >= rows.length ? 'pos' : 'neg' },
      { l: 'Best 1-year return', v: spct(best.y1), d: best.t, tone: best.y1 >= 0 ? 'pos' : 'neg' },
      { l: 'Lowest volatility', v: pct(calm.vol), d: calm.t },
    ]);
    const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
    box.append(table({
      columns: [
        { key: 't', label: 'Ticker' },
        { key: 'name', label: 'Name' },
        { key: 'close', label: 'Close', num: true, fmt: (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
        { key: 'd1', label: '1 day', num: true, fmt: (v) => spct(v, 2), cls: tone },
        { key: 'm1', label: '1 month', num: true, fmt: (v) => spct(v), cls: tone },
        { key: 'y1', label: '1 year', num: true, fmt: (v) => spct(v), cls: tone },
        { key: 'vol', label: 'Volatility (1y)', num: true, fmt: (v) => pct(v) },
        { key: 'mdd', label: 'Max fall (1y)', num: true, fmt: (v) => pct(v), cls: () => 'neg' },
        { key: 'x', label: '', nosort: true, fmt: (v, r) => h('span', { class: 'row-act' },
          U.get(r.t) && U.get(r.t).g !== 'Index' ? h('a', { href: `#/stock/analyse?s=${r.t}`, onclick: (e) => e.stopPropagation(), title: 'Dividends, delivery, futures, news and a short-trade planner' }, 'Analyse') : null,
          h('a', { href: `#/data/builder?t=${r.t}`, onclick: (e) => e.stopPropagation(), title: 'Download prices and returns' }, 'Data'),
          h('button', { type: 'button', class: 'btn sm ghost', title: 'Remove from watchlist', onclick: (e) => { e.stopPropagation(); toggleWatch(r.t); paint(); } }, 'Remove')) },
      ],
      rows: rows.map((r) => ({ ...r, name: U.get(r.t).n, x: '' })),
      maxHeight: 0,
      onRowClick: (r) => { location.hash = `#/stock/quote?s=${encodeURIComponent(r.t)}`; },
    }));
  }
  paint();
}

async function settings(root) {
  const me = getMe();
  const pP = panel({ title: 'Display name', span: 6 });
  const name = h('input', { type: 'text', value: me.name, placeholder: 'Your name (optional)', 'aria-label': 'Your name', maxlength: 40 });
  const saved = h('span', { class: 'sub' });
  name.addEventListener('change', () => { setMe({ name: name.value.trim() }); saved.textContent = 'Saved.'; });
  pP.body.append(h('div', { class: 'controls' }, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Display name')), name), saved),
    read('Shown on your watchlist. When you are signed in it is saved to your account with the rest of your data. Your nickname, picture and a few words about you are on the <a href="#/profile">Profile</a> page.'));

  const pD = panel({ title: 'Backup', span: 6 });
  const file = h('input', { type: 'file', accept: 'application/json', style: { display: 'none' } });
  const out = h('span', { class: 'sub' });
  file.addEventListener('change', async () => {
    try {
      const j = JSON.parse(await file.files[0].text());
      if (!Array.isArray(j.watch)) throw new Error('not a FinZoid settings file');
      const lab = j.lab && Array.isArray(j.lab.h) ? { ...j.lab, h: j.lab.h.filter((x) => x && x.id).slice(0, 200) } : null;
      setMe({ name: String(j.name || ''), watch: j.watch.map(String).slice(0, 200), port: Array.isArray(j.port) ? j.port.filter((x) => x && x.t && x.q > 0).slice(0, 200) : getMe().port,
        ...(lab ? { lab, portMerged: !!j.portMerged } : {}), ...(Array.isArray(j.alerts) ? { alerts: j.alerts.slice(0, 200) } : {}) });
      out.textContent = `Imported ${j.watch.length} watchlist entries${lab ? ` and ${lab.h.length} portfolio holdings` : ''}.`; name.value = getMe().name;
    } catch (e) { out.textContent = 'Could not read that file: ' + e.message; }
  });
  pD.body.append(
    read('When you are signed in, your watchlist, holdings, paper accounts and alerts follow your account to every device. You can also keep your own copy: export a file here and import it later.'),
    h('div', { class: 'controls row', style: { marginTop: '10px' } },
      button('Export settings', () => { const m = getMe(); saveText('finzoid-settings.json', JSON.stringify({ name: m.name, watch: m.watch, port: m.port, portMerged: !!m.portMerged, lab: m.lab, alerts: m.alerts }, null, 2), 'application/json'); }, 'primary sm'),
      button('Import settings', () => file.click(), 'sm'), file,
      button('Clear everything', () => { if (confirm('Remove your name, watchlist, portfolio, paper accounts and history from this browser?')) { resetMe(); location.reload(); } }, 'sm ghost'), out));

  const pR = panel({ title: 'Recently viewed', span: 6 });
  const rec = getMe().recent;
  pR.body.append(rec.length ? h('ul', { class: 'plain-list' }, ...rec.map((r) => h('li', {}, h('a', { href: r.href }, r.title)))) : read('Pages you open will appear here.'));

  const pA = panel({ title: 'Accounts', span: 6 });
  if (cloudOn()) {
    const box = h('div');
    pA.body.append(box);
    const paintAcc = async () => {
      box.innerHTML = '';
      const u = await currentUser().catch(() => null);
      if (u) {
        box.append(read(`Signed in as <b>${u.email}</b>${u.app_metadata && u.app_metadata.provider === 'google' ? ' with Google' : ''}. Your watchlist, holdings, paper account, alerts and name are saved to your account and appear on every device where you sign in.`),
          h('div', { style: { marginTop: '8px', display: 'flex', gap: '8px' } }, h('a', { class: 'btn sm', href: '#/profile' }, 'Edit your profile'), button('Sign out', async () => { await signOut(); paintAcc(); }, 'sm')));
      } else {
        const em = h('input', { type: 'email', placeholder: 'you@example.com', 'aria-label': 'Email' });
        const out = h('span', { class: 'sub' });
        const pv = savedProviders();
        if (pv && pv.google) box.append(read('Sign in to save your watchlist, holdings and paper account to your account, so they appear on every device.'),
          h('div', { style: { padding: '8px 0' } }, button('Continue with Google', async () => { try { await signInGoogle(); if (isApp()) out.textContent = 'Opening Google in your browser…'; } catch (e) { out.textContent = 'Could not start Google sign-in: ' + e.message; } }, 'primary sm')));
        box.append(read(pv && pv.google ? 'Or get a one-time sign-in link by email (no password):' : 'Optional: sign in with your email to sync your watchlist and portfolio across devices. We email you a one-time link; there is no password.'),
          h('div', { class: 'wl-bar', style: { padding: '8px 0' } }, em, button('Email me a sign-in link', async () => {
            try { await signIn(em.value.trim()); out.textContent = 'Check your inbox for the link.'; } catch (e) { out.textContent = 'Could not send: ' + e.message; }
          }, 'primary sm'), out));
      }
    };
    paintAcc();
  }
  pA.body.append(read(
    cloudOn() ? 'Without signing in, everything still works and stays on this device.' : 'FinZoid works without an account. Every model runs in your browser, and your watchlist and settings stay on your device.',
    'Shortcuts: <b>Ctrl+K</b> or <b>/</b> to search, <b>?</b> for the keys that open each page.'));
  root.append(h('div', { class: 'grid' }, pP.el, pD.el, pR.el, pA.el));
}

// ------------------------------------------------------------------ portfolio tracker
async function portfolio(root) {
  const [uni, cal] = await Promise.all([load('portal/universe'), load('portal/cal')]);
  const U = new Map(uni.series.map((u) => [u.t, u]));
  const c = colors();
  const k = kpis([]);
  const pA = panel({ title: 'Add a holding', sub: 'Saved to your account', span: 12 });
  const opts = h('datalist', { id: 'fz-uni2' }, ...uni.series.filter((u) => u.g !== 'Index').map((u) => h('option', { value: u.t }, u.n)));
  const iT = h('input', { type: 'search', list: 'fz-uni2', placeholder: 'Ticker, e.g. INFY', 'aria-label': 'Ticker' });
  const iQ = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'Quantity', 'aria-label': 'Quantity' });
  const iP = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'Buy price (Rs)', 'aria-label': 'Buy price' });
  const msg = h('span', { class: 'sub' });
  const add = () => {
    const t = iT.value.trim().toUpperCase(), q = +iQ.value, p = +iP.value;
    if (!U.has(t)) { msg.textContent = `${t || 'That'} is not one of the ${U.size} stocks, ETFs and indices on FinZoid.`; return; }
    if (!(q > 0) || !(p > 0)) { msg.textContent = 'Enter a quantity and a buy price above zero.'; return; }
    const port = getMe().port.slice();
    const ex = port.find((x) => x.t === t);
    if (ex) { ex.p = (ex.p * ex.q + p * q) / (ex.q + q); ex.q += q; } else port.push({ t, q, p });
    setMe({ port }); iT.value = iQ.value = iP.value = ''; msg.textContent = ''; paint();
  };
  pA.body.append(h('div', { class: 'wl-bar' }, iT, opts, iQ, iP, button('Add', add, 'primary sm'), msg),
    read('Buying more of a stock you already hold averages the buy price. Prices are the latest daily close. Risk numbers treat today\'s weights as fixed and look back over the past two years of daily returns.'));
  const pH = panel({ title: 'Holdings', span: 12, flush: true });
  const pW = panel({ title: 'Weights', span: 5 }); const cW = chartBox(); pW.body.append(cW);
  const pG = panel({ title: 'Today\'s mix over the past year vs NIFTY 50', sub: 'Rs 100 at the start', span: 7 }); const cG = chartBox(); pG.body.append(cG);
  const pR = panel({ title: 'Risk', span: 12 });
  root.append(h('div', { class: 'grid' }, pA.el, h('div', { class: 's12' }, k), pH.el, pW.el, pG.el, pR.el));

  async function series(t) {
    const r = await load('portal/px/' + t);
    const m = new Map();
    r.c.forEach((x, i) => { const v = r.a[i] ?? x; if (v != null) m.set(cal[r.s + i], v); });
    return { m, close: r.c.filter((x) => x != null).pop() };
  }
  async function paint() {
    const port = getMe().port.filter((x) => U.has(x.t));
    pH.body.innerHTML = '';
    if (!port.length) { k.update([]); pH.body.append(h('div', { class: 'read', style: { margin: '0 14px 14px' } }, 'No holdings yet. Add one above.')); [cW, cG].forEach((x) => (x.innerHTML = '')); pR.body.innerHTML = ''; return; }
    const S = await Promise.all(port.map((x) => series(x.t)));
    const nifty = await series('NIFTY50');
    const days = cal.slice(-501);
    const rows = port.map((x, i) => {
      const last = days.slice().reverse().find((d) => S[i].m.has(d));
      const prev = days.slice(0, days.indexOf(last)).reverse().find((d) => S[i].m.has(d));
      const px = S[i].close, val = px * x.q;
      return { t: x.t, n: U.get(x.t).n, q: x.q, p: x.p, px, val, cost: x.p * x.q, pnl: val - x.p * x.q, ret: px / x.p - 1, d1: prev ? S[i].m.get(last) / S[i].m.get(prev) - 1 : null };
    });
    const V = rows.reduce((a, r) => a + r.val, 0), C = rows.reduce((a, r) => a + r.cost, 0);
    rows.forEach((r) => (r.w = r.val / V));
    const day = rows.reduce((a, r) => a + (r.d1 ?? 0) * r.val / (1 + (r.d1 ?? 0)), 0);
    // daily portfolio returns with today's weights
    const pr = [], nr = [], pd = [];
    for (let j = 1; j < days.length; j++) {
      const a = days[j - 1], b = days[j];
      let s = 0, ok = true;
      rows.forEach((r, i) => { const x0 = S[i].m.get(a), x1 = S[i].m.get(b); if (x0 == null || x1 == null) ok = false; else s += r.w * (x1 / x0 - 1); });
      const n0 = nifty.m.get(a), n1 = nifty.m.get(b);
      if (ok && n0 && n1) { pr.push(s); nr.push(n1 / n0 - 1); pd.push(b); }
    }
    const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
    const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
    const mp = pr.reduce((a, b) => a + b, 0) / pr.length, mn = nr.reduce((a, b) => a + b, 0) / nr.length;
    let cov = 0; for (let i = 0; i < pr.length; i++) cov += (pr[i] - mp) * (nr[i] - mn); cov /= pr.length - 1;
    const beta = cov / sd(nr) ** 2;
    const var95 = -q(pr, 0.05), var99 = -q(pr, 0.01);
    const tail = pr.filter((x) => x <= -var99); const es99 = tail.length ? -tail.reduce((a, b) => a + b, 0) / tail.length : null;
    k.update([
      { l: 'Value', v: rs(V), d: `cost ${rs(C)}` },
      { l: 'Profit or loss', v: rs(V - C), d: spct(V / C - 1), tone: V >= C ? 'pos' : 'neg' },
      { l: 'Last day', v: rs(day), d: spct(day / (V - day), 2), tone: day >= 0 ? 'pos' : 'neg' },
      { l: '1-day VaR 99%', v: rs(var99 * V), d: `${pct(var99, 2)} of value` },
      { l: 'Beta to NIFTY 50', v: beta.toFixed(2), d: `volatility ${pct(sd(pr) * Math.sqrt(252))}` },
    ]);
    const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
    pH.body.append(table({
      columns: [{ key: 't', label: 'Ticker' }, { key: 'n', label: 'Name' }, { key: 'q', label: 'Qty', num: true, fmt: (v) => v.toLocaleString('en-IN') },
        { key: 'p', label: 'Buy price', num: true, fmt: (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) }, { key: 'px', label: 'Last close', num: true, fmt: (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) },
        { key: 'val', label: 'Value', num: true, fmt: (v) => rs(v) }, { key: 'pnl', label: 'P&L', num: true, fmt: (v) => rs(v), cls: tone }, { key: 'ret', label: 'Return', num: true, fmt: (v) => spct(v), cls: tone },
        { key: 'd1', label: '1 day', num: true, fmt: (v) => spct(v, 2), cls: tone }, { key: 'w', label: 'Weight', num: true, fmt: (v) => pct(v) },
        { key: 'x', label: '', nosort: true, fmt: (v, r) => h('button', { type: 'button', class: 'btn sm ghost', onclick: (e) => { e.stopPropagation(); setMe({ port: getMe().port.filter((y) => y.t !== r.t) }); paint(); } }, 'Remove') }],
      rows: rows.map((r) => ({ ...r, x: '' })), maxHeight: 0, initialSort: ['val', -1] }));
    const srt = rows.slice().sort((a, b) => a.w - b.w);
    draw(cW, [bars(srt.map((r) => r.w * 100), srt.map((r) => r.t), 'Weight', c.accent, { orientation: 'h', hovertemplate: '%{y}: %{x:.1f}%<extra></extra>' })], { xaxis: { title: { text: 'Weight (%)' } }, showlegend: false });
    const yr = pd.length > 252 ? pd.length - 252 : 0;
    let a = 100, b = 100; const A = [], B = [];
    for (let i = yr; i < pr.length; i++) { a *= 1 + pr[i]; b *= 1 + nr[i]; A.push(a); B.push(b); }
    draw(cG, [line(pd.slice(yr), A, 'Portfolio', c.accent), line(pd.slice(yr), B, 'NIFTY 50', c.c[0])], { yaxis: { title: { text: 'Rs' } }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 } });
    const top = rows.slice().sort((x, y) => y.w - x.w)[0];
    pR.body.innerHTML = '';
    pR.body.append(read(
      `On 99 days out of 100 the portfolio should not lose more than <b>${rs(var99 * V)}</b> in a day (historical simulation on ${pr.length} days); on the worst 1% of days the average loss was <b>${es99 == null ? '–' : rs(es99 * V)}</b>. At 95% the figure is ${rs(var95 * V)}.`,
      `Beta of <b>${beta.toFixed(2)}</b>: when NIFTY moved 1%, this mix moved about ${beta.toFixed(2)}% on average. Largest holding: ${top.t} at ${pct(top.w)} of value${top.w > 0.25 ? ', a large share for one stock' : ''}.`,
      'These are study numbers on past data, not advice. Dividends received are not counted in profit or loss.'));
  }
  paint();
}

// ------------------------------------------------------------------ price alerts
async function alerts(root) {
  const AL = await import('../lib/alerts.js');
  const [uni, us] = await Promise.all([load('portal/universe'), load('us/index').catch(() => ({ rows: [] }))]);
  const syms = [...uni.series.filter((u) => u.t !== 'USDINR').map((u) => ({ t: u.t, n: u.n, m: 'in' })), ...us.rows.map((r) => ({ t: r.t, n: r.n, m: 'us' }))];
  const dl = h('datalist', { id: 'fz-al' }, ...syms.map((s) => h('option', { value: s.t }, `${s.n} · ${s.m === 'us' ? 'US' : 'India'}`)));
  const iT = h('input', { type: 'search', list: 'fz-al', placeholder: 'Symbol, e.g. INFY or AAPL', 'aria-label': 'Symbol' });
  const iK = h('select', { 'aria-label': 'Condition' }, h('option', { value: 'below' }, 'closes at or below'), h('option', { value: 'above' }, 'closes at or above'), h('option', { value: 'move' }, 'moves at least (% in a day)'),
    h('option', { value: 'rsi_below' }, 'RSI (14 days) at or below'), h('option', { value: 'rsi_above' }, 'RSI (14 days) at or above'),
    h('option', { value: 'cross_up' }, 'closes above its N-day average'), h('option', { value: 'cross_dn' }, 'closes below its N-day average'));
  iK.addEventListener('change', () => { iV.placeholder = iK.value.startsWith('rsi') ? 'RSI level, e.g. 30' : iK.value.startsWith('cross') ? 'days, e.g. 200' : 'Price or %'; });
  const iV = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'Price or %', 'aria-label': 'Value' });
  const msg = h('span', { class: 'sub' });
  const add = async () => {
    const t = iT.value.trim().toUpperCase(); const s = syms.find((x) => x.t === t); const v = +iV.value;
    if (!s) { msg.textContent = 'Pick a symbol from the list.'; return; }
    if (!(v > 0)) { msg.textContent = 'Enter a price or a percentage above zero.'; return; }
    if (iK.value.startsWith('rsi') && v >= 100) { msg.textContent = 'RSI runs from 0 to 100.'; return; }
    if (iK.value.startsWith('cross') && (v < 2 || v > 400)) { msg.textContent = 'Use an average of 2 to 400 days.'; return; }
    const created = await AL.latestDate(s.m);
    const list = (getMe().alerts || []).concat([{ id: Date.now().toString(36), t, m: s.m, kind: iK.value, v, created, hit: null }]);
    setMe({ alerts: list.slice(-100) }); window.dispatchEvent(new CustomEvent('finzoid-rerender'));
  };
  const watchAll = button('Alert me on 3% moves in my watchlist', async () => {
    const created = await AL.latestDate('in');
    const have = new Set((getMe().alerts || []).filter((a) => a.kind === 'move' && !a.hit).map((a) => a.t));
    const add2 = getMe().watch.filter((t) => !have.has(t)).map((t) => ({ id: Date.now().toString(36) + t, t, m: 'in', kind: 'move', v: 3, created, hit: null }));
    setMe({ alerts: (getMe().alerts || []).concat(add2).slice(-100) }); window.dispatchEvent(new CustomEvent('finzoid-rerender'));
  }, 'sm');
  const pA = panel({ title: 'New alert', sub: 'Checked against each new daily close', span: 12 });
  pA.body.append(h('div', { class: 'wl-bar' }, iT, dl, iK, iV, button('Add alert', add, 'primary sm'), watchAll, msg),
    read('Alerts are checked when you open FinZoid and each new close has been published (Indian closes in the evening, US closes overnight). Each alert fires once; re-arm it to use it again. Alerts live in this browser, and sync across devices if you sign in.'));
  const fired = await AL.check();
  const list = getMe().alerts || [];
  const pL = panel({ title: `Your alerts · ${list.filter((a) => !a.hit).length} waiting, ${list.filter((a) => a.hit).length} fired`, span: 12, flush: true });
  pL.body.append(list.length ? table({ columns: [{ key: 'd', label: 'Alert', fmt: (v, r) => AL.describe(r) }, { key: 'm', label: 'Market', fmt: (v) => (v === 'us' ? 'US' : 'India') }, { key: 'created', label: 'Set after close of' },
    { key: 'hit', label: 'Status', fmt: (v) => (v ? `fired ${v.d} at ${v.px} (${v.mv > 0 ? '+' : ''}${v.mv}%)` : 'waiting'), cls: (v) => (v ? 'pos' : '') },
    { key: 'x', label: '', nosort: true, fmt: (v, r) => h('span', {}, r.hit ? h('button', { type: 'button', class: 'btn sm', onclick: async () => { const created = await AL.latestDate(r.m); setMe({ alerts: getMe().alerts.map((a) => (a.id === r.id ? { ...a, hit: null, created } : a)) }); window.dispatchEvent(new CustomEvent('finzoid-rerender')); } }, 'Re-arm') : null,
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { setMe({ alerts: getMe().alerts.filter((a) => a.id !== r.id) }); window.dispatchEvent(new CustomEvent('finzoid-rerender')); } }, 'Delete')) }],
    rows: list.slice().reverse().map((a) => ({ ...a, d: '', x: '' })), maxHeight: 0 }) : read('No alerts yet.'));
  root.append(h('div', { class: 'grid' }, pA.el, pL.el, fired.length ? h('div', { class: 's12' }, read(`${fired.length} alert${fired.length > 1 ? 's' : ''} fired just now.`)) : null));
}
