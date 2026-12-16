// Grain features of a before photo (port of analysis/feat.py and the band_dir part of grain_rules.py).
// Works on a grey Float32Array image (0..255), the block warped to 5 px/mm with the grain vertical.
export const PX = 5.0, ACROSS = 88.9;
const refl = (i, n) => { if (n === 1) return 0; while (i < 0 || i >= n) i = i < 0 ? -i : 2*n - 2 - i; return i; };   // OpenCV BORDER_REFLECT_101
function kernel(sigma) { const k = Math.max(1, Math.round(sigma*8 + 1)) | 1, r = (k - 1)/2, w = new Float64Array(k); let s = 0; for (let i = 0; i < k; i++) { w[i] = Math.exp(-((i - r)**2)/(2*sigma*sigma)); s += w[i]; } for (let i = 0; i < k; i++) w[i] /= s; return { w, r }; }
export function blur(src, W, H, sx, sy = sx) {
  const tmp = new Float32Array(W*H), out = new Float32Array(W*H), kx = kernel(sx), ky = kernel(sy);
  for (let y = 0; y < H; y++) { const o = y*W; for (let x = 0; x < W; x++) { let s = 0; for (let k = -kx.r; k <= kx.r; k++) s += kx.w[k + kx.r]*src[o + refl(x + k, W)]; tmp[o + x] = s; } }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) { let s = 0; for (let k = -ky.r; k <= ky.r; k++) s += ky.w[k + ky.r]*tmp[refl(y + k, H)*W + x]; out[y*W + x] = s; } }
  return out;
}
export function sobel(src, W, H) {
  const gx = new Float32Array(W*H), gy = new Float32Array(W*H), at = (x, y) => src[refl(y, H)*W + refl(x, W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    gx[y*W + x] = (at(x+1, y-1) + 2*at(x+1, y) + at(x+1, y+1)) - (at(x-1, y-1) + 2*at(x-1, y) + at(x-1, y+1));
    gy[y*W + x] = (at(x-1, y+1) + 2*at(x, y+1) + at(x+1, y+1)) - (at(x-1, y-1) + 2*at(x, y-1) + at(x+1, y-1)); }
  return [gx, gy];
}
const sub = (a, b) => a.map((v, i) => v - b[i]);
export function crop(src, W, H) {   // feat.load: keep 8..92 % of the height and 6..94 % of the width
  const y0 = Math.floor(0.08*H), y1 = Math.floor(0.92*H), x0 = Math.floor(0.06*W), x1 = Math.floor(0.94*W), w = x1 - x0, h = y1 - y0, out = new Float32Array(w*h);
  for (let y = 0; y < h; y++) out.set(src.subarray((y + y0)*W + x0, (y + y0)*W + x1), y*w); return { im: out, W: w, H: h };
}
function minima(p, thr, sep) {
  const idx = []; for (let i = 1; i < p.length - 1; i++) if (p[i] < p[i-1] && p[i] < p[i+1] && p[i] < thr) idx.push(i);
  idx.sort((a, b) => p[a] - p[b]); const keep = []; for (const i of idx) if (keep.every(k => Math.abs(i - k) >= sep)) keep.push(i); return keep.length;
}
function countPerCm(B, W, H, k, sep) {
  let m = 0; for (const v of B) m += v; m /= B.length; let sd = 0; for (const v of B) sd += (v - m)**2; sd = Math.sqrt(sd/B.length);
  const cm = W/PX/10; let s = 0, n = 0; for (let y = 0; y < H; y += 4) { s += minima(B.subarray(y*W, (y + 1)*W), -k*sd, sep); n++; } return s/n/cm;
}
const pmod = (a, m) => ((a % m) + m) % m;
export function features(src, W0, H0) {
  const { im, W, H } = crop(src, W0, H0);
  const b25 = blur(im, W, H, 25), x = sub(im, b25);
  const C = sub(blur(x, W, H, 2.5, 8), blur(x, W, H, 12, 8)), Fn = sub(blur(x, W, H, 0.7, 6), blur(x, W, H, 3, 6));
  const [gx, gy] = sobel(im, W, H), n = W*H, Jxx = new Float32Array(n), Jyy = new Float32Array(n), Jxy = new Float32Array(n);
  for (let i = 0; i < n; i++) { Jxx[i] = gx[i]*gx[i]; Jyy[i] = gy[i]*gy[i]; Jxy[i] = gx[i]*gy[i]; }
  const J0 = blur(Jxx, W, H, 8), J1 = blur(Jyy, W, H, 8), J2 = blur(Jxy, W, H, 8);
  let sc = 0, ss = 0, sw = 0, cohSum = 0;
  for (let i = 0; i < n; i++) { const th = 0.5*Math.atan2(2*J2[i], J0[i] - J1[i]), g = th + Math.PI/2, lam = Math.sqrt((J0[i] - J1[i])**2 + 4*J2[i]**2), coh = lam/(J0[i] + J1[i] + 1e-6);
    sc += Math.cos(2*g)*coh; ss += Math.sin(2*g)*coh; sw += coh; cohSum += coh; }
  const mc = sc/sw, ms = ss/sw, R = Math.hypot(mc, ms), meanDeg = 0.5*Math.atan2(ms, mc)*180/Math.PI, tilt = pmod(meanDeg, 180) - 90;
  const wav = 0.5*Math.sqrt(-2*Math.log(Math.max(R, 1e-6)))*180/Math.PI;
  let bm = 0; for (const v of b25) bm += v; bm /= n; let bs = 0; for (const v of b25) bs += (v - bm)**2; bs = Math.sqrt(bs/n);
  const band = bandDir(im, W, H);
  return { coarse_per_cm: countPerCm(C, W, H, 0.6, Math.floor(1.5*PX)), fine_per_cm: countPerCm(Fn, W, H, 0.5, 3), tilt_deg: tilt, waviness_deg: wav,
    coherence: cohSum/n, figure_contrast: bs/bm, band_tilt: band[0], band_spread: band[1] };
}
export function bandDir(im, W, H) {
  let g = blur(im, W, H, 6); g = sub(g, blur(g, W, H, 30));
  const [gx, gy] = sobel(g, W, H), n = W*H, a = new Float32Array(n), b = new Float32Array(n), c = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = gx[i]*gx[i]; b[i] = gy[i]*gy[i]; c[i] = gx[i]*gy[i]; }
  const J0 = blur(a, W, H, 15), J1 = blur(b, W, H, 15), J2 = blur(c, W, H, 15), ang = new Float64Array(n), coh = new Float64Array(n);
  let s2 = 0, c2 = 0, sw = 0;
  for (let i = 0; i < n; i++) { const th = 0.5*Math.atan2(2*J2[i], J0[i] - J1[i]) + Math.PI/2; coh[i] = Math.sqrt((J0[i] - J1[i])**2 + 4*J2[i]**2)/(J0[i] + J1[i] + 1e-6);
    ang[i] = (pmod(th, Math.PI) - Math.PI/2)*180/Math.PI; s2 += Math.sin(2*ang[i]*Math.PI/180)*coh[i]; c2 += Math.cos(2*ang[i]*Math.PI/180)*coh[i]; sw += coh[i]; }
  const m = 0.5*Math.atan2(s2, c2)*180/Math.PI; let v = 0; for (let i = 0; i < n; i++) v += (pmod((ang[i] - m) + 90, 180) - 90)**2*coh[i];
  return [Math.abs(m), Math.sqrt(v/sw)];
}
// ---- warp the before photo to the canonical texture (port of build_all.canon_before) ----
export function homography(src, dst) {   // 3x3 H with dst ~ H*src, from 4 point pairs
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u*x, -u*y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v*x, -v*y]); b.push(v); }
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 8; i++) { let m = i; for (let r = i + 1; r < 8; r++) if (Math.abs(M[r][i]) > Math.abs(M[m][i])) m = r; [M[i], M[m]] = [M[m], M[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = M[r][i]/M[i][i]; for (let c = i; c < 9; c++) M[r][c] -= f*M[i][c]; } }
  const h = M.map((r, i) => r[8]/r[i]); return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
}
function warpGray(gray, SW, SH, P, W, H) {   // sample the source at the inverse homography, bilinear
  const Hm = homography([[W, 0], [W, H], [0, H], [0, 0]], P), out = new Float32Array(W*H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Hm[2][0]*x + Hm[2][1]*y + Hm[2][2], u = (Hm[0][0]*x + Hm[0][1]*y + Hm[0][2])/d, v = (Hm[1][0]*x + Hm[1][1]*y + Hm[1][2])/d;
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, X0 = Math.min(Math.max(x0, 0), SW - 1), X1 = Math.min(Math.max(x0 + 1, 0), SW - 1), Y0 = Math.min(Math.max(y0, 0), SH - 1), Y1 = Math.min(Math.max(y0 + 1, 0), SH - 1);
    out[y*W + x] = (gray[Y0*SW + X0]*(1 - fx) + gray[Y0*SW + X1]*fx)*(1 - fy) + (gray[Y1*SW + X0]*(1 - fx) + gray[Y1*SW + X1]*fx)*fy; }
  return out;
}
function grainTilt(g, W, H) { const [gx, gy] = sobel(g, W, H); let a = 0, b = 0, c = 0; for (let i = 0; i < W*H; i++) { a += gx[i]*gx[i]; b += gy[i]*gy[i]; c += gx[i]*gy[i]; } return pmod(0.5*Math.atan2(2*c, a - b)*180/Math.PI + 90, 180) - 90; }
// gray: Float32Array of the whole photo (pixel coordinates as in the annotations); outline: 4 corners
export function canonBefore(gray, SW, SH, outline, along, shift = 0) {
  let P = outline.map(p => [...p]); const c = [P.reduce((s, p) => s + p[0], 0)/4, P.reduce((s, p) => s + p[1], 0)/4];
  P.sort((a, b) => Math.atan2(a[1]-c[1], a[0]-c[0]) - Math.atan2(b[1]-c[1], b[0]-c[0]));
  const e = [0, 1, 2, 3].map(i => Math.hypot(P[(i+1)%4][0]-P[i][0], P[(i+1)%4][1]-P[i][1])), r1 = (e[0] + e[2])/(e[1] + e[3]), want = along/ACROSS;
  const roll = (A, k) => A.map((_, i) => A[(i + k) % A.length]);
  if (Math.abs(Math.log(r1/want)) > Math.abs(Math.log((1/r1)/want))) P = roll(P, 1);
  P = roll(P, shift);
  const W = Math.floor(ACROSS*PX), H = Math.floor(along*PX), tex = warpGray(gray, SW, SH, P, W, H);
  if (shift === 0 && Math.abs(along - ACROSS) < 15 && Math.abs(grainTilt(tex, W, H)) > 45) return canonBefore(gray, SW, SH, outline, along, 1);
  return { tex, W, H };
}
// both faces -> block features (averages; |tilt| as build_all does)
export function blockFeatures(f) {
  const avg = k => (f[0][k] + f[1][k])/2;
  return { coarse_per_cm: avg('coarse_per_cm'), fine_per_cm: avg('fine_per_cm'), waviness_deg: avg('waviness_deg'), coherence: avg('coherence'), figure_contrast: avg('figure_contrast'),
    tilt_abs: (Math.abs(f[0].tilt_deg) + Math.abs(f[1].tilt_deg))/2, band_tilt: avg('band_tilt'), band_spread: avg('band_spread') };
}
