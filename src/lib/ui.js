import { saveText } from './native.js';
// Small DOM toolkit: element builder, panels, controls, tables, CSV export.

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// Only two labels are shown: numbers frozen from the research projects, and simulated or illustrative inputs.
// Panels without a label are computed in the browser from current data ('live' and 'ext' draw nothing).
export const BADGE_TEXT = { real: 'Research result', live: '', sim: 'Simulated', ext: '' };
export const BADGE_TIP = {
  real: 'Numbers taken directly from the research project outputs',
  live: 'Computed in your browser from the real market or project data',
  sim: 'Synthetic data or a model with illustrative inputs',
  ext: 'A new feature built on top of the original project',
};

export function badge(kind) {
  if (!BADGE_TEXT[kind]) return null;
  return h('span', { class: `badge ${kind}`, title: BADGE_TIP[kind] }, BADGE_TEXT[kind]);
}

// A panel with a header and body. Returns {el, body, actions}.
export function panel({ title, sub, badge: b, span = 12, actions = [], flush = false, cls = '' } = {}) {
  const act = h('div', { class: 'actions' }, ...actions);
  const head = title ? h('div', { class: 'panel-h' }, h('h3', {}, title), sub ? h('span', { class: 'sub' }, sub) : null, act, b ? badge(b) : null) : null;
  const body = h('div', { class: 'panel-b' + (flush ? ' flush' : '') });
  const el = h('section', { class: `panel s${span} ${cls}` }, head, body);
  return { el, body, actions: act };
}

export function chartBox(cls = '') { return h('div', { class: `chart ${cls}` }); }

export function kpis(items) {
  const el = h('div', { class: 'kpis' });
  const set = (list) => {
    el.innerHTML = '';
    for (const it of list) {
      el.append(h('div', { class: 'kpi' },
        h('div', { class: 'l' }, h('span', {}, it.l), it.tip ? h('button', { type: 'button', class: 'info', 'aria-label': 'What this means', 'data-t': typeof it.l === 'string' ? it.l : '', 'data-d': it.tip }, '?') : null),
        h('div', { class: `v ${(it.tone === 'pos' || it.tone === 'neg') && !/[1-9]/.test(String(it.v ?? '')) ? '' : it.tone || ''}` }, it.v), // a zero is neither a gain nor a loss
        it.d ? h('div', { class: 'd' }, it.d) : null));
    }
  };
  set(items);
  el.update = set;
  return el;
}

// Range slider with a live value label. onInput is called with the numeric value.
export function slider({ label, min, max, step = 1, value, fmt = (v) => v, onInput, tip }) {
  const val = h('span', { class: 'val' }, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  inp.addEventListener('input', () => { const v = +inp.value; val.textContent = fmt(v); onInput && onInput(v); });
  const el = h('label', { class: 'ctl', title: tip || '' }, h('div', { class: 'ctl-l' }, h('span', {}, label), val), inp);
  el.set = (v, silent = false) => { inp.value = v; val.textContent = fmt(+inp.value); if (!silent) onInput && onInput(+inp.value); };
  el.get = () => +inp.value;
  el.input = inp;
  return el;
}

export function select({ label, options, value, onChange }) {
  const s = h('select', { 'aria-label': label || 'select' });
  const fill = (opts, v) => {
    s.innerHTML = '';
    for (const o of opts) {
      const [val, text] = Array.isArray(o) ? o : [o, o];
      s.append(h('option', { value: val, selected: String(val) === String(v) }, text));
    }
  };
  fill(options, value);
  s.addEventListener('change', () => onChange && onChange(s.value));
  const el = label ? h('label', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label)), s) : s;
  el.get = () => s.value;
  el.set = (v) => { s.value = v; };
  el.fill = fill;
  el.sel = s;
  return el;
}

export function numInput({ label, value, step = 'any', onChange, suffix, tip }) {
  const i = h('input', { type: 'number', value, step, 'aria-label': label });
  i.addEventListener('change', () => onChange && onChange(+i.value));
  const el = h('label', { class: 'ctl', title: tip || '' }, h('div', { class: 'ctl-l' }, h('span', {}, label), suffix ? h('span', { class: 'faint' }, suffix) : null), i);
  el.get = () => +i.value;
  el.set = (v) => { i.value = v; };
  el.input = i;
  return el;
}

// Segmented control. options: [[value, label], ...]
export function seg({ options, value, onChange, label }) {
  const wrap = h('div', { class: 'seg', role: 'tablist' });
  let cur = value;
  const btns = options.map(([v, t]) => {
    const b = h('button', { type: 'button', class: String(v) === String(cur) ? 'on' : '' }, t);
    b.addEventListener('click', () => { cur = v; btns.forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange && onChange(v); });
    wrap.append(b);
    return b;
  });
  const el = label ? h('div', { class: 'ctl' }, h('div', { class: 'ctl-l' }, h('span', {}, label)), wrap) : wrap;
  el.get = () => cur;
  return el;
}

export function check({ label, value, onChange }) {
  const i = h('input', { type: 'checkbox', checked: value });
  i.addEventListener('change', () => onChange && onChange(i.checked));
  const el = h('label', { class: 'check' }, i, label);
  el.get = () => i.checked;
  return el;
}

export function button(text, onClick, cls = '') {
  return h('button', { type: 'button', class: `btn ${cls}`, onclick: onClick }, text);
}

// Sortable table. columns: [{key, label, fmt, num, cls, sort}], rows: array of objects.
export function table({ columns, rows, maxHeight = 420, onRowClick, rowClass, initialSort }) {
  const wrap = h('div', { class: 'tbl-wrap', style: { maxHeight: maxHeight ? maxHeight + 'px' : 'none' } });
  const tbl = h('table', { class: 'tbl' });
  wrap.append(tbl);
  let data = rows.slice();
  let sortKey = initialSort ? initialSort[0] : null, dir = initialSort ? initialSort[1] : 1;
  const render = () => {
    tbl.innerHTML = '';
    const thead = h('thead', {}, h('tr', {}, ...columns.map((c) => {
      const th = h('th', { class: (c.num ? 'r ' : '') + (c.nosort ? '' : 'sortable') + (String(c.label || '').length > 16 ? ' wrap' : ''), title: c.tip || '' }, c.label + (sortKey === c.key ? (dir > 0 ? ' ↑' : ' ↓') : ''));
      if (!c.nosort) th.addEventListener('click', () => { dir = sortKey === c.key ? -dir : (c.num ? -1 : 1); sortKey = c.key; doSort(); render(); });
      return th;
    })));
    const tbody = h('tbody');
    for (const r of data) {
      const tr = h('tr', { class: (onRowClick ? 'click ' : '') + (rowClass ? rowClass(r) : '') }, ...columns.map((c) => {
        const v = r[c.key];
        const content = c.fmt ? c.fmt(v, r) : v;
        const td = h('td', { class: (c.num ? 'n ' : '') + (c.cls ? (typeof c.cls === 'function' ? c.cls(v, r) : c.cls) : '') });
        if (content instanceof Node) td.append(content); else td.textContent = content ?? '–';
        // long text wraps instead of pushing the table wider than the page
        if (!c.num && (td.textContent || '').length > 34) td.classList.add('wrap');
        return td;
      }));
      if (onRowClick) tr.addEventListener('click', () => onRowClick(r));
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
  };
  const doSort = () => {
    if (!sortKey) return;
    const col = columns.find((c) => c.key === sortKey);
    const get = col && col.sort ? col.sort : (r) => r[sortKey];
    data.sort((a, b) => {
      const x = get(a), y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined || Number.isNaN(x)) return 1;
      if (y === null || y === undefined || Number.isNaN(y)) return -1;
      return (x > y ? 1 : -1) * dir;
    });
  };
  doSort();
  render();
  wrap.update = (newRows) => { data = newRows.slice(); doSort(); render(); };
  return wrap;
}

export function downloadCSV(name, rows, columns) {
  const cols = columns || Object.keys(rows[0] || {});
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  saveText(name, '\ufeff' + text, 'text/csv;charset=utf-8');
}

export function debounce(fn, ms = 60) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Run heavy work after the browser paints, so sliders stay responsive.
export function idle(fn) { return new Promise((res) => requestAnimationFrame(() => setTimeout(() => res(fn()), 0))); }

export function read(...paras) {
  return h('div', { class: 'read' }, ...paras.map((p) => (p instanceof Node ? p : h('p', { html: p }))));
}
