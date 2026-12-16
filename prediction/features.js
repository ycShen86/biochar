// Grain features computed in the browser. Mirrors feat.py (OpenCV) so a photo uploaded
// on the page is measured the same way as the training photos.
export const PX = 5.0;   // pixels per mm of the rectified block image

// ---- small image helpers on Float32Array (row-major, w × h) ----
function reflect101(i, n) { if (n === 1) return 0; while (i < 0 || i >= n) i = i < 0 ? -i : 2*n - 2 - i; return i; }
function gaussKernel(sigma) {
  const k = Math.max(1, Math.round(sigma*8 + 1)) | 1, r = (k - 1)/2, g = new Float32Array(k); let s = 0;
  for (let i = 0; i < k; i++) { g[i] = Math.exp(-((i - r)**2)/(2*sigma*sigma)); s += g[i]; }
  for (let i = 0; i < k; i++) g[i] /= s; return g;
}
function convRows(src, w, h, g) {
  const r = (g.length - 1)/2, out = new Float32Array(w*h);
  for (let y = 0; y < h; y++) { const o = y*w;
    for (let x = 0; x < w; x++) { let s = 0; for (let k = 0; k < g.length; k++) s += g[k]*src[o + reflect101(x + k - r, w)]; out[o + x] = s; } }
  return out;
}
function convCols(src, w, h, g) {
  const r = (g.length - 1)/2, out = new Float32Array(w*h);
  for (let y = 0; y < h; y++) for (let k = 0; k < g.length; k++) { const yy = reflect101(y + k - r, h), gk = g[k], o = y*w, oo = yy*w;
    for (let x = 0; x < w; x++) out[o + x] += gk*src[oo + x]; }
  return out;
}
export function blur(src, w, h, sx, sy = sx) { return convCols(convRows(src, w, h, gaussKernel(sx)), w, h, gaussKernel(sy)); }
function sobel(src, w, h) {
  const gx = new Float32Array(w*h), gy = new Float32Array(w*h), P = (x, y) => src[reflect101(y, h)*w + reflect101(x, w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    gx[y*w + x] = (P(x+1, y-1) + 2*P(x+1, y) + P(x+1, y+1)) - (P(x-1, y-1) + 2*P(x-1, y) + P(x-1, y+1));
    gy[y*w + x] = (P(x-1, y+1) + 2*P(x, y+1) + P(x+1, y+1)) - (P(x-1, y-1) + 2*P(x, y-1) + P(x+1, y-1));
  }
  return [gx, gy];
}
const mean = a => { let s = 0; for (const v of a) s += v; return s/a.length; };
const std = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m)**2; return Math.sqrt(s/a.length); };

// ImageData (rectified, grain vertical) -> grayscale cropped like feat.load()
export function grayCrop(img) {
  const { width: W, height: H, data } = img;
  const y0 = Math.floor(0.08*H), y1 = Math.floor(0.92*H), x0 = Math.floor(0.06*W), x1 = Math.floor(0.94*W), w = x1 - x0, h = y1 - y0, g = new Float32Array(w*h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0)*W + x + x0)*4;
    g[y*w + x] = Math.round(0.299*data[i] + 0.587*data[i+1] + 0.114*data[i+2]); }
  return { g, w, h };
}
function minimaCount(p, thr, sep) {
  const idx = [];
  for (let i = 1; i < p.length - 1; i++) if (p[i] < p[i-1] && p[i] < p[i+1] && p[i] < thr) idx.push(i);
  idx.sort((a, b) => p[a] - p[b]); const keep = [];
  for (const i of idx) if (keep.every(k => Math.abs(i - k) >= sep)) keep.push(i);
  return keep.length;
}
function countPerCm(B, w, h, k, sep) {
  const sd = std(B), widthCm = w/PX/10; let n = 0, c = 0;
  for (let y = 0; y < h; y += 4) { n += minimaCount(B.subarray(y*w, y*w + w), -k*sd, sep); c++; }
  return n/c/widthCm;
}
export function grainFeatures(img) {
  const { g, w, h } = grayCrop(img);
  const big = blur(g, w, h, 25), x = g.map((v, i) => v - big[i]);
  const C1 = blur(x, w, h, 2.5, 8), C2 = blur(x, w, h, 12, 8), C = C1.map((v, i) => v - C2[i]);
  const F1 = blur(x, w, h, 0.7, 6), F2 = blur(x, w, h, 3, 6), Fn = F1.map((v, i) => v - F2[i]);
  const [gx, gy] = sobel(g, w, h);
  const Jxx = blur(gx.map(v => v*v), w, h, 8), Jyy = blur(gy.map(v => v*v), w, h, 8), Jxy = blur(gx.map((v, i) => v*gy[i]), w, h, 8);
  let sc = 0, ss = 0, sw = 0, cohSum = 0;
  for (let i = 0; i < w*h; i++) {
    const grain = 0.5*Math.atan2(2*Jxy[i], Jxx[i] - Jyy[i]) + Math.PI/2;
    const coh = Math.sqrt((Jxx[i] - Jyy[i])**2 + 4*Jxy[i]**2)/(Jxx[i] + Jyy[i] + 1e-6);
    sc += Math.cos(2*grain)*coh; ss += Math.sin(2*grain)*coh; sw += coh; cohSum += coh;
  }
  const mc = sc/sw, ms = ss/sw, R = Math.hypot(mc, ms);
  const meanDeg = 0.5*Math.atan2(ms, mc)*180/Math.PI;
  const tilt = ((((meanDeg - 90 + 90) % 180) + 180) % 180) - 90;
  const wav = 0.5*(180/Math.PI)*Math.sqrt(-2*Math.log(Math.max(R, 1e-6)));
  const fig = std(blur(g, w, h, 25))/mean(blur(g, w, h, 25));
  return { coarse_per_cm: countPerCm(C, w, h, 0.6, Math.floor(1.5*PX)), fine_per_cm: countPerCm(Fn, w, h, 0.5, 3),
           tilt_deg: tilt, waviness_deg: wav, coherence: cohSum/(w*h), figure_contrast: fig };
}

// ---- perspective rectification: 4 photo corners -> W×H mm image at PX px/mm ----
function homography(src, dst) {   // maps dst -> src (for inverse warping)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u*x, -u*y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v*x, -v*y]); b.push(v); }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c]/A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f*A[c][k]; b[r] -= f*b[c]; } }
  return [...b.map((v, i) => v/A[i][i]), 1];
}
export function rectify(srcCanvas, corners, Wmm, Hmm) {
  // corners: [top-left, top-right, bottom-right, bottom-left] in source pixels; output has the Hmm side vertical
  const W = Math.round(Wmm*PX), H = Math.round(Hmm*PX), Hm = homography(corners, [[0, 0], [W, 0], [W, H], [0, H]]);
  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true }), S = sctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height), sd = S.data, SW = S.width, SH = S.height;
  const out = new ImageData(W, H), od = out.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = Hm[6]*(x + .5) + Hm[7]*(y + .5) + 1, u = (Hm[0]*(x + .5) + Hm[1]*(y + .5) + Hm[2])/z - .5, v = (Hm[3]*(x + .5) + Hm[4]*(y + .5) + Hm[5])/z - .5;
    const x0 = Math.max(0, Math.min(SW - 2, Math.floor(u))), y0 = Math.max(0, Math.min(SH - 2, Math.floor(v))), fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0));
    const o = (y*W + x)*4, i00 = (y0*SW + x0)*4, i10 = i00 + 4, i01 = i00 + SW*4, i11 = i01 + 4;
    for (let c = 0; c < 3; c++) od[o + c] = (sd[i00 + c]*(1 - fx) + sd[i10 + c]*fx)*(1 - fy) + (sd[i01 + c]*(1 - fx) + sd[i11 + c]*fx)*fy;
    od[o + 3] = 255;
  }
  return out;
}
// rough automatic corner guess: largest wood-coloured blob, extreme points along the diagonals
export function guessCorners(canvas) {
  const s = 400/Math.max(canvas.width, canvas.height), w = Math.round(canvas.width*s), h = Math.round(canvas.height*s);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(canvas, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h).data, m = new Uint8Array(w*h);
  for (let i = 0; i < w*h; i++) { const r = d[4*i], g = d[4*i+1], b = d[4*i+2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn)/mx : 0;
    let hue = 0; if (mx !== mn) { hue = mx === r ? ((g - b)/(mx - mn)) % 6 : mx === g ? (b - r)/(mx - mn) + 2 : (r - g)/(mx - mn) + 4; hue = (hue*60 + 360) % 360; }
    m[i] = sat > 0.22 && mx > 60 && hue >= 22 && hue <= 58 ? 1 : 0; }
  const lab = new Int32Array(w*h).fill(-1); let bestId = -1, bestN = 0;
  for (let i = 0; i < w*h; i++) if (m[i] && lab[i] < 0) { let n = 0; const st = [i]; lab[i] = i;
    while (st.length) { const p = st.pop(); n++; const x = p % w, y = (p - x)/w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && m[q] && lab[q] < 0) { lab[q] = i; st.push(q); } }
    if (n > bestN) { bestN = n; bestId = i; } }
  if (bestN < 0.01*w*h) { const W = canvas.width, H = canvas.height; return [[.25*W, .3*H], [.75*W, .3*H], [.75*W, .7*H], [.25*W, .7*H]]; }
  let tl = [1e9, 0, 0], tr = [-1e9, 0, 0], br = [-1e9, 0, 0], bl = [1e9, 0, 0];
  for (let i = 0; i < w*h; i++) if (lab[i] === bestId) { const x = i % w, y = (i - x)/w;
    if (x + y < tl[0]) tl = [x + y, x, y]; if (x + y > br[0]) br = [x + y, x, y]; if (x - y > tr[0]) tr = [x - y, x, y]; if (x - y < bl[0]) bl = [x - y, x, y]; }
  return [tl, tr, br, bl].map(p => [p[1]/s, p[2]/s]);
}
// predicted "charred" look, same recipe as build_all.char_look
export function charLook(img) {
  const { width: W, height: H, data } = img, g = new Float32Array(W*H);
  for (let i = 0; i < W*H; i++) g[i] = (0.299*data[4*i] + 0.587*data[4*i+1] + 0.114*data[4*i+2])/255;
  const gb = blur(g, W, H, 0.6), out = new ImageData(W, H);
  for (let i = 0; i < W*H; i++) { const v = 0.10 + 0.42*Math.pow(gb[i], 1.6);
    out.data[4*i] = Math.min(255, v*0.92*255); out.data[4*i+1] = Math.min(255, v*0.98*255); out.data[4*i+2] = Math.min(255, v*1.06*255); out.data[4*i+3] = 255; }
  return out;
}
// the model: ridge regressions exported by build_all.py; inputs are clamped to the measured range
export function predictAll(model, x) {
  const out = {};
  for (const [name, m] of Object.entries(model.targets)) {
    let v = m.w[0];
    m.feats.forEach((f, i) => { v += m.w[i + 1]*(Math.min(Math.max(x[f], m.lo[i]), m.hi[i]) - m.mu[i])/m.sd[i]; });
    out[name] = m.log ? Math.max(0, Math.expm1(v)) : v;
  }
  return out;
}
