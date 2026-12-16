// Geometry and per-face metrics (same formulas as the earlier review tool and analysis/*.py).
export const TAPE_MM = 15/16*25.4, ACROSS_MM = 3.5*25.4, MMPX_FIXED = 23.8125/438, THICK_MM = 12.7;

export function centroid(P) { if (!P?.length) return [0, 0]; let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return [x/P.length, y/P.length]; }
export function segDist(p, a, b) { const dx = b[0]-a[0], dy = b[1]-a[1], l = dx*dx + dy*dy; let u = l ? ((p[0]-a[0])*dx + (p[1]-a[1])*dy)/l : 0; u = Math.max(0, Math.min(1, u)); return Math.hypot(p[0]-a[0]-u*dx, p[1]-a[1]-u*dy); }
export const plen = (P, closed) => { let s = 0; for (let i = 0; i + 1 < P.length + (closed ? 1 : 0); i++) { const a = P[i], b = P[(i+1) % P.length]; s += Math.hypot(b[0]-a[0], b[1]-a[1]); } return s; };
export const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i+1) % P.length]; s += a[0]*b[1] - b[0]*a[1]; } return Math.abs(s)/2; };
export const tapeWidth = T => { if (!T || T.length < 4) return null; const e = [0, 1, 2, 3].map(i => Math.hypot(T[(i+1)%4][0]-T[i][0], T[(i+1)%4][1]-T[i][1])); return Math.min((e[0]+e[2])/2, (e[1]+e[3])/2); };
export function grainArrow(a) {
  if (!a?.outline?.length) return null; const c = centroid(a.outline), xs = a.outline.map(p => p[0]), ys = a.outline.map(p => p[1]);
  const L = 0.3*Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), r = (a.grain_deg ?? 90)*Math.PI/180;
  return [[c[0] - L*Math.cos(r), c[1] - L*Math.sin(r)], [c[0] + L*Math.cos(r), c[1] + L*Math.sin(r)]];
}
export function nearestCrack(C, p, tol) { let best = -1, bd = tol; C.forEach((cr, i) => { for (let j = 0; j + 1 < cr.length; j++) { const d = segDist(p, cr[j], cr[j+1]); if (d < bd) { bd = d; best = i; } } }); return best; }

function polyfit2(x, y) {
  const S = [0,0,0,0,0], T = [0,0,0]; for (let i = 0; i < x.length; i++) { let p = 1; for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) T[k] += p*y[i]; p *= x[i]; } }
  const M = [[S[4],S[3],S[2],T[2]],[S[3],S[2],S[1],T[1]],[S[2],S[1],S[0],T[0]]];
  for (let i = 0; i < 3; i++) { let m = i; for (let r = i+1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[m][i])) m = r; [M[i], M[m]] = [M[m], M[i]];
    for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i]/M[i][i]; for (let c = i; c < 4; c++) M[r][c] -= f*M[i][c]; } }
  return [M[0][3]/M[0][0], M[1][3]/M[1][1], M[2][3]/M[2][2]];
}
function linfit(x, y) { const n = x.length, mx = x.reduce((a,b)=>a+b,0)/n, my = y.reduce((a,b)=>a+b,0)/n; let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i]-mx)*(y[i]-my); sxx += (x[i]-mx)**2; } const m = sxx ? sxy/sxx : 0; return [m, my - m*mx]; }
const rot = (P, th) => P.map(p => [p[0]*Math.cos(th) - p[1]*Math.sin(th), p[0]*Math.sin(th) + p[1]*Math.cos(th)]);
function densify(P, step) { const out = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i+1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1])/step)); for (let k = 0; k < n; k++) out.push([a[0] + (b[0]-a[0])*k/n, a[1] + (b[1]-a[1])*k/n]); } return out; }
function profile(Q) {
  let x0 = Infinity, x1 = -Infinity; for (const p of Q) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; }
  const r = x1 - x0, xs = [], top = [], bot = [], tol = Math.max(1.5, r/300);
  for (let k = 0; k <= 60; k++) { const x = x0 + 0.12*r + 0.76*r*k/60; let t = -Infinity, b = Infinity;
    for (const p of Q) if (Math.abs(p[0] - x) < tol) { if (p[1] > t) t = p[1]; if (p[1] < b) b = p[1]; }
    if (isFinite(t) && isFinite(b)) { xs.push(x); top.push(t); bot.push(b); } }
  if (xs.length < 8) return null;
  return { xs, top, bot, mid: xs.map((_, i) => (top[i] + bot[i])/2), wid: xs.map((_, i) => top[i] - bot[i]), half: r/2 };
}
function frameOutline(a) {
  const c = centroid(a.outline); let Q = densify(a.outline.map(p => [p[0]-c[0], p[1]-c[1]]), 2);
  Q = rot(Q, (90 - (a.grain_deg ?? 90))*Math.PI/180); let prof;
  for (let it = 0; it < 4; it++) { prof = profile(Q); if (!prof) return null; const q = polyfit2(prof.xs, prof.mid); Q = rot(Q, -Math.atan(q[1])); }
  prof = profile(Q); return prof ? { Q, ...prof } : null;
}
// after-photo shape metrics; mmpx = after mm per px; along_mm = nominal length along the grain
export function afterMetrics(a, mmpx, along_mm) {
  if (!a?.outline || a.outline.length < 3) return null; const F = frameOutline(a); if (!F) return null;
  const { Q, xs, mid, wid, half } = F; const q = polyfit2(xs, mid); const bow = -q[0]*half*half;
  const ix = xs.reduce((b, x, i) => Math.abs(x) < Math.abs(xs[b]) ? i : b, 0); const width = wid[ix];
  const n = Q.length, T = Q.map((p, i) => [Q[(i+1)%n][0] - Q[(i-1+n)%n][0], Q[(i+1)%n][1] - Q[(i-1+n)%n][1]]);
  const fits = {};
  for (const sg of [-1, 1]) { let E = Q.filter((p, i) => Math.abs(T[i][1]) > 2*Math.abs(T[i][0]) && p[0]*sg > 0);
    if (E.length < 4) return null; const ys = E.map(p => p[1]).sort((a, b) => a - b), lo = ys[Math.floor(ys.length*0.2)], hi = ys[Math.floor(ys.length*0.8)];
    E = E.filter(p => p[1] > lo && p[1] < hi); if (E.length < 3) return null; fits[sg] = linfit(E.map(p => p[1]), E.map(p => p[0])); }
  const yl = q[0]*xs[0]**2 + q[1]*xs[0] + q[2], yr = q[0]*xs.at(-1)**2 + q[1]*xs.at(-1) + q[2];
  const length = (fits[1][0]*yr + fits[1][1]) - (fits[-1][0]*yl + fits[-1][1]);
  const shear = (Math.atan(fits[-1][0]) + Math.atan(fits[1][0]))/2*180/Math.PI;
  const k8 = Math.max(1, Math.floor(wid.length/8)), wl = wid.slice(0, k8).reduce((a,b)=>a+b,0)/k8, wr = wid.slice(-k8).reduce((a,b)=>a+b,0)/k8, wm = wid.reduce((a,b)=>a+b,0)/wid.length;
  const A = area(a.outline);
  const out = { aspect: length/width, shear_deg: shear, taper: (wr - wl)/wm, length_px: length, width_px: width, area_px: A, bow_px: bow };
  if (mmpx) Object.assign(out, { across_shrink: 1 - length*mmpx/ACROSS_MM, along_shrink: 1 - width*mmpx/along_mm, area_shrink: 1 - A*mmpx*mmpx/(ACROSS_MM*along_mm), bow_mm: bow*mmpx });
  return out;
}
export function beforeScale(a, along_mm) {
  if (!a?.outline || a.outline.length !== 4) return null; const g = (a.grain_deg ?? 90)*Math.PI/180, gv = [Math.cos(g), Math.sin(g)];
  const E = [0,1,2,3].map(i => { const p = a.outline[i], q = a.outline[(i+1)%4], v = [q[0]-p[0], q[1]-p[1]], L = Math.hypot(...v); return { L, along: Math.abs((v[0]*gv[0] + v[1]*gv[1])/L) }; });
  const al = E.filter((_, i) => E[i].along >= E[(i+1)%4].along), ac = E.filter((_, i) => E[i].along < E[(i+1)%4].along);
  const alongPx = (al[0]?.L + (al[1]?.L ?? al[0]?.L))/2, acrossPx = (ac[0]?.L + (ac[1]?.L ?? ac[0]?.L))/2;
  return { acrossPx, alongPx, mmpx: (ACROSS_MM/acrossPx + along_mm/alongPx)/2, aspect: acrossPx/alongPx };
}
export function crackStats(a, mmpx) {
  const C = a?.cracks || [], g = (a?.grain_deg ?? 90)*Math.PI/180; let tot = 0, longest = 0, along = 0, across = 0, obl = 0;
  for (const cr of C) { const L = plen(cr, false); tot += L; longest = Math.max(longest, L);
    const v = [cr.at(-1)[0] - cr[0][0], cr.at(-1)[1] - cr[0][1]], ang = Math.acos(Math.min(1, Math.abs(v[0]*Math.cos(g) + v[1]*Math.sin(g))/(Math.hypot(...v) || 1)))*180/Math.PI;
    if (ang < 30) along++; else if (ang > 60) across++; else obl++; }
  const A = a?.outline ? area(a.outline) : 0;
  return { count: C.length, total_mm: mmpx ? tot*mmpx : null, longest_mm: mmpx ? longest*mmpx : null, density: mmpx && A ? (tot*mmpx)/(A*mmpx*mmpx/100) : null, along, across, oblique: obl };
}
// caliper readings: the tool's caliper box or the top-level fields written by the analysis scripts
export const calOf = a => ({ across: a?.caliper?.across_mm ?? a?.caliper_across_mm ?? null, along: a?.caliper?.along_mm ?? a?.caliper_along_mm ?? null });
// caliper factor = median(caliper / photo at the fixed scale) over every face with a reading; 1 if none
export function caliperFactor(samples) {
  const r = [];
  for (const a of Object.values(samples)) { const c = calOf(a); if (!c.across && !c.along) continue; const am = afterMetrics(a.after, null, a.along_mm); if (!am) continue;
    if (c.across) r.push(c.across/(am.length_px*MMPX_FIXED)); if (c.along) r.push(c.along/(am.width_px*MMPX_FIXED)); }
  r.sort((x, y) => x - y); const n = r.length;
  return { f: n ? (n % 2 ? r[(n-1)/2] : (r[n/2-1] + r[n/2])/2) : 1, n };
}
// join crack pieces whose ends are close and whose directions agree (the review tool's merge button)
export function mergeCracks(C, tolPx, maxDeg) {
  const dirAt = (P, atEnd) => { const Q = atEnd ? P : [...P].reverse(), e = Q.at(-1); let k = Q.length - 2;
    while (k > 0 && Math.hypot(e[0]-Q[k][0], e[1]-Q[k][1]) < tolPx) k--;
    const b = Q[Math.max(0, k)], v = [e[0]-b[0], e[1]-b[1]], n = Math.hypot(...v) || 1; return [v[0]/n, v[1]/n]; };
  const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u[0]*v[0] + u[1]*v[1])))*180/Math.PI;
  const C2 = C.map(c => c.slice()); let n = 0, found = true;
  while (found) { found = false;
    outer: for (let i = 0; i < C2.length; i++) for (let j = 0; j < C2.length; j++) { if (i === j) continue;
      for (const ri of [false, true]) for (const rj of [false, true]) {
        const a = ri ? [...C2[i]].reverse() : C2[i], b = rj ? [...C2[j]].reverse() : C2[j];
        const pa = a.at(-1), pb = b[0], gap = Math.hypot(pb[0]-pa[0], pb[1]-pa[1]); if (gap > tolPx) continue;
        const da = dirAt(a, true), db = dirAt(b, false);
        if (ang(da, [-db[0], -db[1]]) > maxDeg) continue;
        if (gap > tolPx*0.25 && ang(da, [(pb[0]-pa[0])/gap, (pb[1]-pa[1])/gap]) > maxDeg*1.5) continue;
        C2[i] = [...a, ...b.slice(gap < 1 ? 1 : 0)]; C2.splice(j, 1); n++; found = true; break outer; } } }
  return { cracks: C2, n };
}
// all per-face numbers for one sample (what review_metrics.csv holds)
export function faceMetrics(a, cf) {
  const bs = beforeScale(a.before, a.along_mm), mmA = MMPX_FIXED*cf.f, am = afterMetrics(a.after, mmA, a.along_mm), cs = crackStats(a.after, mmA), c = calOf(a);
  return { bs, mmA, am, cs, row: { sample: a.label + '_' + a.face, label: a.label, face: a.face, status: a.status, flags: Object.keys(a.flags || {}).filter(x => a.flags[x]).join('|'),
    across_shrink: am?.across_shrink, along_shrink: am?.along_shrink, area_shrink: am?.area_shrink, shear_deg: am?.shear_deg, bow_mm: am?.bow_mm, taper: am?.taper,
    aspect_before: bs?.aspect, aspect_after: am?.aspect, crack_count: cs.count, crack_total_mm: cs.total_mm, crack_longest_mm: cs.longest_mm, crack_density_mm_per_cm2: cs.density,
    cracks_along: cs.along, cracks_across: cs.across, cracks_oblique: cs.oblique, caliper_across_mm: c.across, caliper_along_mm: c.along,
    photo_across_mm: am ? am.length_px*mmA : null, photo_along_mm: am ? am.width_px*mmA : null, caliper_factor: cf.f, before_mm_per_px: bs?.mmpx, after_mm_per_px: mmA, notes: a.notes || '' } };
}
export function toCSV(rows) {
  if (!rows.length) return ''; const cols = Object.keys(rows[0]);
  const esc = v => v == null || (typeof v === 'number' && !isFinite(v)) ? '' : typeof v === 'number' ? (+v.toFixed(5)).toString() : typeof v === 'boolean' ? (v ? 'True' : 'False') : `"${String(v).replace(/"/g, '""')}"`;
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
}
