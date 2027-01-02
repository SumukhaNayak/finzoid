// Plotly wrapper with the dashboard's theme. Plotly is loaded once, on first use.

// Most charts use the small cartesian bundle (1.4 MB); waterfall and 3D surface charts load the full one (4.7 MB).
let LiteP = null, FullP = null;
const FULL_ONLY = new Set(['waterfall', 'surface', 'candlestick', 'treemap']);
export function plotly(full = false) {
  if (full) { if (!FullP) FullP = import('plotly.js-dist-min').then((m) => m.default || m); return FullP; }
  if (!LiteP) LiteP = import('plotly.js-cartesian-dist-min').then((m) => m.default || m);
  return LiteP;
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function palette() {
  return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => cssVar(`--c${i}`));
}

export function colors() {
  return {
    text: cssVar('--text'), text2: cssVar('--text-2'), muted: cssVar('--muted'), faint: cssVar('--faint'),
    grid: cssVar('--grid'), line: cssVar('--line'), line2: cssVar('--line-2'), panel: cssVar('--panel'), panel2: cssVar('--panel-2'),
    accent: cssVar('--accent'), pos: cssVar('--pos'), neg: cssVar('--neg'), warn: cssVar('--warn'),
    c: palette(), ff: cssVar('--ff-body') || 'Inter, system-ui, sans-serif',
  };
}

function axis(c, extra = {}) {
  return {
    gridcolor: c.grid, zerolinecolor: c.line2, linecolor: c.line2, tickcolor: c.line2,
    tickfont: { color: c.muted, size: 11.5 }, title: { font: { color: c.muted, size: 12 } },
    automargin: true, showspikes: false,
    // plain numbers with thousands separators instead of 5M or 1.000001M
    exponentformat: 'none', separatethousands: true, ...extra,
  };
}

function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? merge(a[k], v) : v;
  }
  return out;
}

export function baseLayout(extra = {}) {
  const c = colors();
  const base = {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: c.ff, color: c.text2, size: 12 },
    margin: { l: 52, r: 16, t: 10, b: 40 },
    xaxis: axis(c), yaxis: axis(c),
    hovermode: 'closest',
    hoverlabel: { bgcolor: c.panel, bordercolor: c.line2, font: { family: c.ff, size: 12.5, color: c.text } },
    legend: { orientation: 'h', x: 0, y: 1.1, font: { color: c.muted, size: 12 }, bgcolor: 'rgba(0,0,0,0)' },
    colorway: c.c,
    dragmode: 'zoom',
  };
  // apply axis defaults to any extra axes the caller defines (xaxis2, yaxis2, ...)
  for (const k of Object.keys(extra)) if (/^[xy]axis\d+$/.test(k)) base[k] = axis(c);
  if (extra.scene) {
    const ax = { gridcolor: c.line2, zerolinecolor: c.line2, backgroundcolor: 'rgba(0,0,0,0)', tickfont: { color: c.muted, size: 10 }, title: { font: { color: c.muted, size: 11 } } };
    base.scene = { xaxis: ax, yaxis: { ...ax }, zaxis: { ...ax }, bgcolor: 'rgba(0,0,0,0)' };
  }
  return merge(base, extra);
}

const CONFIG = {
  responsive: true, displaylogo: false,
  modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d', 'toggleSpikelines', 'hoverCompareCartesian', 'hoverClosestCartesian'],
  toImageButtonOptions: { format: 'png', scale: 2, filename: 'sumukha-k-nayak-chart' },
};

// Values plotted on one axis ('x' or 'y' with an optional number), from every trace that uses it.
function axisValues(traces, letter, id) {
  const out = [];
  for (const t of traces) {
    if (t.visible === false || ['heatmap', 'surface', 'pie', 'treemap', 'sunburst', 'scatter3d', 'table'].includes(t.type)) continue;
    const on = (t[letter + 'axis'] || letter) === (id === '' ? letter : letter + id);
    if (!on) continue;
    const arr = t[letter];
    if (Array.isArray(arr)) for (const v of arr) { if (typeof v === 'number' && isFinite(v)) out.push(v); else if (typeof v === 'string' && /^(19|20)\d\d$/.test(v)) out.push(+v); }
    const err = letter === 'y' ? t.error_y : t.error_x;
    if (err && Array.isArray(err.array) && Array.isArray(arr)) arr.forEach((v, i) => { if (typeof v === 'number') out.push(v + (err.array[i] || 0)); });
  }
  return out;
}

// Plotly labels log axes with bare digits (2, 5, 2, 5 ...) and years as 2,023.
// Give log axes round tick values and show whole-number years without a comma.
function tidyAxes(traces, L) {
  for (const key of Object.keys(L)) {
    const m = /^([xy])axis(\d*)$/.exec(key);
    if (!m) continue;
    const ax = L[key];
    if (!ax || ax.tickvals || ax.tickmode === 'array') continue;
    const vals = axisValues(traces, m[1], m[2]);
    if (ax.type === 'log') {
      let lo, hi;
      if (Array.isArray(ax.range)) { lo = 10 ** ax.range[0]; hi = 10 ** ax.range[1]; }
      else { const pos = vals.filter((v) => v > 0); if (!pos.length) continue; lo = Math.min(...pos); hi = Math.max(...pos); }
      if (!(lo > 0) || !(hi > lo)) continue;
      const span = Math.log10(hi / lo);
      const steps = span > 5 ? [1] : span > 2.2 ? [1, 3] : span > 1 ? [1, 2, 5] : span > 0.5 ? [1, 1.5, 2, 3, 5, 7] : [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9];
      const ticks = [];
      for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)); e++) for (const s of steps) {
        const v = +(s * 10 ** e).toPrecision(6);
        if (v >= lo / 1.08 && v <= hi * 1.08) ticks.push(v);
      }
      if (ticks.length >= 2) { ax.tickmode = 'array'; ax.tickvals = ticks; }
    } else if (!ax.type || ax.type === 'linear' || ax.type === '-') {
      if (vals.length && vals.every((v) => Number.isInteger(v) && v >= 1900 && v <= 2100)) {
        ax.separatethousands = false;
        ax.tickformat = ax.tickformat || 'd';
        const n = new Set(vals).size;
        if (n <= 16 && !ax.dtick) ax.dtick = 1;
      }
    }
  }
}

// Draw or redraw a chart in an element. Uses Plotly.react, so repeated calls are cheap.
export async function draw(el, traces, layout = {}, config = {}) {
  const full = el._fzFull || traces.some((t) => FULL_ONLY.has(t.type));
  if (full) el._fzFull = true;
  const P = await plotly(full);
  if (!el.isConnected) return;
  const L = baseLayout(layout);
  tidyAxes(traces, L);
  // On a phone the tool buttons cover the chart, and numbers printed in small heatmap cells overlap.
  const narrow = (el.clientWidth || window.innerWidth) < 560;
  if (narrow) {
    traces = traces.map((t) => {
      if (t.type !== 'heatmap' || !(t.texttemplate || t.text)) return t;
      const cols = Array.isArray(t.z) && Array.isArray(t.z[0]) ? t.z[0].length : 0;
      return cols > 7 ? { ...t, texttemplate: '', text: undefined } : t;
    });
  }
  await P.react(el, traces, L, { ...CONFIG, ...(narrow ? { displayModeBar: false } : {}), ...config });
  if (!el._sknResize) {
    el._sknResize = true;
    const ro = new ResizeObserver(() => { if (el.isConnected && el.data) P.Plots.resize(el); });
    ro.observe(el);
  }
}

export function purgeAll(root) {
  root.querySelectorAll('.js-plotly-plot').forEach((el) => {
    const p = el._fzFull ? FullP : LiteP;
    if (p) p.then((P) => P.purge(el));
  });
}

// Helpers for common trace styles
export const line = (x, y, name, color, extra = {}) => ({ type: 'scatter', mode: 'lines', x, y, name, line: { color, width: 2 }, ...extra });
export const thin = (x, y, name, color, extra = {}) => ({ type: 'scatter', mode: 'lines', x, y, name, line: { color, width: 1.2 }, ...extra });
export const dots = (x, y, name, color, extra = {}) => ({ type: 'scatter', mode: 'markers', x, y, name, marker: { color, size: 8, line: { width: 1.5, color: cssVar('--panel') } }, ...extra });
export const bars = (x, y, name, color, extra = {}) => ({ type: 'bar', x, y, name, marker: { color, line: { width: 0 } }, ...extra });
export function vline(x, color, dash = 'dot', label) {
  return { type: 'line', x0: x, x1: x, yref: 'paper', y0: 0, y1: 1, line: { color, width: 1.2, dash }, label: label ? { text: label, font: { size: 10, color }, textposition: 'end', yanchor: 'top' } : undefined };
}
export function hline(y, color, dash = 'dot') {
  return { type: 'line', y0: y, y1: y, xref: 'paper', x0: 0, x1: 1, line: { color, width: 1.2, dash } };
}
export function withAlpha(hex, a) {
  if (!hex || hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
