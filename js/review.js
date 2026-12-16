// One photo panel of the review tab (before or after): draw the photo with outline, tape, grain arrow and cracks; edit them.
import { centroid, segDist, nearestCrack, grainArrow } from './geom.js?v=20261216145734';
export class View {
  constructor(sec, app) {
    this.app = app; this.side = sec.dataset.side; this.cv = sec.querySelector('canvas'); this.ctx = this.cv.getContext('2d'); this.msg = sec.querySelector('.msg');
    this.bmp = null; this.W = 0; this.H = 0; this.s = 1; this.ox = 0; this.oy = 0; this.tool = 'edit'; this.drag = null; this.draft = null;
    this.rot = +(localStorage.getItem('bw-rot-' + this.side) || 0); this.rotMode = localStorage.getItem('bw-rotmode-' + this.side) || 'fixed';
    new ResizeObserver(() => { this.size(); this.draw(); }).observe(this.cv);
    sec.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { this.tool = b.dataset.tool; this.draft = null; sec.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); this.draw(); });
    sec.querySelector('[data-act=fit]').onclick = () => { this.fit(); this.draw(); };
    this.setRot = (r, mode = 'fixed') => { this.rot = ((r % 360) + 360) % 360; this.rotMode = mode; localStorage.setItem('bw-rot-' + this.side, this.rot); localStorage.setItem('bw-rotmode-' + this.side, mode); this.fit(); this.draw(); };
    sec.querySelector('[data-act=rl]').onclick = () => this.setRot(Math.round(this.rot/90)*90 - 90);
    sec.querySelector('[data-act=rr]').onclick = () => this.setRot(Math.round(this.rot/90)*90 + 90);
    sec.querySelector('[data-act=rg]').onclick = () => { const a = this.ann(); if (a) this.setRot(90 - (a.grain_deg ?? 90), 'grain'); };
    sec.querySelector('[data-act=reset]').onclick = () => app.resetSide(this.side);
    sec.querySelector('[data-act=merge]')?.addEventListener('click', () => { this.finishCrack(); app.mergeCracks(); });
    const c = this.cv;
    c.addEventListener('wheel', e => { e.preventDefault(); const r = c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, f = Math.exp(-e.deltaY*0.0015);
      this.ox = mx - (mx - this.ox)*f; this.oy = my - (my - this.oy)*f; this.s *= f; this.draw(); }, { passive: false });
    c.addEventListener('pointerdown', e => this.down(e)); c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', () => this.up()); c.addEventListener('dblclick', e => this.dbl(e));
    c.addEventListener('contextmenu', e => { e.preventDefault(); this.rightClick(e); });
  }
  size() { const r = this.cv.getBoundingClientRect(), d = devicePixelRatio || 1; this.cv.width = Math.max(1, r.width*d); this.cv.height = Math.max(1, r.height*d); this.cw = r.width; this.ch = r.height; }
  fit() {
    if (!this.W || !this.cw) return; const a = this.ann(), r = this.rot*Math.PI/180, R = p => [p[0]*Math.cos(r) - p[1]*Math.sin(r), p[0]*Math.sin(r) + p[1]*Math.cos(r)];
    let P = [...(a?.outline || []), ...(a?.tape || [])]; if (!P.length) P = [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]]; P = P.map(R);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), m = 0.12*Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m;
    const s = Math.min(this.cw/(x1 - x0), this.ch/(y1 - y0))*0.97; this.s = s; this.ox = (this.cw - (x1 + x0)*s)/2; this.oy = (this.ch - (y1 + y0)*s)/2;
  }
  async load(blob, want) {
    this.bmp = null; this.msg.style.display = 'flex'; this.msg.textContent = this.app.t(blob ? 'Loading…' : 'No image'); this.draw(); if (!blob) return;
    const tok = (this.tok = Symbol());
    try {
      const probe = await createImageBitmap(blob), W = probe.width, H = probe.height; let bmp = probe; const MAX = 2600;
      this.warn = want && (want[0] !== W || want[1] !== H) ? this.app.t('size_warn').replace('{now}', `${W}×${H}`).replace('{was}', `${want[0]}×${want[1]}`) : '';
      if (Math.max(W, H) > MAX) { const k = MAX/Math.max(W, H); bmp = await createImageBitmap(blob, { resizeWidth: Math.round(W*k), resizeHeight: Math.round(H*k), resizeQuality: 'high' }); probe.close(); }
      if (tok !== this.tok) return;
      this.bmp = bmp; this.W = W; this.H = H; this.msg.style.display = 'none'; this.size(); this.fit(); this.draw();
    } catch (e) { this.msg.textContent = 'Cannot read image: ' + (e?.message || e); }
  }
  ann() { return this.app.cur() ? this.app.cur()[this.side] : null; }
  toImg(e) { const b = this.cv.getBoundingClientRect(), x = (e.clientX - b.left - this.ox)/this.s, y = (e.clientY - b.top - this.oy)/this.s, r = -this.rot*Math.PI/180; return [x*Math.cos(r) - y*Math.sin(r), x*Math.sin(r) + y*Math.cos(r)]; }
  handles() { const a = this.ann(), H = []; if (!a) return H;
    (a.outline || []).forEach((p, i) => H.push({ kind: 'outline', i, p })); (a.tape || []).forEach((p, i) => H.push({ kind: 'tape', i, p }));
    const g = grainArrow(a); if (g) { H.push({ kind: 'grain', i: 0, p: g[0] }); H.push({ kind: 'grain', i: 1, p: g[1] }); } return H; }
  hit(pt) { const tol = 10/this.s; let best = null, bd = tol; for (const h of this.handles()) { const d = Math.hypot(h.p[0] - pt[0], h.p[1] - pt[1]); if (d < bd) { bd = d; best = h; } } return best; }
  down(e) {
    if (!this.bmp || !this.app.cur()) return; this.cv.setPointerCapture(e.pointerId); const p = this.toImg(e);
    if (e.button === 1) { this.drag = { pan: true, x: e.clientX, y: e.clientY, ox: this.ox, oy: this.oy }; return; }
    if (this.tool === 'crack' && this.side === 'after') { if (!this.draft) this.draft = []; this.draft.push(p); this.draw(); return; }
    if (this.tool === 'erase' && this.side === 'after') { const a = this.ann(); const i = nearestCrack(a.cracks || [], p, 12/this.s); if (i >= 0) { this.app.pushUndo(); a.cracks.splice(i, 1); this.app.changed(); } return; }
    const h = this.hit(p); if (h) { this.app.pushUndo(); this.drag = { h }; return; }
    this.drag = { pan: true, x: e.clientX, y: e.clientY, ox: this.ox, oy: this.oy };
  }
  move(e) {
    if (!this.bmp) return; const p = this.toImg(e); this.mouse = p;
    if (this.drag?.pan) { this.ox = this.drag.ox + e.clientX - this.drag.x; this.oy = this.drag.oy + e.clientY - this.drag.y; this.draw(); return; }
    if (this.drag?.h) { const { kind, i } = this.drag.h, a = this.ann();
      if (kind === 'grain') { const c = centroid(a.outline); a.grain_deg = ((Math.atan2(p[1] - c[1], p[0] - c[0])*180/Math.PI) % 180 + 180) % 180; }
      else a[kind][i] = [Math.round(p[0]*10)/10, Math.round(p[1]*10)/10];
      this.app.changed(false); return; }
    const h = this.tool === 'edit' ? this.hit(p) : null; this.cv.style.cursor = h ? 'grab' : this.tool === 'edit' ? 'default' : 'crosshair';
    if (this.draft) this.draw();
  }
  up() { if (this.drag?.h) this.app.changed(); this.drag = null; }
  dbl(e) {
    const p = this.toImg(e);
    if (this.tool === 'crack' && this.side === 'after') { this.finishCrack(); return; }
    if (this.tool !== 'edit' || this.side !== 'after') return;
    const a = this.ann(); if (!a.outline) return; let best = -1, bd = 12/this.s;
    for (let i = 0; i < a.outline.length; i++) { const d = segDist(p, a.outline[i], a.outline[(i + 1) % a.outline.length]); if (d < bd) { bd = d; best = i; } }
    if (best >= 0) { this.app.pushUndo(); a.outline.splice(best + 1, 0, [p[0], p[1]]); this.app.changed(); }
  }
  rightClick(e) { if (this.side !== 'after' || this.tool !== 'edit') return; const h = this.hit(this.toImg(e));
    if (h?.kind === 'outline' && this.ann().outline.length > 3) { this.app.pushUndo(); this.ann().outline.splice(h.i, 1); this.app.changed(); } }
  finishCrack() {
    if (this.draft) { const pts = this.draft.filter((p, i, A) => !i || Math.hypot(p[0] - A[i-1][0], p[1] - A[i-1][1]) > 1);
      if (pts.length >= 2) { this.app.pushUndo(); const a = this.ann(); (a.cracks = a.cracks || []).push(pts.map(p => [Math.round(p[0]), Math.round(p[1])])); this.app.changed(); } }
    this.draft = null; this.draw();
  }
  draw() {
    const d = devicePixelRatio || 1, c = this.ctx; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, this.cw || 0, this.ch || 0); if (!this.bmp) return;
    c.save(); c.translate(this.ox, this.oy); c.scale(this.s, this.s); c.rotate(this.rot*Math.PI/180);
    c.imageSmoothingQuality = 'high'; c.drawImage(this.bmp, 0, 0, this.W, this.H);
    const a = this.ann(), px = n => n/this.s;
    if (a) {
      const poly = (P, col, w, close = true, dash = []) => { if (!P || P.length < 2) return; c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (close) c.closePath(); c.setLineDash(dash.map(px)); c.lineWidth = px(w); c.strokeStyle = col; c.stroke(); c.setLineDash([]); };
      const dots = (P, col) => (P || []).forEach(p => { c.beginPath(); c.arc(p[0], p[1], px(5), 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = px(2); c.strokeStyle = col; c.stroke(); });
      poly(a.tape, '#f08c00', 2, true, [6, 4]); dots(a.tape, '#f08c00');
      poly(a.outline, '#2f9e44', 2.2); dots(a.outline, '#2f9e44');
      const gid = this.side === 'after' ? this.app.crackGroups?.() : null, pal = ['#e03131', '#c2255c', '#9c36b5', '#e8590c', '#d6336c', '#a61e4d'];
      (a.cracks || []).forEach((cr, i) => poly(cr, gid ? pal[gid[i] % pal.length] : '#e03131', 3, false));
      const g = grainArrow(a);
      if (g) { c.beginPath(); c.moveTo(g[0][0], g[0][1]); c.lineTo(g[1][0], g[1][1]); c.lineWidth = px(2.5); c.strokeStyle = '#ae3ec9'; c.stroke(); dots(g, '#ae3ec9');
        c.font = `600 ${px(13)}px sans-serif`; c.fillStyle = '#ae3ec9'; c.fillText(this.app.t('mean grain direction'), g[1][0] + px(8), g[1][1]); }
      if (this.draft) { const P = this.mouse ? [...this.draft, this.mouse] : this.draft; poly(P, '#e03131', 2, false, [5, 4]); dots(this.draft, '#e03131'); }
    }
    c.restore();
    if (this.warn) { c.font = '600 13px sans-serif'; c.fillStyle = '#e03131'; c.fillText(this.warn, 10, this.ch - 12); }
  }
}
