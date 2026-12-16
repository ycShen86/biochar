// Block table, grain-effect tests and the ridge models (ports of analysis/grain_rules.py and build_all.py).
const Z975 = 1.959964, Z80 = 0.841621;
export const ATTRS = [
  { key: 'dense', desc: ['density ≥ 2.35 /cm', '年轮密度 ≥ 2.35 /cm'], names: [['sparse', 'dense'], ['稀', '密']] },
  { key: 'fslant', desc: ['fibre slope ≥ 4°', '纤维斜度 ≥ 4°'], names: [['fibre straight', 'fibre slanted'], ['纤维直', '纤维斜']] },
  { key: 'curved', desc: ['ring bands curved (spread ≥ 15°)', '年轮带弯曲（离散 ≥ 15°）'], names: [['straight/slanted', 'curved'], ['直/斜', '弯曲']] },
  { key: 'bslant', desc: ['ring bands slanted (tilt ≥ 8°, not curved)', '年轮带倾斜（≥ 8°，非弯曲）'], names: [['straight', 'slanted'], ['直', '斜']] }];
export const OUTCOMES = [
  ['shrink_across', ['Across-grain shrinkage %', '横纹收缩 %']], ['shrink_along', ['Along-grain shrinkage %', '顺纹收缩 %']], ['shrink_area', ['Area shrinkage %', '面积收缩 %']],
  ['cracks', ['Cracks (merged count)', '裂纹条数（合并后）']], ['log_crack_mm', ['Crack length, log(1+mm)', '裂纹长度 log(1+mm)']], ['crack_density', ['Crack mm per cm²', '裂纹密度 mm/cm²']],
  ['share_across', ['Share of cracks across the grain', '横纹裂纹占比']], ['share_edge', ['Share of cracks from an edge', '从边缘开始的裂纹占比']], ['tortuosity', ['Mean crack tortuosity', '裂纹平均曲折度']]];

// small seeded RNG so numbers stay put between redraws
export function rng(seed = 1) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0)/4294967296; }; }
const mean = a => a.reduce((s, x) => s + x, 0)/a.length;
const varS = a => { const m = mean(a); return a.reduce((s, x) => s + (x - m)**2, 0)/(a.length - 1); };
export const finite = v => typeof v === 'number' && isFinite(v);

// blocks: [{label, section, size, features:{...}, faces:{F:row,B:row}, crackRows:[...], crackFaces:[...]}]
export function blockTable(blocks) {
  const d = blocks.map(b => {
    const m = [b.faces.F, b.faces.B], sa = mean(m.map(x => x.across_shrink))*100, sl = mean(m.map(x => x.along_shrink))*100;
    const n = b.crackFaces.reduce((t, f) => t + f.cracks_merged, 0), L = b.crackFaces.reduce((t, f) => t + f.crack_total_mm, 0), A = b.crackFaces.reduce((t, f) => t + f.after_area_cm2, 0), C = b.crackRows;
    const f = b.features || {};
    return { label: b.label, section: b.label[0], size: b.size, density: f.coarse_per_cm, fibre: f.tilt_abs, waviness: f.waviness_deg, band_tilt: f.band_tilt, band_spread: f.band_spread,
      coarse_per_cm: f.coarse_per_cm, fine_per_cm: f.fine_per_cm, waviness_deg: f.waviness_deg, tilt_abs: f.tilt_abs, figure_contrast: f.figure_contrast, coherence: f.coherence,
      shrink_across: sa, shrink_along: sl, shrink_area: 100*(1 - (1 - sa/100)*(1 - sl/100)), shear_deg: mean(m.map(x => x.shear_deg)), bow_mm: mean(m.map(x => x.bow_mm)),
      cracks: n, crack_mm: L, log_crack_mm: Math.log1p(L), crack_density: L/A,
      share_across: n ? C.filter(c => c.direction === 'across').length/n : NaN, share_edge: n ? C.filter(c => c.starts_at_edge).length/n : NaN,
      tortuosity: n ? mean(C.map(c => c.tortuosity)) : NaN,
      n_along: C.filter(c => c.direction === 'along').length, n_across: C.filter(c => c.direction === 'across').length, n_oblique: C.filter(c => c.direction === 'oblique').length };
  });
  for (const r of d) { const hasF = finite(r.density);
    r.dense = hasF ? +(r.density >= 2.35) : NaN; r.fslant = hasF ? +(r.fibre >= 4) : NaN;
    r.form = !hasF ? '' : r.band_spread >= 15 ? 'curved' : r.band_tilt >= 8 ? 'slanted' : 'straight';
    r.curved = hasF ? +(r.form === 'curved') : NaN; r.bslant = !hasF || r.form === 'curved' ? NaN : +(r.form === 'slanted'); }
  for (const [y] of OUTCOMES) { const g = {}; for (const r of d) if (finite(r[y])) (g[r.size] = g[r.size] || []).push(r[y]);
    for (const r of d) r[y + '_adj'] = finite(r[y]) ? r[y] - mean(g[r.size]) : NaN; }
  return d;
}
export function hedgesG(x1, x0) {
  const n1 = x1.length, n0 = x0.length; if (n1 < 2 || n0 < 2) return NaN;
  const sp = Math.sqrt(((n1 - 1)*varS(x1) + (n0 - 1)*varS(x0))/(n1 + n0 - 2)); if (!(sp > 0)) return NaN;
  return (mean(x1) - mean(x0))/sp*(1 - 3/(4*(n1 + n0) - 9));
}
export function cliffs(x1, x0) { if (!x1.length || !x0.length) return NaN; let s = 0; for (const a of x1) for (const b of x0) s += Math.sign(a - b); return s/(x1.length*x0.length); }
export const n80 = g => !finite(g) || g === 0 ? NaN : Math.ceil(2*((Z975 + Z80)/Math.abs(g))**2 + 1);
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1)*q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo])*(i - lo); };
export function effect(d, attr, y, R, B = 2000, P = 5000) {
  const s = d.filter(r => finite(r[attr]) && finite(r[y]));
  const g1 = s.filter(r => r[attr] === 1), g0 = s.filter(r => r[attr] === 0), x1 = g1.map(r => r[y]), x0 = g0.map(r => r[y]);
  const out = { attribute: attr, outcome: y.replace('_adj', ''), n1: x1.length, n0: x0.length, sections_in_group1: [...new Set(g1.map(r => r.section))].sort().join('') };
  const g = hedgesG(x1, x0); out.g = g; out.delta = cliffs(x1, x0);
  if (finite(g)) {
    const pick = x => x.map(() => x[Math.floor(R()*x.length)]), bs = [];
    for (let i = 0; i < B; i++) { const v = hedgesG(pick(x1), pick(x0)); if (finite(v)) bs.push(v); }
    [out.g_lo, out.g_hi] = bs.length > 50 ? [pct(bs, 0.025), pct(bs, 0.975)] : [NaN, NaN];
    const lab = s.map(r => r[attr]), v = s.map(r => r[y]), sizes = s.map(r => r.size), uniq = [...new Set(sizes)];
    const stat = L => { let a = 0, na = 0, b = 0, nb = 0; for (let i = 0; i < L.length; i++) if (L[i] === 1) { a += v[i]; na++; } else { b += v[i]; nb++; } return na && nb ? Math.abs(a/na - b/nb) : NaN; };
    const s0 = stat(lab); let hits = 0; const idx = uniq.map(z => sizes.map((x, i) => x === z ? i : -1).filter(i => i >= 0));
    for (let p = 0; p < P; p++) { const L = lab.slice();
      for (const I of idx) { const vals = I.map(i => L[i]); for (let k = vals.length - 1; k > 0; k--) { const j = Math.floor(R()*(k + 1)); [vals[k], vals[j]] = [vals[j], vals[k]]; } I.forEach((i, k) => L[i] = vals[k]); }
      const st = stat(L); if (finite(st) && st >= s0 - 1e-12) hits++; }
    out.p = (hits + 1)/(P + 1);
    const secs = [...new Set(s.map(r => r.section))].sort(), lo = secs.map(q => hedgesG(s.filter(r => r[attr] === 1 && r.section !== q).map(r => r[y]), s.filter(r => r[attr] === 0 && r.section !== q).map(r => r[y])));
    const empties = lo.filter(x => !finite(x)).length, lf = lo.filter(finite);
    [out.loso_min, out.loso_max] = lf.length ? [Math.min(...lf), Math.max(...lf)] : [NaN, NaN];
    out.sign_stable = !!(lf.length && !empties && (Math.min(...lf) > 0 || Math.max(...lf) < 0));
    out.loso_note = empties ? 'section' : out.sign_stable ? 'holds' : 'flips';
  }
  out.n80 = n80(g); out.n80_half = finite(g) ? n80(g/2) : NaN;
  return out;
}
export function allEffects(d, seed = 7, B = 2000, P = 5000) { const R = rng(seed); const E = []; for (const a of ATTRS) for (const [y] of OUTCOMES) E.push(effect(d, a.key, y + '_adj', R, B, P)); return E; }

// ---- ridge models, picked by leave-one-section-out error ----
export const FEATS = ['size', 'coarse_per_cm', 'waviness_deg', 'tilt_abs', 'figure_contrast', 'coherence'];
export const CANDS = [['size'], ...FEATS.slice(1).map(f => ['size', f]), ['size', 'coarse_per_cm', 'waviness_deg']];
export const TARGETS = [['shrink_across', ['Across-grain shrinkage', '横纹收缩'], '%', false], ['shrink_along', ['Along-grain shrinkage', '顺纹收缩'], '%', false],
  ['shear_deg', ['Shear angle', '剪切角'], '°', false], ['bow_mm', ['Bow', '侧弯'], 'mm', false], ['crack_mm', ['Total crack length', '裂纹总长'], 'mm', true]];
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[m][i])) m = r; [M[i], M[m]] = [M[m], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]/M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f*M[i][c]; } }
  return M.map((r, i) => r[n]/r[i]); }
export function fit(rows, feats, y, lam = 1) {
  const X = rows.map(r => feats.map(f => r[f])), k = feats.length, n = X.length;
  const mu = feats.map((_, j) => mean(X.map(x => x[j]))), sd = feats.map((_, j) => Math.sqrt(mean(X.map(x => (x[j] - mu[j])**2))) + 1e-9);
  const A = X.map(x => [1, ...x.map((v, j) => (v - mu[j])/sd[j])]), Y = rows.map(r => r[y]);
  const AtA = [...Array(k + 1)].map((_, i) => [...Array(k + 1)].map((_, j) => A.reduce((s, a) => s + a[i]*a[j], 0) + (i === j && i > 0 ? lam : 0)));
  const AtY = [...Array(k + 1)].map((_, i) => A.reduce((s, a, t) => s + a[i]*Y[t], 0));
  return { feats, mu, sd, w: solve(AtA, AtY), lo: feats.map((_, j) => Math.min(...X.map(x => x[j]))), hi: feats.map((_, j) => Math.max(...X.map(x => x[j]))) };
}
export function predict(m, x) { let v = m.w[0]; m.feats.forEach((f, j) => { v += m.w[j + 1]*(Math.min(Math.max(x[f], m.lo[j]), m.hi[j]) - m.mu[j])/m.sd[j]; }); return v; }
export function models(d) {
  const rows = d.filter(r => FEATS.every(f => finite(r[f])));
  const out = {};
  for (const [name, label, unit, log] of TARGETS) {
    const Y = rows.map(r => log ? Math.log1p(r[name]) : r[name]), R = rows.map((r, i) => ({ ...r, _y: Y[i] })), secs = [...new Set(R.map(r => r.section))];
    const back = v => log ? Math.max(0, Math.expm1(v)) : v, truth = rows.map(r => r[name]);
    let best = null; const all = [];
    for (const feats of CANDS) {
      const p = new Array(R.length);
      for (const s of secs) { const tr = R.filter(r => r.section !== s), m = fit(tr, feats, '_y'); R.forEach((r, i) => { if (r.section === s) p[i] = predict(m, r); }); }
      const pred = p.map(back), err = mean(pred.map((v, i) => Math.abs(v - truth[i]))); all.push({ feats, err });
      if (!best || Math.round(err*100) < Math.round(best.err*100) || (Math.round(err*100) === Math.round(best.err*100) && feats.length < best.feats.length)) best = { feats, err, pred };
    }
    const mt = mean(truth), base = mean(truth.map(v => Math.abs(v - mt)));
    out[name] = { label, unit, log, feats: best.feats, logo_mae: best.err, baseline_mae: base, cands: all, model: fit(R, best.feats, '_y'),
      points: rows.map((r, i) => ({ label: r.label, size: r.size, actual: truth[i], pred: best.pred[i] })) };
  }
  return out;
}
// least-squares line with a 95% confidence band (for the size charts)
export function linreg(x, y) {
  const n = x.length; if (n < 3) return null; const mx = mean(x), my = mean(y); let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (x[i]-mx)**2; sxy += (x[i]-mx)*(y[i]-my); }
  const b = sxy/sxx, a = my - b*mx, res = y.map((v, i) => v - a - b*x[i]), s = Math.sqrt(res.reduce((t, r) => t + r*r, 0)/(n - 2));
  const t = tQ(n - 2), se_b = s/Math.sqrt(sxx), ssy = y.reduce((t, v) => t + (v - my)**2, 0), r2 = 1 - res.reduce((t, r) => t + r*r, 0)/ssy;
  return { a, b, r2, n, b_lo: b - t*se_b, b_hi: b + t*se_b, p: 2*(1 - tCdf(Math.abs(b/se_b), n - 2)), band: xx => { const h = t*s*Math.sqrt(1/n + (xx - mx)**2/sxx); return [a + b*xx - h, a + b*xx + h]; } };
}
// Student t helpers
function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5)*Math.log(t); let s = 1.000000000190015; for (const v of c) s += v/++y; return -t + Math.log(2.5066282746310005*s/x); }
function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab*x/qap; d = 1/(Math.abs(d) < 1e-30 ? 1e-30 : d); let h = d;
  for (let m = 1; m <= 200; m++) { const m2 = 2*m; let aa = m*(b - m)*x/((qam + m2)*(a + m2)); d = 1 + aa*d; d = 1/(Math.abs(d) < 1e-30 ? 1e-30 : d); c = 1 + aa/c; if (Math.abs(c) < 1e-30) c = 1e-30; h *= d*c;
    aa = -(a + m)*(qab + m)*x/((a + m2)*(qap + m2)); d = 1 + aa*d; d = 1/(Math.abs(d) < 1e-30 ? 1e-30 : d); c = 1 + aa/c; if (Math.abs(c) < 1e-30) c = 1e-30; const del = d*c; h *= del; if (Math.abs(del - 1) < 3e-12) break; } return h; }
function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a*Math.log(x) + b*Math.log(1 - x)); return x < (a + 1)/(a + b + 2) ? bt*betacf(a, b, x)/a : 1 - bt*betacf(b, a, 1 - x)/b; }
export function tCdf(t, df) { const x = df/(df + t*t), p = 0.5*ibeta(x, df/2, 0.5); return t > 0 ? 1 - p : p; }
function tQ(df) { let lo = 0, hi = 50; for (let i = 0; i < 80; i++) { const m = (lo + hi)/2; if (tCdf(m, df) < 0.975) lo = m; else hi = m; } return (lo + hi)/2; }

// ---- grain types (port of analysis/grain_types.py classes) and a k-group permutation test within size ----
export const GTYPES = [['sparse', ['sparse straight', '稀·直纹']], ['dense', ['dense straight', '密·直纹']], ['slanted', ['slanted', '斜纹']], ['wavy', ['wavy', '波纹']]];
export const gtype = r => !finite(r.fibre) ? '' : r.fibre >= 4 ? 'slanted' : r.waviness >= 3.5 ? 'wavy' : r.density >= 2.35 ? 'dense' : 'sparse';
// statistic: between-group sum of squares of the (already size-adjusted) values; labels shuffled within each size
export function groupTest(rows, y, P = 5000, seed = 11) {
  const s = rows.filter(r => r.gtype && finite(r[y])), R = rng(seed); if (s.length < 6) return { p: NaN, n: s.length };
  const v = s.map(r => r[y]), lab = s.map(r => r.gtype), sizes = s.map(r => r.size), uniq = [...new Set(sizes)], m = mean(v);
  const stat = L => { const g = {}; L.forEach((l, i) => { (g[l] = g[l] || []).push(v[i]); }); return Object.values(g).reduce((t, a) => t + a.length*(mean(a) - m)**2, 0); };
  const s0 = stat(lab), idx = uniq.map(z => sizes.map((x, i) => x === z ? i : -1).filter(i => i >= 0)); let hits = 0;
  for (let p = 0; p < P; p++) { const L = lab.slice();
    for (const I of idx) { const vals = I.map(i => L[i]); for (let k = vals.length - 1; k > 0; k--) { const j = Math.floor(R()*(k + 1)); [vals[k], vals[j]] = [vals[j], vals[k]]; } I.forEach((i, k) => L[i] = vals[k]); }
    if (stat(L) >= s0 - 1e-12) hits++; }
  const groups = {}; s.forEach(r => (groups[r.gtype] = groups[r.gtype] || []).push(r));
  return { p: (hits + 1)/(P + 1), n: s.length, groups };
}
