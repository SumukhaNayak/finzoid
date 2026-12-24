// My FinZoid: a personal watchlist and settings, saved in this browser only.
import { h, panel, kpis, table, button, read } from '../lib/ui.js';
import { load } from '../lib/data.js';
import { spct, pct } from '../lib/format.js';
import { getMe, setMe, toggleWatch, resetMe } from '../lib/store.js';
import { saveText } from '../lib/native.js';

export const meta = { title: 'My FinZoid', sub: 'Your watchlist and settings. Saved in this browser, no account needed.', tabs: [['watch', 'Watchlist'], ['settings', 'Profile and settings']] };

export async function render(root, tab) {
  return tab === 'settings' ? settings(root) : watch(root);
}

// Summary numbers for one series from its adjusted closes.
async function summary(t, cal) {
  const r = await load('portal/px/' + t);
  const a = r.a.map((x, i) => x ?? r.c[i]);
  let n = a.length - 1; while (n > 0 && a[n] == null) n--;
  const back = (k) => { let i = n - k; while (i > 0 && a[i] == null) i--; return i >= 0 && a[i] ? a[n] / a[i] - 1 : null; };
  const lr = [];
  for (let i = Math.max(1, n - 251); i <= n; i++) if (a[i] && a[i - 1]) lr.push(Math.log(a[i] / a[i - 1]));
  const m = lr.reduce((s, x) => s + x, 0) / lr.length;
  const sd = Math.sqrt(lr.reduce((s, x) => s + (x - m) ** 2, 0) / (lr.length - 1));
  let peak = -Infinity, mdd = 0;
  for (let i = Math.max(0, n - 251); i <= n; i++) if (a[i]) { peak = Math.max(peak, a[i]); mdd = Math.min(mdd, a[i] / peak - 1); }
  return { t, date: cal[r.s + n], close: r.c[n] ?? a[n], d1: back(1), m1: back(21), y1: back(252), vol: sd * Math.sqrt(252), mdd };
}

async function watch(root) {
  const [uni, cal] = await Promise.all([load('portal/universe'), load('portal/cal')]);
  const U = new Map(uni.series.map((u) => [u.t, u]));
  const me = getMe();
  const k = kpis([]);
  const pW = panel({ title: me.name ? `${me.name}'s watchlist` : 'Watchlist', sub: 'Click a row to open its volatility models', badge: 'live', span: 12, flush: true });
  const opts = h('datalist', { id: 'fz-uni' }, ...uni.series.map((u) => h('option', { value: u.t }, `${u.n} (${u.s})`)));
  const add = h('input', { type: 'search', list: 'fz-uni', placeholder: 'Add a stock or index, e.g. TCS', 'aria-label': 'Add to watchlist' });
  const msg = h('span', { class: 'sub' });
  const doAdd = () => {
    const t = add.value.trim().toUpperCase();
    if (!U.has(t)) { msg.textContent = t ? `${t} is not in the ${U.size} series of the Data Portal.` : ''; return; }
    if (!getMe().watch.includes(t)) toggleWatch(t);
    add.value = ''; msg.textContent = ''; paint();
  };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
  const bar = h('div', { class: 'wl-bar' }, add, opts, button('Add', doAdd, 'primary sm'), msg);
  const box = h('div');
  pW.body.append(bar, box);
  const note = read('Returns use prices adjusted for splits and dividends. Volatility is the annualised standard deviation of daily log returns over the last 252 trading days. Data is the latest daily close in the Data Portal, refreshed every weekday evening.');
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
      { l: 'Series watched', v: String(rows.length), d: `close of ${rows[0].date}` },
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
          h('a', { href: `#/data/builder?t=${r.t}`, onclick: (e) => e.stopPropagation(), title: 'Download prices and returns' }, 'Data'),
          h('button', { type: 'button', class: 'btn sm ghost', title: 'Remove from watchlist', onclick: (e) => { e.stopPropagation(); toggleWatch(r.t); paint(); } }, 'Remove')) },
      ],
      rows: rows.map((r) => ({ ...r, name: U.get(r.t).n, x: '' })),
      maxHeight: 0,
      onRowClick: (r) => { location.hash = `#/data/vol?t=${r.t}`; },
    }));
  }
  paint();
}

async function settings(root) {
  const me = getMe();
  const pP = panel({ title: 'Profile', span: 6 });
  const name = h('input', { type: 'text', value: me.name, placeholder: 'Your name (optional)', 'aria-label': 'Your name', maxlength: 40 });
  const saved = h('span', { class: 'sub' });
  name.addEventListener('change', () => { setMe({ name: name.value.trim() }); saved.textContent = 'Saved.'; });
  pP.body.append(h('div', { class: 'controls' }, h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, 'Display name')), name), saved),
    read('Your name is used only to greet you on this device. It is stored in this browser and never sent anywhere.'));

  const pD = panel({ title: 'Move your settings to another device', span: 6 });
  const file = h('input', { type: 'file', accept: 'application/json', style: { display: 'none' } });
  const out = h('span', { class: 'sub' });
  file.addEventListener('change', async () => {
    try {
      const j = JSON.parse(await file.files[0].text());
      if (!Array.isArray(j.watch)) throw new Error('not a FinZoid settings file');
      setMe({ name: String(j.name || ''), watch: j.watch.map(String).slice(0, 200) });
      out.textContent = `Imported ${j.watch.length} watchlist entries.`; name.value = getMe().name;
    } catch (e) { out.textContent = 'Could not read that file: ' + e.message; }
  });
  pD.body.append(
    read('Settings live in this browser. To use them on your phone or another computer, export them here and import the file there.'),
    h('div', { class: 'controls row', style: { marginTop: '10px' } },
      button('Export settings', () => { const m = getMe(); saveText('finzoid-settings.json', JSON.stringify({ name: m.name, watch: m.watch }, null, 2), 'application/json'); }, 'primary sm'),
      button('Import settings', () => file.click(), 'sm'), file,
      button('Clear everything', () => { if (confirm('Remove your name, watchlist and history from this browser?')) { resetMe(); location.reload(); } }, 'sm ghost'), out));

  const pR = panel({ title: 'Recently viewed', span: 6 });
  const rec = getMe().recent;
  pR.body.append(rec.length ? h('ul', { class: 'plain-list' }, ...rec.map((r) => h('li', {}, h('a', { href: r.href }, r.title)))) : read('Pages you open will appear here.'));

  const pA = panel({ title: 'Accounts', span: 6 });
  pA.body.append(read(
    'FinZoid works without an account. Every model runs in your browser, and your watchlist and settings stay on your device.',
    'Shortcuts: <b>Ctrl+K</b> or <b>/</b> to search, <b>1</b> to <b>9</b> and <b>0</b> to switch module, <b>?</b> for help.'));
  root.append(h('div', { class: 'grid' }, pP.el, pD.el, pR.el, pA.el));
}
