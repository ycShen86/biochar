// Per-crack features (port of analysis/crack_features.py): drawn pieces are merged back into cracks,
// then each crack gets length, angle to the grain, tortuosity and whether it starts at the block edge.
export const CRACK_DEFAULTS = { gap: 2.0, angle: 30.0, touch: 1.0 };
const len = p => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0]-p[i-1][0], p[i][1]-p[i-1][1]); return s; };
function endDir(p, atStart, reach) {
  const q = atStart ? [...p].reverse() : p, end = q.at(-1); let acc = 0, k = q.length - 1;
  while (k > 0 && acc < reach) { acc += Math.hypot(q[k][0]-q[k-1][0], q[k][1]-q[k-1][1]); k--; }
  const v = [end[0]-q[k][0], end[1]-q[k][1]], n = Math.hypot(...v); return n > 0 ? [v[0]/n, v[1]/n] : [0, 0];
}
function ptPolyDist(pt, p) {
  let best = 1e18, bestS = 0, acc = 0; const L = Math.max(len(p), 1e-9);
  for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i+1], ab = [b[0]-a[0], b[1]-a[1]], l2 = ab[0]*ab[0] + ab[1]*ab[1];
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt[0]-a[0])*ab[0] + (pt[1]-a[1])*ab[1])/l2));
    const d = Math.hypot(pt[0] - (a[0] + t*ab[0]), pt[1] - (a[1] + t*ab[1]));
    if (d < best) { best = d; bestS = (acc + t*Math.sqrt(l2))/L; } acc += Math.sqrt(l2); }
  return [best, bestS];
}
export function groupPieces(polys, mmpx, { gap, angle, touch }) {
  const n = polys.length, par = [...Array(n).keys()], f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, u = (a, b) => { par[f(a)] = f(b); };
  const branch = new Set(), G = gap/mmpx, T = touch/mmpx, reach = 3.0/mmpx;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const A = polys[i], B = polys[j];
    for (const ea of [true, false]) for (const eb of [true, false]) {
      const pa = ea ? A[0] : A.at(-1), pb = eb ? B[0] : B.at(-1), d = Math.hypot(pa[0]-pb[0], pa[1]-pb[1]); if (d > G) continue;
      const da = endDir(A, ea, reach), db = endDir(B, eb, reach), c = Math.max(-1, Math.min(1, -(da[0]*db[0] + da[1]*db[1])));
      if (Math.acos(c)*180/Math.PI <= angle) u(i, j);
      else if (d <= T) { u(i, j); branch.add(len(A) < len(B) ? i : j); } } }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (i === j || f(i) === f(j)) continue;
    for (const e of [polys[i][0], polys[i].at(-1)]) { const [d, s] = ptPolyDist(e, polys[j]); if (d <= T && s > 0.02 && s < 0.98) { u(i, j); branch.add(i); break; } } }
  const roots = new Map(); return { gid: polys.map((_, i) => { const r = f(i); if (!roots.has(r)) roots.set(r, roots.size); return roots.get(r); }), branch };
}
function resample(p, step) { const out = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i+1], L = Math.hypot(b[0]-a[0], b[1]-a[1]), k = Math.max(1, Math.floor(L/step)); for (let t = 1; t <= k; t++) out.push([a[0] + (b[0]-a[0])*t/k, a[1] + (b[1]-a[1])*t/k]); } return out; }
function blockFrame(O, grainDeg) {
  let c = [0, 0]; for (const p of O) { c[0] += p[0]/O.length; c[1] += p[1]/O.length; } const g = grainDeg*Math.PI/180, u = [Math.cos(g), Math.sin(g)], v = [-u[1], u[0]];
  const pu = O.map(p => (p[0]-c[0])*u[0] + (p[1]-c[1])*u[1]), pv = O.map(p => (p[0]-c[0])*v[0] + (p[1]-c[1])*v[1]);
  const mu = (Math.max(...pu) + Math.min(...pu))/2, mv = (Math.max(...pv) + Math.min(...pv))/2; c = [c[0] + u[0]*mu + v[0]*mv, c[1] + u[1]*mu + v[1]*mv];
  return { c, u, v, hu: (Math.max(...pu) - Math.min(...pu))/2, hv: (Math.max(...pv) - Math.min(...pv))/2 };
}
const edgeDist = (pt, O) => ptPolyDist(pt, [...O, O[0]])[0];
// one face -> { cracks: [...], face: {...}, gid }
export function faceCracks(s, mmpx, opt = CRACK_DEFAULTS) {
  const a = s.after || {}, grain = +(a.grain_deg ?? 0), polys = (a.cracks || []).filter(p => p.length >= 2);
  const { gid, branch } = polys.length ? groupPieces(polys, mmpx, opt) : { gid: [], branch: new Set() };
  const O = a.outline; const fr = blockFrame(O, grain);
  let A2 = 0; for (let i = 0; i < O.length; i++) { const p = O[i], q = O[(i+1) % O.length]; A2 += p[0]*q[1] - q[0]*p[1]; } const areaCm2 = Math.abs(A2)/2*mmpx*mmpx/100;
  const rows = [];
  for (const g of [...new Set(gid)].sort((x, y) => x - y)) {
    const idx = gid.map((x, i) => x === g ? i : -1).filter(i => i >= 0), main0 = idx.filter(i => !branch.has(i)), main = main0.length ? main0 : idx;
    const pts = idx.flatMap(i => resample(polys[i], 0.5/mmpx));
    const L = idx.reduce((t, i) => t + len(polys[i]), 0)*mmpx, Lmain = main.reduce((t, i) => t + len(polys[i]), 0)*mmpx;
    const mp = main.flatMap(i => polys[i]); let ch = 0; for (let i = 0; i < mp.length; i++) for (let j = i + 1; j < mp.length; j++) ch = Math.max(ch, Math.hypot(mp[i][0]-mp[j][0], mp[i][1]-mp[j][1]));
    const chord = ch*mmpx; let mx = 0, my = 0; for (const p of pts) { mx += p[0]/pts.length; my += p[1]/pts.length; }
    let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { const x = p[0]-mx, y = p[1]-my; sxx += x*x; syy += y*y; sxy += x*y; }
    const angImg = 0.5*Math.atan2(2*sxy, sxx - syy)*180/Math.PI;   // principal axis
    const toGrain = Math.abs(((((angImg - grain) + 90) % 180) + 180) % 180 - 90);
    const un = ((mx - fr.c[0])*fr.u[0] + (my - fr.c[1])*fr.u[1])/fr.hu, vn = ((mx - fr.c[0])*fr.v[0] + (my - fr.c[1])*fr.v[1])/fr.hv;
    const eD = Math.min(...main.flatMap(i => [polys[i][0], polys[i].at(-1)]).map(e => edgeDist(e, O)))*mmpx;
    rows.push({ sample: s.label + '_' + s.face, label: s.label, face: s.face, crack: g + 1, pieces: idx.length, branches: idx.length - main.length, length_mm: L, main_length_mm: Lmain, chord_mm: chord,
      tortuosity: chord > 0 ? Lmain/chord : NaN, angle_to_grain_deg: toGrain, direction: toGrain < 30 ? 'along' : toGrain > 60 ? 'across' : 'oblique',
      pos_along: un, pos_across: vn, centre_to_edge_mm: edgeDist([mx, my], O)*mmpx, starts_at_edge: eD <= 2.0, end_to_edge_mm: eD });
  }
  const tot = rows.reduce((t, r) => t + r.length_mm, 0);
  return { cracks: rows, gid, face: { sample: s.label + '_' + s.face, label: s.label, face: s.face, pieces_drawn: polys.length, cracks_merged: rows.length, crack_total_mm: tot,
    crack_longest_mm: rows.length ? Math.max(...rows.map(r => r.length_mm)) : 0, after_area_cm2: areaCm2, crack_density_mm_per_cm2: tot/areaCm2,
    n_along: rows.filter(r => r.direction === 'along').length, n_across: rows.filter(r => r.direction === 'across').length, n_oblique: rows.filter(r => r.direction === 'oblique').length,
    n_from_edge: rows.filter(r => r.starts_at_edge).length, mean_tortuosity: rows.length ? rows.reduce((t, r) => t + r.tortuosity, 0)/rows.length : NaN } };
}
