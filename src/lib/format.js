// Number formatting. Indian grouping for rupee amounts.

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const us = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const fmt = (v, d = 2) => (v === null || v === undefined || !isFinite(v) ? '–' : Number(v).toFixed(d));
export const pct = (v, d = 1) => (v === null || v === undefined || !isFinite(v) ? '–' : (v * 100).toFixed(d) + '%');
export const spct = (v, d = 1) => (v === null || v === undefined || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + (v * 100).toFixed(d) + '%');
export const bp = (v, d = 0) => (!isFinite(v) ? '–' : (v * 1e4).toFixed(d) + ' bp');
export const cr = (v, d = 0) => (!isFinite(v) ? '–' : 'Rs ' + (d ? inr1.format(v) : inr.format(Math.round(v))) + ' cr');
export const rs = (v, d = 0) => (!isFinite(v) ? '–' : 'Rs ' + (d ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }) : inr.format(Math.round(v))));
export const usd = (v) => (!isFinite(v) ? '–' : '$' + us.format(Math.round(v)) + 'm');
export const int = (v) => (!isFinite(v) ? '–' : inr.format(Math.round(v)));
export const x = (v, d = 1) => (!isFinite(v) ? '–' : Number(v).toFixed(d) + 'x');
export function pdFmt(p) {
  if (!isFinite(p)) return '–';
  if (p < 0.001) return (p * 1e4).toFixed(1) + ' bp';
  return (p * 100).toFixed(p < 0.1 ? 2 : 1) + '%';
}
export function pval(p) {
  if (!isFinite(p)) return '–';
  if (p < 0.001) return '<0.001';
  return p.toFixed(3);
}
