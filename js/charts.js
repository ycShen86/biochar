// Small SVG charts with hover tooltips. Colours follow the validated default palette (slots 1-3).
import { linreg, finite } from './stats.js?v=20261216143842';
export const COL = ['#257de0', '#f47230', '#00b894'];
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
const txt = (parent, x, y, s, attrs = {}) => { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; };
let tip;
function tooltip() { if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); } return tip; }
export function showTip(e, html) { const t = tooltip(); t.innerHTML = html; t.style.display = 'block'; const r = t.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14; if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14; t.style.left = x + 'px'; t.style.top = y + 'px'; }
export function hideTip() { if (tip) tip.style.display = 'none'; }
function ticks(lo, hi, n = 5) { return ticksS(lo, hi, n).v; }
function ticksS(lo, hi, n = 5) { const span = hi - lo || 1, step0 = span/n, mag = 10**Math.floor(Math.log10(step0)), step = [1, 2, 2.5, 5, 10].map(m => m*mag).find(s => s >= step0); const out = []; for (let v = Math.ceil(lo/step)*step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10)); const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) + (String(step).includes('.5') && step < 1 ? 1 : 0); return { v: out, f: x => x.toFixed(Math.min(dec, 3)) }; }
const fmt = v => Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : +v.toFixed(2) + '';
function frame(host, { xLo, xHi, yLo, yHi, xLabel, yLabel, H = 280, xTicks, xFmt = fmt, left = 52 }) {
  host.innerHTML = ''; const W = Math.max(320, host.clientWidth || 520), m = { l: left, r: 16, t: 12, b: 42 };
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' }, host);
  const X = v => m.l + (v - xLo)/(xHi - xLo)*(W - m.l - m.r), Y = v => H - m.b - (v - yLo)/(yHi - yLo)*(H - m.t - m.b);
  const g = el('g', { class: 'axis' }, svg);
  const ty = ticksS(yLo, yHi); for (const v of ty.v) { el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }, g); txt(g, m.l - 6, Y(v) + 4, ty.f(v), { 'text-anchor': 'end' }); }
  const tx = ticksS(xLo, xHi); for (const v of xTicks || tx.v) txt(g, X(v), H - m.b + 16, xTicks ? xFmt(v) : tx.f(v), { 'text-anchor': 'middle' });
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }, g);
  if (xLabel) txt(g, (m.l + W - m.r)/2, H - 6, xLabel, { 'text-anchor': 'middle', class: 'lab' });
  if (yLabel) txt(g, 12, m.t + (H - m.t - m.b)/2, yLabel, { 'text-anchor': 'middle', class: 'lab', transform: `rotate(-90 12 ${m.t + (H - m.t - m.b)/2})` });
  return { svg, X, Y, W, H, m };
}
// dots per series (x jittered a little) + least-squares line with 95 % band
export function scatterFit(host, { series, xLabel, yLabel, onClick, fitLine = true, xTicks, xFmt, jitter = 0.06, yZero = false }) {
  const all = series.flatMap(s => s.points).filter(p => finite(p.y)); if (!all.length) { host.innerHTML = '<p class="mut">—</p>'; return []; }
  const xs = all.map(p => p.x), ys = all.map(p => p.y), pad = (Math.max(...ys) - Math.min(...ys))*0.08 || 1;
  const yLo = yZero ? Math.min(0, Math.min(...ys) - pad) : Math.min(...ys) - pad, yHi = Math.max(...ys) + pad, xLo = Math.min(...xs) - 0.5, xHi = Math.max(...xs) + 0.5;
  const { svg, X, Y } = frame(host, { xLo, xHi, yLo, yHi, xLabel, yLabel, xTicks: xTicks || [...new Set(xs)].sort((a, b) => a - b), xFmt });
  const fits = [];
  series.forEach((s, si) => {
    const P = s.points.filter(p => finite(p.y)), col = s.color || COL[si];
    if (fitLine && P.length > 3) { const f = linreg(P.map(p => p.x), P.map(p => p.y)); fits.push(f);
      if (f) { const x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x)), N = 24, up = [], dn = [];
        for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0)*i/N, [lo, hi] = f.band(x); up.push(`${X(x)},${Y(hi)}`); dn.unshift(`${X(x)},${Y(lo)}`); }
        el('polygon', { points: [...up, ...dn].join(' '), fill: col, 'fill-opacity': 0.12, stroke: 'none' }, svg);
        el('line', { x1: X(x0), y1: Y(f.a + f.b*x0), x2: X(x1), y2: Y(f.a + f.b*x1), stroke: col, 'stroke-width': 2 }, svg); } } else fits.push(null);
    const off = (si - (series.length - 1)/2)*jitter;
    for (const p of P) { const c = el('circle', { cx: X(p.x + off + (p.j || 0)), cy: Y(p.y), r: 4.5, fill: col, stroke: '#fff', 'stroke-width': 1.5, class: 'pt' }, svg);
      c.addEventListener('mousemove', e => showTip(e, `<b>${p.label}</b><br>${s.name}: ${fmt(p.y)}${p.extra ? '<br>' + p.extra : ''}`)); c.addEventListener('mouseleave', hideTip);
      if (onClick) c.addEventListener('click', () => onClick(p)); }
  });
  return fits;
}
// horizontal effect-size plot: one row per item, dot = g, whisker = 95 % CI, filled when p < 0.05
export function forest(host, rows, { xLabel, labelW = 170 }) {
  host.innerHTML = ''; const ok = rows.filter(r => finite(r.g)); if (!ok.length) { host.innerHTML = '<p class="mut">—</p>'; return; }
  const lim = Math.max(1, ...ok.map(r => Math.max(Math.abs(r.g_lo ?? r.g), Math.abs(r.g_hi ?? r.g)))) * 1.08, W = Math.max(360, host.clientWidth || 520), rowH = 30, H = rows.length*rowH + 48, m = { l: labelW, r: 70, t: 8 };
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart' }, host), X = v => m.l + (v + lim)/(2*lim)*(W - m.l - m.r);
  const g = el('g', { class: 'axis' }, svg);
  for (const v of ticks(-lim, lim, 6)) { el('line', { x1: X(v), x2: X(v), y1: m.t, y2: H - 34, class: v === 0 ? 'zero' : 'grid' }, g); txt(g, X(v), H - 20, fmt(v), { 'text-anchor': 'middle' }); }
  txt(g, (m.l + W - m.r)/2, H - 4, xLabel, { 'text-anchor': 'middle', class: 'lab' });
  rows.forEach((r, i) => { const y = m.t + i*rowH + rowH/2;
    txt(svg, m.l - 10, y + 4, r.name, { 'text-anchor': 'end', class: 'rowlab' });
    if (!finite(r.g)) { txt(svg, X(0) + 6, y + 4, 'n/a', { class: 'mut' }); return; }
    const sig = r.p < 0.05, col = COL[0];
    if (finite(r.g_lo)) el('line', { x1: X(r.g_lo), x2: X(r.g_hi), y1: y, y2: y, stroke: col, 'stroke-width': 2 }, svg);
    const c = el('circle', { cx: X(r.g), cy: y, r: 5.5, fill: sig ? col : '#fff', stroke: col, 'stroke-width': 2, class: 'pt' }, svg);
    txt(svg, W - m.r + 8, y + 4, 'p = ' + (r.p ?? NaN).toFixed(3), { class: sig ? 'rowlab b' : 'rowlab mut' });
    c.addEventListener('mousemove', e => showTip(e, r.tip)); c.addEventListener('mouseleave', hideTip); });
}
// stacked bars per category (counts), legend drawn by the caller
export function stacked(host, cats, series, { yLabel, xLabel }) {
  const tot = cats.map((_, i) => series.reduce((s, se) => s + se.values[i], 0)), yHi = Math.max(1, ...tot)*1.08;
  const { svg, X, Y } = frame(host, { xLo: -0.5, xHi: cats.length - 0.5, yLo: 0, yHi, yLabel, xLabel, xTicks: cats.map((_, i) => i), xFmt: i => cats[i] });
  const bw = Math.min(46, (X(1) - X(0))*0.55);
  cats.forEach((c, i) => { let acc = 0; series.forEach((se, si) => { const v = se.values[i]; if (!v) return; const y0 = Y(acc), y1 = Y(acc + v);
    const r = el('rect', { x: X(i) - bw/2, y: y1 + 1, width: bw, height: Math.max(0, y0 - y1 - 2), fill: se.color || COL[si], rx: si === series.length - 1 || series.slice(si + 1).every(s => !s.values[i]) ? 4 : 0 }, svg);
    r.addEventListener('mousemove', e => showTip(e, `<b>${c}</b><br>${se.name}: ${v} (${Math.round(100*v/tot[i])}%)`)); r.addEventListener('mouseleave', hideTip); acc += v; });
    txt(svg, X(i), Y(tot[i]) - 6, tot[i], { 'text-anchor': 'middle', class: 'rowlab' }); });
}
// predicted vs measured with the y = x line
export function predActual(host, pts, { unit, onClick, nameP, nameA }) {
  const v = pts.flatMap(p => [p.actual, p.pred]).filter(finite); if (!v.length) { host.innerHTML = ''; return; }
  const lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo)*0.08 || 1, L = lo - pad, Hh = hi + pad;
  const { svg, X, Y } = frame(host, { xLo: L, xHi: Hh, yLo: L, yHi: Hh, xLabel: `${nameA} (${unit})`, yLabel: `${nameP} (${unit})` });
  el('line', { x1: X(L), y1: Y(L), x2: X(Hh), y2: Y(Hh), class: 'diag' }, svg);
  for (const p of pts) { const c = el('circle', { cx: X(p.actual), cy: Y(p.pred), r: 4.5, fill: COL[0], stroke: '#fff', 'stroke-width': 1.5, class: 'pt' }, svg);
    c.addEventListener('mousemove', e => showTip(e, `<b>${p.label}</b><br>${nameA}: ${fmt(p.actual)} ${unit}<br>${nameP}: ${fmt(p.pred)} ${unit}`)); c.addEventListener('mouseleave', hideTip);
    if (onClick) c.addEventListener('click', () => onClick(p)); }
}
// horizontal bars, one per row, e.g. error relative to guessing the average
export function hbars(host, rows, { xLabel, labelW = 150, lo = 0, hi = 1, fmtv = v => v.toFixed(2) }) {
  host.innerHTML = ''; const W = Math.max(360, host.clientWidth || 520), rowH = 30, H = rows.length*rowH + 46, m = { l: labelW, r: 80, t: 8 };
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart' }, host), X = v => m.l + (v - lo)/(hi - lo)*(W - m.l - m.r), g = el('g', { class: 'axis' }, svg);
  for (const v of ticks(lo, hi, 5)) { el('line', { x1: X(v), x2: X(v), y1: m.t, y2: H - 34, class: v === 0 ? 'zero' : 'grid' }, g); txt(g, X(v), H - 20, fmt(v), { 'text-anchor': 'middle' }); }
  txt(g, (m.l + W - m.r)/2, H - 4, xLabel, { 'text-anchor': 'middle', class: 'lab' });
  rows.forEach((r, i) => { const y = m.t + i*rowH + 6, v = Math.max(lo, Math.min(hi, r.v)), x0 = X(Math.max(lo, 0)), x1 = X(v);
    txt(svg, m.l - 10, y + 13, r.name, { 'text-anchor': 'end', class: 'rowlab' });
    const b = el('rect', { x: Math.min(x0, x1), y, width: Math.max(2, Math.abs(x1 - x0)), height: rowH - 12, rx: 3, fill: r.v >= 0 ? COL[0] : '#9aa5b1' }, svg);
    txt(svg, Math.max(x0, x1) + 6, y + 13, fmtv(r.v), { class: 'rowlab' });
    b.addEventListener('mousemove', e => showTip(e, r.tip)); b.addEventListener('mouseleave', hideTip); });
}
export function legend(items) { return '<div class="legend">' + items.map((it, i) => `<span><i style="background:${it.color || COL[i]}"></i>${it.name}</span>`).join('') + '</div>'; }
// dots per group (labelled on hover) + a bar at the group mean; used for the grain-type comparison
export function strip(host, groups, { yLabel, onClick, fmtv = v => v.toFixed(2), H = 260 }) {
  const all = groups.flatMap(g => g.points.map(p => p.y)).filter(finite); if (!all.length) { host.innerHTML = '<p class="mut">—</p>'; return; }
  const pad = (Math.max(...all) - Math.min(...all))*0.1 || 1, yLo = Math.min(0, Math.min(...all) - pad), yHi = Math.max(0, Math.max(...all) + pad);
  const n = groups.length, f = frame(host, { xLo: -0.5, xHi: n - 0.5, yLo, yHi, yLabel, H, xTicks: groups.map((_, i) => i), xFmt: i => groups[i].name, left: 50 }), { svg, X, Y } = f;
  el('line', { x1: X(-0.5), x2: X(n - 0.5), y1: Y(0), y2: Y(0), class: 'zero' }, svg);
  groups.forEach((g, i) => { const pts = g.points.filter(p => finite(p.y)); if (!pts.length) return;
    const mu = pts.reduce((a, p) => a + p.y, 0)/pts.length, w = Math.min(46, (X(1) - X(0))*0.42);
    el('line', { x1: X(i) - w/2, x2: X(i) + w/2, y1: Y(mu), y2: Y(mu), stroke: g.color, 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
    pts.forEach((p, k) => { const jx = ((k*0.618) % 1 - 0.5)*w*0.9, c = el('circle', { cx: X(i) + jx, cy: Y(p.y), r: 4.5, fill: g.color, stroke: '#fff', 'stroke-width': 1.5, class: 'pt' }, svg);
      c.addEventListener('mousemove', e => showTip(e, `<b>${p.label}</b> · ${g.name}<br>${fmtv(p.y)}`)); c.addEventListener('mouseleave', hideTip); if (onClick) c.addEventListener('click', () => { hideTip(); onClick(p); }); });
    txt(svg, X(i), Y(yHi) + 12, `n = ${pts.length}`, { 'text-anchor': 'middle', class: 'mut' }); });
}
