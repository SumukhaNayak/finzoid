// The sign-in page shown before the rest of FinZoid, when REQUIRE_SIGNIN is on and Google sign-in is
// switched on in Supabase. The legal page stays open, so the terms and privacy notice can be read first.
import { h } from './ui.js';
import { REQUIRE_SIGNIN } from '../config.js';
import { cloudOn, hasSavedSession, savedProviders, providers } from './cloud.js';
import { isApp } from './native.js';
import { load } from './data.js';

const st = { on: false, user: false, email: false };

// Decide at once from what this device remembers, so a signed-in visitor never sees the page flash.
export function gateStart() {
  const c = savedProviders();
  // first visit (nothing remembered yet): assume sign-in is needed; the check with Supabase corrects it
  st.on = !!(REQUIRE_SIGNIN && cloudOn() && (c ? c.google : true));
  st.email = c ? !!c.email : true;
  st.user = hasSavedSession() || new URLSearchParams(location.search).has('code');
}

// Then check with Supabase. Returns true when the answer changed and the page should be drawn again.
export async function gateCheck() {
  if (!REQUIRE_SIGNIN || !cloudOn()) return false;
  const before = gated();
  try {
    const c = await providers();
    st.on = c.google; st.email = c.email;
  } catch (e) { /* offline: keep what this device remembers */ }
  if (st.on) {
    try { const { currentUser } = await import('./cloud.js'); st.user = !!(await currentUser()); } catch (e) { st.user = hasSavedSession(); }
  }
  return gated() !== before;
}

export const gated = () => st.on && !st.user;

const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.650z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.980-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.970-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const num = (v) => Math.round(v).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;

const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const rupees = (v) => 'Rs ' + Math.round(v).toLocaleString('en-IN');
const pctS = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(100 * v).toFixed(d) + '%';

// Every trading day of the NIFTY 50 since 2015, one square each, laid out like a calendar
// (a block per year: weeks across, Monday to Friday down). Point at a day to see what
// Rs 10,000 put in that day is worth at the last close.
async function drawMosaic(box, read, onData) {
  const [px, cal, L] = await Promise.all([load('portal/px/NIFTY50'), load('portal/cal'),
    import('./live.js').then(async (L) => { await L.ready(); return L; }).catch(() => null)]);
  const C = px.c.slice(), D = C.map((_, i) => cal[px.s + i]);
  // the evening file has every close up to the last one; during market hours today's square is added from the delayed price
  let live = false;
  const q = L ? L.quote('NIFTY50') : null;
  if (q && q.p && q.date > D[D.length - 1] && (new Date(q.date + 'T00:00:00Z').getUTCDay() + 6) % 7 < 5) { C.push(q.p); D.push(q.date); live = !!q.open; }
  const n = C.length;
  const R = C.map((c, i) => (i ? c / C[i - 1] - 1 : 0));
  const years = [...new Set(D.map((d) => d.slice(0, 4)))];
  // grid position of each day; the one Saturday session (Budget day, 1 Feb 2025) has no square of its own
  const pos = D.map((d) => {
    const t = new Date(d + 'T00:00:00Z'), y = t.getUTCFullYear();
    const j1 = Date.UTC(y, 0, 1), off = (new Date(j1).getUTCDay() + 6) % 7;
    const wd = (t.getUTCDay() + 6) % 7;
    return { y: years.indexOf(String(y)), col: Math.floor(((t - j1) / 864e5 + off) / 7), row: wd, wd };
  });
  const iLow = D.indexOf('2020-03-23') >= 0 ? D.indexOf('2020-03-23') : R.indexOf(Math.min(...R));
  onData({ n, up: R.filter((x, i) => i && x > 0).length, down: R.filter((x) => x < 0).length, d0: D[0], last: D[n - 1], lastR: R[n - 1], live });

  const cv = h('canvas', { class: 'gz-cv', 'aria-hidden': 'true' });
  const tip = h('div', { class: 'gz-ring' });
  const now = h('div', { class: 'gz-now' + (live ? ' live' : ''), title: live ? 'Today, still trading' : 'The latest close' });
  box.append(cv, now, tip);
  const css = getComputedStyle(document.documentElement);
  const UP = css.getPropertyValue('--pos').trim() || '#34c77b', DN = css.getPropertyValue('--neg').trim() || '#f06262';
  const FLAT = css.getPropertyValue('--line').trim() || '#1a1f27', LAB = css.getPropertyValue('--muted').trim() || '#8b95a5';
  let G = null; // geometry, rebuilt on resize

  const layout = () => {
    const W = box.clientWidth;
    const per = W < 620 ? 1 : 2;               // year blocks side by side
    const rowsOfYears = Math.ceil(years.length / per);
    const lab = 42, gapX = per > 1 ? 30 : 0;
    const cell = Math.max(4, Math.floor(((W - lab * per - gapX * (per - 1)) / per) / 53 * 10) / 10);
    const step = cell, sq = Math.max(2.6, cell - (cell > 6 ? 1.6 : 1));
    const blockW = lab + 53 * step, blockH = 5 * step + (cell > 6 ? 12 : 9);
    const H = rowsOfYears * blockH;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    G = { per, lab, gapX, step, sq, blockW, blockH, dpr, W, H };
  };
  const xy = (i) => {
    const p = pos[i], bx = p.y % G.per, by = Math.floor(p.y / G.per);
    const x0 = bx * (G.blockW + G.gapX) + G.lab, y0 = by * G.blockH;
    return [x0 + p.col * G.step, y0 + Math.min(p.row, 4) * G.step];
  };
  const colour = (i) => {
    const r = R[i], a = Math.min(1, Math.abs(r) / 0.03);
    if (!i || Math.abs(r) < 0.0008) return [FLAT, 1];
    return [r > 0 ? UP : DN, 0.1 + 0.9 * Math.pow(a, 0.9)];
  };
  const paint = (upto) => {
    const g = cv.getContext('2d');
    g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    g.clearRect(0, 0, G.W, G.H);
    g.font = '600 10.5px "JetBrains Mono", monospace'; g.fillStyle = LAB; g.textBaseline = 'middle';
    years.forEach((y, k) => {
      const bx = k % G.per, by = Math.floor(k / G.per);
      g.fillText(y, bx * (G.blockW + G.gapX), by * G.blockH + 2.5 * G.step);
    });
    for (let i = 0; i < upto; i++) {
      if (pos[i].wd > 4) continue;
      const [x, y] = xy(i), [c, a] = colour(i);
      g.globalAlpha = a; g.fillStyle = c; g.fillRect(x, y, G.sq, G.sq);
    }
    g.globalAlpha = 1;
    if (upto >= n) { const [x, y] = xy(n - 1); now.style.cssText = `left:${x - 3}px;top:${y - 3}px;width:${G.sq + 6}px;height:${G.sq + 6}px`; now.classList.add('on'); }
  };
  const show = (i, auto) => {
    const v = 10000 * C[n - 1] / C[i];
    const yrs = (new Date(D[n - 1]) - new Date(D[i])) / (365.25 * 864e5);
    const cagr = yrs > 0.5 ? Math.pow(v / 10000, 1 / yrs) - 1 : null;
    read.innerHTML = '';
    read.append(
      h('div', { class: 'gz-day' }, h('b', {}, day(D[i])), h('span', {}, WD[pos[i].wd] + (auto ? ' · the worst day in this record' : i === n - 1 ? (live ? ' · today, still trading' : ' · the newest square') : ''))),
      h('div', { class: 'gz-move ' + (R[i] >= 0 ? 'pos' : 'neg') }, i ? pctS(R[i]) : '—', h('span', {}, `NIFTY 50 closed at ${num(C[i])}`)),
      h('div', { class: 'gz-val' }, h('span', {}, 'Rs 10,000 put in that day is'), h('b', {}, rupees(v)),
        h('span', {}, (live ? `at today's delayed price` : `at the ${day(D[n - 1])} close`) + (cagr != null ? `, ${pctS(cagr, 1).replace('+', '')} a year` : ''))));
    const [x, y] = xy(i);
    tip.style.cssText = `left:${x - 2}px;top:${y - 2}px;width:${G.sq + 4}px;height:${G.sq + 4}px`;
    tip.classList.add('on');
  };
  const pick = (ev) => {
    const r = cv.getBoundingClientRect();
    const pt = ev.touches ? ev.touches[0] : ev;
    const mx = pt.clientX - r.left, my = pt.clientY - r.top;
    const bx = Math.floor(mx / (G.blockW + G.gapX)), by = Math.floor(my / G.blockH);
    const yk = by * G.per + bx;
    if (yk < 0 || yk >= years.length || bx >= G.per) return;
    const col = Math.floor((mx - bx * (G.blockW + G.gapX) - G.lab) / G.step);
    const row = Math.floor((my - by * G.blockH) / G.step);
    if (col < 0 || row < 0 || row > 4) return;
    const i = pos.findIndex((p) => p.y === yk && p.col === col && p.row === row);
    if (i >= 0) show(i, false);
  };
  layout();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { paint(n); show(iLow, true); }
  else {
    const t0 = performance.now(), dur = 1900;
    const frame = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      paint(Math.round(e * n));
      if (k < 1) requestAnimationFrame(frame); else show(iLow, true);
    };
    requestAnimationFrame(frame);
  }
  cv.addEventListener('mousemove', pick);
  cv.addEventListener('touchstart', pick, { passive: true });
  cv.addEventListener('touchmove', pick, { passive: true });
  cv.addEventListener('mouseleave', () => show(iLow, true));
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!box.isConnected) return; layout(); paint(n); show(iLow, true); }, 150); });
}

let el = null;
export function showGate(error) {
  document.body.classList.add('gated');
  if (el) { if (error) el.querySelector('.gate-msg').textContent = error; return; }
  const msg = h('p', { class: 'gate-msg', role: 'alert' }, error || '');
  const gbtn = h('button', { type: 'button', class: 'gate-google' });
  gbtn.innerHTML = G + '<span>Continue with Google</span>';
  gbtn.addEventListener('click', async () => {
    msg.textContent = isApp() ? 'Opening Google in your browser…' : '';
    gbtn.disabled = true;
    try { const { signInGoogle } = await import('./cloud.js'); await signInGoogle(); }
    catch (e) { msg.textContent = 'Could not start Google sign-in: ' + (e.message || e); }
    finally { setTimeout(() => { gbtn.disabled = false; }, isApp() ? 1500 : 8000); }
  });
  let emailBox = null;
  if (st.email && !isApp()) {
    const em = h('input', { type: 'email', placeholder: 'you@example.com', 'aria-label': 'Email', autocomplete: 'email' });
    const send = h('button', { type: 'button', class: 'btn sm' }, 'Send link');
    send.addEventListener('click', async () => {
      if (!/^\S+@\S+\.\S+$/.test(em.value.trim())) { msg.textContent = 'Enter a valid email address.'; return; }
      send.disabled = true;
      try { const { signIn } = await import('./cloud.js'); sessionStorage.setItem('finzoid-after-login', location.hash); await signIn(em.value.trim()); msg.textContent = 'Sent. Open the link in that email on this device.'; }
      catch (e) { msg.textContent = 'Could not send the email: ' + (e.message || e); send.disabled = false; }
    });
    emailBox = h('details', { class: 'gate-email' }, h('summary', {}, 'No Google account? Use an email link'),
      h('div', { class: 'gate-erow' }, em, send));
  }

  const hN = h('span', { class: 'gx-n' }, (() => { try { return localStorage.getItem('finzoid-days') || '2,950'; } catch (e) { return '2,950'; } })());
  const kick = h('div', { class: 'gx-kick' }, h('i', {}), 'NIFTY 50 · every trading day since January 2015');
  const board = h('div', { class: 'gz' });
  const read = h('div', { class: 'gz-read' });
  const newest = h('span', {}, 'newest day');
  const legend = h('div', { class: 'gz-leg' }, h('span', { class: 'k up' }), 'up day', h('span', { class: 'k dn' }), 'down day', h('span', { class: 'k nw' }), newest, h('em', {}, 'brighter = bigger move'));
  const count = h('b', {}, '520');

  el = h('div', { class: 'gate gx', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gate-h' },
    h('header', { class: 'gx-top' },
      h('div', { class: 'gx-logo' },
        h('img', { class: 'brand-logo dark', src: './brand/logo-horizontal-dark.svg', alt: 'FinZoid by Sumukha', width: 170, height: 44 }),
        h('img', { class: 'brand-logo light', src: './brand/logo-horizontal-light.svg', alt: 'FinZoid by Sumukha', width: 170, height: 44 })),
      h('div', { class: 'gx-meta' }, 'Indian markets · portfolio · paper trading')),
    h('main', { class: 'gx-body' },
      h('section', { class: 'gx-copy' },
        kick,
        h('h1', { class: 'gx-h' }, hN, ' days of the NIFTY 50.', h('em', {}, 'Which one would you have bought?')),
        h('p', { class: 'gx-p' }, 'One square for every day the market has opened since January 2015: green when the NIFTY 50 closed up, red when it closed down. A new square is added after every close. Point at any day to see what Rs 10,000 put in then is worth now.')),
      h('section', { class: 'gx-card' }, h('i', { class: 'c1' }), h('i', { class: 'c2' }), h('i', { class: 'c3' }), h('i', { class: 'c4' }),
        h('h2', { id: 'gate-h' }, 'Sign in to FinZoid'),
        h('p', { class: 'gx-cp' }, 'Free, with no ads. One account keeps your watchlist, holdings and paper trades on every device you use.'),
        gbtn,
        isApp() ? h('p', { class: 'gate-note' }, 'Google opens in your browser, then brings you back here.') : null,
        emailBox, msg,
        h('ul', { class: 'gx-what' },
          h('li', {}, h('b', {}, 'Markets'), ' prices up to 15 minutes behind NSE, charts, options, news'),
          h('li', {}, h('b', {}, 'Portfolio'), ' returns, risk, signals and a report you can download'),
          h('li', {}, h('b', {}, 'Practice'), ' paper trading with Rs 10 lakh, India and US')),
        h('p', { class: 'gate-foot' }, 'FinZoid keeps your email address, the name on your Google account and what you save here. ',
          h('a', { href: '#/legal' }, 'Terms and privacy'))),
      h('section', { class: 'gx-board' }, board, h('div', { class: 'gz-foot' }, legend, h('span', { class: 'gz-note' }, 'Price index, before dividends, costs and tax.')), read)),
    h('footer', { class: 'gx-facts' },
      h('div', {}, count, h('span', {}, 'stocks, ETFs and indices')),
      h('div', { class: 'gx-ud' }, h('b', {}, '—'), h('span', {}, 'up days and down days')),
      h('div', {}, h('b', {}, 'Rs 10 lakh'), h('span', {}, 'practice money')),
      h('div', { class: 'gx-by' }, 'Made by Sumukha K Nayak')));
  document.body.append(el);

  drawMosaic(board, read, (m) => {
    hN.textContent = m.n.toLocaleString('en-IN');
    try { localStorage.setItem('finzoid-days', hN.textContent); } catch (e) { /* private mode */ }
    newest.textContent = m.live ? 'today, still trading' : `newest: ${day(m.last)}`;
    kick.lastChild.textContent = `NIFTY 50 · every trading day since ${day(m.d0)}`;
    el.querySelector('.gx-ud b').textContent = `${m.up.toLocaleString('en-IN')} / ${m.down.toLocaleString('en-IN')}`;
  }).catch(() => board.classList.add('none'));
  load('portal/universe').then((u) => { count.textContent = String(u.series.length); }).catch(() => {});
}

export function hideGate() {
  document.body.classList.remove('gated');
  if (el) { el.remove(); el = null; }
}
