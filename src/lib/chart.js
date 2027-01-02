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

// Draw or redraw a chart in an element. Uses Plotly.react, so repeated calls are cheap.
export async function draw(el, traces, layout = {}, config = {}) {
  const full = el._fzFull || traces.some((t) => FULL_ONLY.has(t.type));
  if (full) el._fzFull = true;
  const P = await plotly(full);
  if (!el.isConnected) return;
  await P.react(el, traces, baseLayout(layout), { ...CONFIG, ...config });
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
