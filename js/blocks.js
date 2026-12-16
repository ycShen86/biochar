// Blocks tab: a section × size matrix of every block, drawn at true scale (mm) from the current annotations.
// Before faces are rectified to the nominal rectangle; after faces are rotated so the grain runs vertically and
// clipped to the after outline. Textures are cut from the photos in the browser and cached until the annotation changes.
import { centroid, beforeScale, faceMetrics, ACROSS_MM, MMPX_FIXED } from './geom.js?v=20261216142424';
import { homography } from './grain.js?v=20261216142424';
import { faceCracks } from './cracks.js?v=20261216142424';
import { showTip, hideTip } from './charts.js?v=20261216142424';

const PXMM = 4, GAP_MM = 8;
export const DIRCOL = ['#3d9bff', '#ff8a3d', '#22d3a8'];   // along / across / oblique, lightened for the dark char
export function fitCanvas(cv, W, H) { const d = devicePixelRatio || 1; cv.width = Math.round(W*d); cv.height = Math.round(H*d); cv.style.width = W + 'px'; cv.style.height = H + 'px'; const cx = cv.getContext('2d'); cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H); return cx; }
export const SIZES = [1.5, 2.5, 3.5, 4.5, 5.5, 6.5], SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F'];
const RAMP = ['#f6f9fe', '#e6f0fc', '#d3e5fa', '#bdd7f6', '#a4c8f1']; // one hue, light → dark (sequential)

function orderCorners(outline, grainDeg) {   // clockwise corners, first edge across the grain
  const c = centroid(outline); let P = [...outline].sort((a, b) => Math.atan2(a[1]-c[1], a[0]-c[0]) - Math.atan2(b[1]-c[1], b[0]-c[0]));
  const g = (grainDeg ?? 90)*Math.PI/180, gv = [Math.cos(g), Math.sin(g)];
  const score = k => { const p = P[k], q = P[(k+1) % 4], v = [q[0]-p[0], q[1]-p[1]], L = Math.hypot(...v) || 1; return Math.abs((v[0]*gv[0] + v[1]*gv[1])/L); };
  let best = 0; for (let k = 1; k < 4; k++) if (score(k) < score(best) - 1e-9) best = k;
  if (best >= 2) best -= 2;   // of the two edges across the grain, keep a stable choice
  return P.map((_, i) => P[(i + best) % 4]);
}
async function decode(blob, size, f) {
  if (f < 1 && size?.[0]) { try { return { bmp: await createImageBitmap(blob, { resizeWidth: Math.max(1, Math.round(size[0]*f)), resizeHeight: Math.max(1, Math.round(size[1]*f)), resizeQuality: 'medium' }), f }; } catch (e) {} }
  const bmp = await createImageBitmap(blob); return { bmp, f: size?.[0] ? bmp.width/size[0] : 1 };
}
async function beforeTex(blob, a, along) {
  const bs = beforeScale(a, along); if (!bs) return null;
  const { bmp, f } = await decode(blob, a.size, Math.min(1, PXMM*bs.mmpx*1.5));
  const SW = bmp.width, SH = bmp.height, src = new OffscreenCanvas(SW, SH).getContext('2d'); src.drawImage(bmp, 0, 0); bmp.close();
  const sd = src.getImageData(0, 0, SW, SH).data, W = Math.round(ACROSS_MM*PXMM), H = Math.round(along*PXMM);
  const P = orderCorners(a.outline, a.grain_deg).map(p => [p[0]*f, p[1]*f]), Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], P);
  const cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d'), img = cx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x + 0.5, Y = y + 0.5, w = Hm[2][0]*X + Hm[2][1]*Y + Hm[2][2], u = (Hm[0][0]*X + Hm[0][1]*Y + Hm[0][2])/w - 0.5, v = (Hm[1][0]*X + Hm[1][1]*Y + Hm[1][2])/w - 0.5;
    const x0 = Math.min(Math.max(Math.floor(u), 0), SW - 1), y0 = Math.min(Math.max(Math.floor(v), 0), SH - 1), x1 = Math.min(x0 + 1, SW - 1), y1 = Math.min(y0 + 1, SH - 1), fx = Math.min(Math.max(u - x0, 0), 1), fy = Math.min(Math.max(v - y0, 0), 1);
    const o = (y*W + x)*4, i00 = (y0*SW + x0)*4, i10 = (y0*SW + x1)*4, i01 = (y1*SW + x0)*4, i11 = (y1*SW + x1)*4;
    for (let ch = 0; ch < 3; ch++) d[o + ch] = (sd[i00 + ch]*(1 - fx) + sd[i10 + ch]*fx)*(1 - fy) + (sd[i01 + ch]*(1 - fx) + sd[i11 + ch]*fx)*fy;
    d[o + 3] = 255; }
  cx.putImageData(img, 0, 0); return { cv, w: ACROSS_MM, h: along };
}
// after: photo px → mm, rotated so the grain is vertical, centred on the outline centroid
export function afterFrame(a, mmA) {
  if (!a?.outline?.length) return null; const c = centroid(a.outline), th = (90 - (a.grain_deg ?? 90))*Math.PI/180, cs = Math.cos(th), sn = Math.sin(th);
  const map = p => { const x = p[0] - c[0], y = p[1] - c[1]; return [(x*cs - y*sn)*mmA, (x*sn + y*cs)*mmA]; };
  const Q = a.outline.map(map), xs = Q.map(q => q[0]), ys = Q.map(q => q[1]);
  return { c, th, map, Q, x0: Math.min(...xs), y0: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
async function afterTex(blob, a, mmA) {
  const fr = afterFrame(a, mmA); if (!fr) return null;
  const { bmp, f } = await decode(blob, a.size, Math.min(1, PXMM*mmA*1.5));
  const W = Math.max(1, Math.round(fr.w*PXMM)), H = Math.max(1, Math.round(fr.h*PXMM)), cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d');
  cx.beginPath(); fr.Q.forEach((q, i) => cx[i ? 'lineTo' : 'moveTo']((q[0] - fr.x0)*PXMM, (q[1] - fr.y0)*PXMM)); cx.closePath(); cx.clip();
  cx.translate(-fr.x0*PXMM, -fr.y0*PXMM); cx.scale(PXMM*mmA, PXMM*mmA); cx.rotate(fr.th); cx.translate(-fr.c[0], -fr.c[1]); cx.scale(1/f, 1/f);
  cx.drawImage(bmp, 0, 0); bmp.close(); return { cv };
}

export class Blocks {
  // app: { S, t, lang(), photoPath(k, side), crackOpt(), open(key) }
  constructor(host, app) { this.host = host; this.app = app; this.tex = new Map(); this.queue = []; this.busy = false; this.cells = new Map(); this.gen = 0;
    this.onTex = k => { const c = this.cells.get(k.split('_')[0]); if (c && this.visible) c.draw(); };
    new ResizeObserver(() => { if (this.visible) this.render(); }).observe(host); }
  hashB(a) { return JSON.stringify([a.before?.file, a.before?.outline, a.before?.grain_deg, a.along_mm]); }
  hashA(a, mmA) { return JSON.stringify([a.after?.file, a.after?.outline, a.after?.grain_deg, +mmA.toFixed(7)]); }
  texFor(k, side) {
    const { S } = this.app, a = S.ann[k]; if (!a) return null; const mmA = MMPX_FIXED*S.cf.f, id = k + '|' + side;
    const h = side === 'before' ? this.hashB(a) : this.hashA(a, mmA), e = this.tex.get(id);
    if (e?.hash === h) return e.t;
    if (!this.queue.some(q => q.id === id && q.hash === h)) { this.queue.push({ id, k, side, hash: h }); this.pump(); }
    return e?.t || null;   // stale texture is shown until the new one is ready
  }
  async pump() {
    if (this.busy) return; this.busy = true;
    try { while (this.queue.length) { const job = this.queue.shift(), { S } = this.app, a = S.ann[job.k]; if (!a) continue;
        const path = this.app.photoPath(job.k, job.side); let t = null;
        try { const blob = path ? await S.src.file(path) : null;
          if (blob) t = job.side === 'before' ? (a.before?.outline?.length === 4 ? await beforeTex(blob, a.before, a.along_mm) : null) : await afterTex(blob, a.after, MMPX_FIXED*S.cf.f); } catch (e) { t = null; }
        this.tex.set(job.id, { hash: job.hash, t }); this.onTex(job.k);
        this.progress(); } } finally { this.busy = false; this.progress(); }
  }
  progress() { const el = this.host.querySelector('.bprog'); if (el) el.textContent = this.queue.length ? `${this.app.t('Loading photos')}… ${this.queue.length}` : ''; }
  metricsOf(k) {
    const { S } = this.app, a = S.ann[k]; if (!a) return null; const fm = faceMetrics(a, S.cf); if (!fm.am) return { status: a.status };
    const c = faceCracks(a, fm.mmA, this.app.crackOpt()).face;
    return { status: a.status, across: fm.am.across_shrink*100, along: fm.am.along_shrink*100, area: fm.am.area_shrink*100, crack_mm: c.crack_total_mm ?? fm.cs.total_mm, cracks: c.cracks_merged ?? fm.cs.count, shear: fm.am.shear_deg };
  }
  render() {
    const { S, t } = this.app; this.visible = true; if (!S.src) return;
    const face = this.host.querySelector('#bkFace').value, mode = this.host.querySelector('#bkMode').value, metric = this.host.querySelector('#bkMetric').value;
    const grid = this.host.querySelector('.bgrid'), labs = new Set(S.keys.map(k => k.split('_')[0]));
    const sizes = SIZES.filter(s => SECTIONS.some(sec => labs.has(sec + s)) || s === 6.5);
    const val = lab => { const v = ['F', 'B'].map(f => this.metricsOf(lab + '_' + f)?.[metric]).filter(Number.isFinite); return v.length ? v.reduce((p, q) => p + q, 0)/v.length : NaN; };
    const vals = [...labs].map(val).filter(Number.isFinite), lo = Math.min(...vals), hi = Math.max(...vals);
    const tint = v => !Number.isFinite(v) || metric === 'none' ? '#fff' : RAMP[Math.min(RAMP.length - 1, Math.floor((v - lo)/((hi - lo) || 1)*RAMP.length))];
    // one common scale for every cell
    const W = grid.clientWidth || 1200, headW = 28, cellW = (W - headW - 6*sizes.length)/sizes.length;
    const widthMM = mode === 'both' ? 2*ACROSS_MM + GAP_MM : ACROSS_MM + 4, maxAlong = Math.max(...sizes.filter(s => SECTIONS.some(sec => labs.has(sec + s))).map(s => s*25.4), 38.1);
    const s = Math.max(0.4, Math.min((cellW - 12)/widthMM, 2.6)), cellH = Math.ceil(maxAlong*1.04*s) + 8;
    grid.style.gridTemplateColumns = `${headW}px repeat(${sizes.length}, minmax(0,1fr))`; grid.innerHTML = ''; this.cells.clear();
    const add = (cls, txt) => { const d = document.createElement('div'); d.className = cls; if (txt != null) d.textContent = txt; grid.appendChild(d); return d; };
    add('bh'); for (const z of sizes) add('bh', z + '″');
    for (const sec of SECTIONS) { add('bh row', sec);
      for (const z of sizes) { const lab = sec + z, k = lab + '_' + face, cell = add('bcell');
        if (!labs.has(lab)) { cell.classList.add('empty'); cell.style.height = cellH + 34 + 'px'; const m = document.createElement('span'); m.className = 'mut small'; m.textContent = z === 6.5 ? t('No photos yet') : '—'; cell.appendChild(m); continue; }
        const m = this.metricsOf(k), v = val(lab); cell.style.background = tint(v);
        const cv = document.createElement('canvas'), cap = document.createElement('div'); cap.className = 'bcap'; cell.append(cv, cap);
        const st = m?.status === 'reviewed' ? '' : `<span class="badge">${t(m?.status === 'edited' ? 'edited' : 'auto')}</span>`;
        cap.innerHTML = `<b>${lab}</b>${st}<span class="sp"></span><span>${metric === 'none' ? '' : fmtMetric(metric, v)}</span>`;
        const draw = () => this.drawCell(cv, k, mode, s, cellW - 8, cellH);
        this.cells.set(lab, { draw }); draw();
        cell.onmousemove = e => showTip(e, this.tipHtml(lab)); cell.onmouseleave = hideTip; cell.onclick = () => { hideTip(); this.app.open(k); }; } }
    const lg = this.host.querySelector('.blegend');
    lg.innerHTML = metric === 'none' || !vals.length ? '' : `<span>${t(METRICS.find(x => x[0] === metric)[1])}:</span> ${fmtMetric(metric, lo)} ${RAMP.map(c => `<i style="background:${c}"></i>`).join('')} ${fmtMetric(metric, hi)}`;
    this.progress();
  }
  drawCell(cv, k, mode, s, Wc, Hc) {
    const cx = fitCanvas(cv, Wc, Hc); if (!this.app.S.ann[k]) return;
    const slots = mode === 'both' ? [['before', Wc/2 - (GAP_MM/2 + ACROSS_MM/2)*s], ['after', Wc/2 + (GAP_MM/2 + ACROSS_MM/2)*s]] : [[mode, Wc/2]];
    for (const [side, x] of slots) this.drawFace(cx, k, side, x, Hc/2, s, { cracks: 'plain' });
  }
  // draw one face centred at (x, y) with s css-px per mm. opt: { cracks: 'none'|'plain'|'dir', ghost: bool (before as a dashed outline), alpha }
  drawFace(cx, k, side, x, y, s, opt = {}) {
    const { S } = this.app, a = S.ann[k]; if (!a) return null;
    if (side === 'before') { const w = ACROSS_MM*s, h = a.along_mm*s, x0 = x - w/2, y0 = y - h/2;
      if (opt.ghost) { cx.save(); cx.setLineDash([4, 3]); cx.strokeStyle = '#8a8f96'; cx.lineWidth = 1; cx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1); cx.restore(); return { w, h }; }
      const T = a.before?.outline?.length === 4 ? this.texFor(k, 'before') : null;
      cx.save(); cx.globalAlpha = opt.alpha ?? 1; if (T) cx.drawImage(T.cv, x0, y0, w, h); else { cx.fillStyle = '#e9e2d6'; cx.fillRect(x0, y0, w, h); } cx.restore();
      cx.strokeStyle = 'rgba(0,0,0,.35)'; cx.lineWidth = 1; cx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1); return { w, h }; }
    const mmA = MMPX_FIXED*S.cf.f, fr = afterFrame(a.after, mmA);
    if (!fr) { cx.fillStyle = '#9aa5b1'; cx.font = '12px sans-serif'; cx.textAlign = 'center'; cx.fillText(this.app.t('No after photo'), x, y); return null; }
    const T = this.texFor(k, 'after'), ox = x - (fr.x0 + fr.w/2)*s, oy = y - (fr.y0 + fr.h/2)*s, P = q => [ox + q[0]*s, oy + q[1]*s];
    cx.save(); cx.beginPath(); fr.Q.forEach((q, i) => cx[i ? 'lineTo' : 'moveTo'](...P(q))); cx.closePath();
    if (T) { cx.save(); cx.clip(); cx.drawImage(T.cv, ox + fr.x0*s, oy + fr.y0*s, fr.w*s, fr.h*s); cx.restore(); } else { cx.fillStyle = '#3a3633'; cx.fill(); }
    cx.strokeStyle = 'rgba(0,0,0,.45)'; cx.lineWidth = 1; cx.stroke(); cx.restore();
    const mode = opt.cracks ?? 'plain';
    if (mode !== 'none') { const polys = (a.after.cracks || []).filter(c => c.length >= 2); let dirOf = () => '#ffd43b';
      if (mode === 'dir' && polys.length) { const fc = faceCracks(a, mmA, this.app.crackOpt()), col = { along: DIRCOL[0], across: DIRCOL[1], oblique: DIRCOL[2] }; dirOf = i => col[fc.cracks[fc.gid[i]]?.direction] || '#ffd43b'; }
      cx.lineWidth = opt.crackWidth ?? 1.4; cx.lineJoin = cx.lineCap = 'round';
      polys.forEach((c, i) => { cx.strokeStyle = dirOf(i); cx.beginPath(); c.forEach((p, j) => cx[j ? 'lineTo' : 'moveTo'](...P(fr.map(p)))); cx.stroke(); }); }
    return { w: fr.w*s, h: fr.h*s, top: oy + fr.y0*s, bottom: oy + (fr.y0 + fr.h)*s };
  }
  tipHtml(lab) {
    const t = this.app.t, rows = ['F', 'B'].map(f => [f, this.metricsOf(lab + '_' + f)]).filter(r => r[1]);
    const c = (m, key, dgt, u) => Number.isFinite(m?.[key]) ? m[key].toFixed(dgt) + u : '–';
    return `<b>${lab}</b><table class="tt"><tr><th></th>${rows.map(r => `<th>${r[0]}</th>`).join('')}</tr>` +
      [['Across-grain shrinkage', 'across', 1, '%'], ['Along-grain shrinkage', 'along', 1, '%'], ['Area shrinkage', 'area', 1, '%'], ['Shear angle', 'shear', 1, '°'], ['Merged cracks', 'cracks', 0, ''], ['Total length', 'crack_mm', 0, ' mm']]
        .map(([n, key, dgt, u]) => `<tr><td>${t(n)}</td>${rows.map(r => `<td>${c(r[1], key, dgt, u)}</td>`).join('')}</tr>`).join('') +
      `<tr><td>${t('Status')}</td>${rows.map(r => `<td>${t(r[1].status === 'reviewed' ? 'reviewed' : r[1].status === 'edited' ? 'edited' : 'auto')}</td>`).join('')}</tr></table><span class="mut">${t('click to edit')}</span>`;
  }
}
export const METRICS = [['none', 'None'], ['across', 'Across-grain shrinkage'], ['along', 'Along-grain shrinkage'], ['area', 'Area shrinkage'], ['crack_mm', 'Total crack length (mm)'], ['cracks', 'Merged cracks']];
function fmtMetric(m, v) { if (!Number.isFinite(v)) return '–'; return m === 'crack_mm' ? v.toFixed(0) + ' mm' : m === 'cracks' ? v.toFixed(1) : v.toFixed(1) + '%'; }
