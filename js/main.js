import { ZH, HELP } from './i18n.js';
import { TAPE_MM, ACROSS_MM, MMPX_FIXED, tapeWidth, calOf, caliperFactor, faceMetrics, mergeCracks, toCSV } from './geom.js';
import { CRACK_DEFAULTS, faceCracks } from './cracks.js';
import { blockTable, allEffects, models, ATTRS, OUTCOMES, TARGETS, finite, linreg } from './stats.js';
import { blockFeatures } from './grain.js';
import { View } from './review.js';
import { scatterFit, forest, stacked, predActual, hbars, legend, COL } from './charts.js';
import { FolderSource, FileListSource, UrlSource, canWriteFolders, rememberHandle, recallHandle, download } from './io.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const qLang = new URLSearchParams(location.search).get('lang'); if (qLang === 'en' || qLang === 'zh') localStorage.setItem('bw-lang', qLang);
let lang = localStorage.getItem('bw-lang') || 'zh';
const t = s => lang === 'zh' ? (ZH[s] ?? s) : (s === 'size_warn' ? '⚠ image is now {now}, annotations were made on {was}: the file may have been rotated or replaced' : s === 'read_only' ? 'Read-only: this browser cannot write to the folder, so saves are downloads. Use Chrome or Edge to save straight into the folder.' : s === 'start_text' ? 'Press “Open folder” and pick the Biochar_train folder (with BEFORE (x0_1), AFTER (x0_2) and annotations). Photos are read on your computer only; nothing is uploaded.' : s === 'waiting_grain' ? 'Grain features are still being computed; grain effects and models appear when they are done.' : s === 'no_blocks' ? 'No block has both faces reviewed yet.' : s);
const L = pair => pair[lang === 'zh' ? 1 : 0];
const S = { src: null, auto: null, ann: {}, keys: [], cur: null, undo: [], cf: { f: 1, n: 0 }, grain: {}, photos: new Map() };
const cur = () => S.cur ? S.ann[S.cur] : null;
const clone = o => JSON.parse(JSON.stringify(o));
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200); }

/* ---------------- opening a folder ---------------- */
async function openSource(src) {
  S.src = src; S.photos.clear();
  for (const [dirName, tag] of await photoDirs(src)) for (const f of await src.list(dirName)) if (!f.dir && /\.(jpe?g|png)$/i.test(f.name)) S.photos.set(tag + '/' + f.name, dirName + '/' + f.name);
  try { S.auto = JSON.parse(await src.text('auto_annotations.json') || 'null'); } catch (e) { S.auto = null; }
  let saved = {}; const txt = await src.text('annotations/review_annotations.json');
  if (txt) { try { saved = JSON.parse(txt).samples || {}; } catch (e) {} if (src.writable) { try { await src.write(`annotations/backups/review_annotations_${stamp()}.json`, txt); } catch (e) {} } }
  try { S.grain = JSON.parse(await src.text('annotations/grain_features.json') || '{}'); } catch (e) { S.grain = {}; }
  const keys = new Set([...Object.keys(S.auto?.samples || {}), ...Object.keys(saved)]);
  for (const k of S.photos.keys()) { const m = k.match(/^after\/([A-F]\d\.5_[FB])\.png$/i); if (m && S.photos.has(`before/${m[1]}.jpeg`)) keys.add(m[1]); }
  S.keys = [...keys].filter(k => /^[A-F]\d\.5_[FB]$/.test(k)).sort((a, b) => parseFloat(a.slice(1)) - parseFloat(b.slice(1)) || a.localeCompare(b));
  S.ann = {}; for (const k of S.keys) { const a = saved[k] ? { ...freshAnn(k), ...saved[k] } : freshAnn(k); delete a.metrics; S.ann[k] = a; }
  S.cf = caliperFactor(S.ann);
  $('#folderName').textContent = src.name || ''; $('#ro').hidden = src.writable; $('#start').hidden = true; $('#app').hidden = false;
  renderList(); if (S.keys.length) await select(S.keys[0]);
  toast(`${t('Loaded')}: ${S.keys.length} ${t('faces')}`); statsDirty = true; if (tab === 'stats') renderStats(); scheduleGrain();
}
async function photoDirs(src) { const top = await src.list(''), out = []; for (const e of top) if (e.dir && /BEFORE/i.test(e.name)) out.push([e.name, 'before']); else if (e.dir && /AFTER/i.test(e.name)) out.push([e.name, 'after']); return out; }
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
function freshAnn(k) {
  const a = S.auto?.samples?.[k];
  if (a) return { label: a.label, face: a.face, along_mm: a.along_mm, before: clone(a.before), after: clone(a.after), flags: {}, notes: '', status: 'auto', auto_confidence: a.auto_confidence };
  const [label, face] = k.split('_');
  return { label, face, along_mm: parseFloat(label.slice(1))*25.4, before: { outline: null, tape: null, grain_deg: 90, file: S.photos.get(`before/${k}.jpeg`) }, after: { outline: null, tape: null, grain_deg: 90, cracks: [], file: S.photos.get(`after/${k}.png`) }, flags: {}, notes: '', status: 'auto' };
}
const photoPath = (k, side) => S.ann[k]?.[side]?.file || S.photos.get(side === 'before' ? `before/${k}.jpeg` : `after/${k}.png`);

$('#bOpen').onclick = async () => {
  if (canWriteFolders()) { try { const h = await showDirectoryPicker({ id: 'biochar', mode: 'readwrite' }); await rememberHandle(h); await openSource(new FolderSource(h)); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } }
  else $('#fDir').click();
};
$('#fDir').onchange = async e => { if (e.target.files.length) await openSource(new FileListSource([...e.target.files])); e.target.value = ''; };
(async () => {
  const q = new URLSearchParams(location.search).get('data'); if (q) { await openSource(new UrlSource(q)); return; }
  const h = canWriteFolders() ? await recallHandle() : null;
  if (h) { const b = $('#bReopen'); b.hidden = false; b.textContent = `${t('Reopen')}: ${h.name}`;
    b.onclick = async () => { try { if (await h.requestPermission({ mode: 'readwrite' }) === 'granted') await openSource(new FolderSource(h)); } catch (e) { toast(e.message); } }; }
})();

/* ---------------- saving ---------------- */
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 600); }
async function saveNow() {
  if (!S.src || !S.keys.length) return;
  const rows = S.keys.map(k => faceMetrics(S.ann[k], S.cf).row), out = { version: 2, saved: new Date().toLocaleString(), tape_mm: TAPE_MM, across_mm: ACROSS_MM, mm_per_px_fixed: MMPX_FIXED, caliper_factor: S.cf.f, samples: {} };
  S.keys.forEach((k, i) => out.samples[k] = { ...S.ann[k], metrics: rows[i] });
  if (!S.src.writable) { $('#diskState').textContent = '—'; return; }
  try { await S.src.write('annotations/review_annotations.json', JSON.stringify(out, null, 1)); await S.src.write('annotations/review_metrics.csv', toCSV(rows));
    $('#diskState').textContent = `✓ ${t('Saved')} ${new Date().toLocaleTimeString()}`; } catch (e) { $('#diskState').textContent = `⚠ ${t('Save failed')}: ${e.message}`; }
}
$('#bDlJson').onclick = () => { const rows = S.keys.map(k => faceMetrics(S.ann[k], S.cf).row), out = { version: 2, exported: new Date().toLocaleString(), caliper_factor: S.cf.f, samples: {} }; S.keys.forEach((k, i) => out.samples[k] = { ...S.ann[k], metrics: rows[i] }); download('review_annotations.json', JSON.stringify(out, null, 1)); };
$('#bDlCsv').onclick = () => download('review_metrics.csv', toCSV(S.keys.map(k => faceMetrics(S.ann[k], S.cf).row)));

/* ---------------- review tab ---------------- */
const app = { t, cur, pushUndo, changed, resetSide, mergeCracks: mergeCur, crackGroups: () => cur() ? faceCracks(cur(), MMPX_FIXED*S.cf.f, crackOpt()).gid : null };
const views = { before: new View($('[data-side=before]'), app), after: new View($('[data-side=after]'), app) };
function statusOf(a) { return a.flags?.problem || a.flags?.swap ? 'flag' : a.status === 'reviewed' ? 'rev' : a.status === 'edited' ? 'edit' : ''; }
function renderList() {
  const Lst = $('#list'); Lst.innerHTML = ''; let grp = null;
  for (const k of S.keys) { const g = k.split('_')[0].slice(1) + '″';
    if (g !== grp) { grp = g; const d = document.createElement('div'); d.className = 'grp'; d.textContent = g; Lst.appendChild(d); }
    const b = document.createElement('button'); b.className = k === S.cur ? 'cur' : ''; const s = document.createElement('span'); s.textContent = k; const dot = document.createElement('i'); dot.className = 'dot ' + statusOf(S.ann[k]);
    b.append(s, dot); b.onclick = () => select(k); Lst.appendChild(b); }
  $('#prog').textContent = `${S.keys.filter(k => S.ann[k].status === 'reviewed').length} / ${S.keys.length} ${t('reviewed')}`;
}
async function select(k) {
  views.after.finishCrack(); S.cur = k; S.undo = []; const a = cur();
  $('#cur').textContent = k; $('#nameB').textContent = (photoPath(k, 'before') || '').split('/').pop(); $('#nameA').textContent = (photoPath(k, 'after') || '').split('/').pop();
  $$('[data-flag]').forEach(cb => cb.checked = !!a.flags?.[cb.dataset.flag]); $('#notes').value = a.notes || ''; $('#calX').value = calOf(a).across ?? ''; $('#calY').value = calOf(a).along ?? '';
  $('#bRev').textContent = a.status === 'reviewed' ? t('Unmark reviewed') : t('Mark reviewed ✓');
  renderList(); metricsPanel();
  const [bb, ab] = await Promise.all([photoPath(k, 'before'), photoPath(k, 'after')].map(p => p ? S.src.file(p) : null));
  await Promise.all([views.before.load(bb, a.before?.size), views.after.load(ab, a.after?.size)]);
  for (const side of ['before', 'after']) { const v = views[side], aa = cur()[side];
    if (!aa.outline && v.W) { const w = v.W*0.3, h = v.H*0.3, cx = v.W/2, cy = v.H/2; aa.outline = [[cx-w/2, cy-h/2], [cx+w/2, cy-h/2], [cx+w/2, cy+h/2], [cx-w/2, cy+h/2]]; aa.tape = [[cx+w*0.7, cy-h*0.2], [cx+w*0.95, cy-h*0.2], [cx+w*0.95, cy+h*0.2], [cx+w*0.7, cy+h*0.2]]; }
    if (v.W && !aa.size) aa.size = [v.W, v.H];
    if (v.rotMode === 'grain' && v.bmp) v.setRot(90 - (aa.grain_deg ?? 90), 'grain'); else if (v.bmp) v.fit(); }
  render();
}
function render() { Object.values(views).forEach(v => v.draw()); metricsPanel(); }
function changed(store = true) {
  const a = cur(); if (!a) return; if (a.status !== 'reviewed') a.status = 'edited';
  const c = calOf(a); if (c.across || c.along) S.cf = caliperFactor(S.ann);
  render(); if (store) { save(); renderList(); statsDirty = true; scheduleStats(); scheduleGrain(); }
}
function pushUndo() { if (!S.cur) return; S.undo.push(JSON.stringify(cur())); if (S.undo.length > 60) S.undo.shift(); }
function resetSide(side) { const a = S.auto?.samples?.[S.cur]; if (!a) return; pushUndo(); cur()[side] = clone(a[side]); changed(); }
function mergeCur() { const a = cur()?.after; if (!a?.cracks?.length) { toast(t('No cracks to merge')); return; }
  const mmA = MMPX_FIXED*S.cf.f, r = mergeCracks(a.cracks, 2/mmA, 15); if (!r.n) { toast(t('No cracks to merge')); return; }
  pushUndo(); a.cracks = r.cracks.map(c => c.map(p => [Math.round(p[0]), Math.round(p[1])])); changed(); toast(`${t('Merged')}: ${r.n}`); }
document.addEventListener('keydown', e => {
  if (e.target.matches('textarea,input,select') || tab !== 'review') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (S.undo.length) { S.ann[S.cur] = JSON.parse(S.undo.pop()); changed(); } return; }
  const v = views.after;
  if (v.draft) { if (e.key === 'Enter') v.finishCrack(); else if (e.key === 'Escape') { v.draft = null; v.draw(); } else if (e.key === 'Backspace') { v.draft.pop(); v.draw(); } return; }
  if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);
});
function step(d) { if (!S.keys.length) return; const i = S.keys.indexOf(S.cur); select(S.keys[(i + d + S.keys.length) % S.keys.length]); }
$('#bPrev').onclick = () => step(-1); $('#bNext').onclick = () => step(1);
$$('[data-flag]').forEach(cb => cb.onchange = () => { if (!S.cur) return; cur().flags = cur().flags || {}; cur().flags[cb.dataset.flag] = cb.checked; save(); renderList(); });
$('#notes').oninput = () => { if (!S.cur) return; cur().notes = $('#notes').value; save(); };
['#calX', '#calY'].forEach(id => $(id).oninput = () => { if (!S.cur) return; const x = parseFloat($('#calX').value), y = parseFloat($('#calY').value), a = cur();
  a.caliper = { across_mm: isFinite(x) ? x : null, along_mm: isFinite(y) ? y : null };
  if ('caliper_across_mm' in a) a.caliper_across_mm = a.caliper.across_mm; if ('caliper_along_mm' in a) a.caliper_along_mm = a.caliper.along_mm;
  S.cf = caliperFactor(S.ann); save(); metricsPanel(); statsDirty = true; scheduleStats(); });
$('#bRev').onclick = () => { if (!S.cur) return; const a = cur(); a.status = a.status === 'reviewed' ? 'edited' : 'reviewed'; save(); renderList(); statsDirty = true; scheduleStats();
  $('#bRev').textContent = a.status === 'reviewed' ? t('Unmark reviewed') : t('Mark reviewed ✓'); if (a.status === 'reviewed') step(1); };
const f = (v, d = 1, u = '') => v == null || !isFinite(v) ? '—' : (+v).toFixed(d) + u, pct = v => v == null || !isFinite(v) ? '—' : (v*100).toFixed(1) + '%';
function metricsPanel() {
  const a = cur(); if (!a) { ['#tm', '#tc', '#ts'].forEach(s => $(s).innerHTML = ''); return; }
  const { bs, mmA, am, cs } = faceMetrics(a, S.cf), mc = a.after?.outline ? faceCracks(a, mmA, crackOpt()).face : null;
  const row = (k, v) => `<tr><td>${t(k)}</td><td>${v}</td></tr>`;
  $('#tm').innerHTML = row('Across-grain shrinkage', pct(am?.across_shrink)) + row('Along-grain shrinkage', pct(am?.along_shrink)) + row('Area shrinkage', pct(am?.area_shrink)) +
    row('Shear angle', f(am?.shear_deg, 1, '°')) + row('Bow', f(am?.bow_mm, 2, ' mm')) + row('Taper', pct(am?.taper)) + row('Aspect ratio', `${f(bs?.aspect, 2)} → ${f(am?.aspect, 2)}`);
  $('#tc').innerHTML = row('Count', cs.count) + row('Merged cracks', mc ? mc.cracks_merged : '—') + row('Total length', f(cs.total_mm, 1, ' mm')) + row('Longest', f(mc?.crack_longest_mm, 1, ' mm')) +
    row('Length density', f(cs.density, 2, ' mm/cm²')) + row('Along / across / oblique', mc ? `${mc.n_along} / ${mc.n_across} / ${mc.n_oblique}` : '—');
  const c = calOf(a), px = am ? [am.length_px*mmA, am.width_px*mmA] : null;
  $('#calOut').textContent = px && (c.across || c.along) ? `${t('Photo vs caliper')}: ` + [c.across ? `${px[0].toFixed(1)} / ${c.across} mm (${((px[0]/c.across - 1)*100).toFixed(1)}%)` : '', c.along ? `${px[1].toFixed(1)} / ${c.along} mm (${((px[1]/c.along - 1)*100).toFixed(1)}%)` : ''].filter(Boolean).join(' · ') : '';
  $('#ts').innerHTML = row('Tape width', `${f(tapeWidth(a.before?.tape), 0)} / ${f(tapeWidth(a.after?.tape), 0)} px`) + row('Before mm/px', f(bs?.mmpx, 4)) +
    row('Fixed after mm/px', f(MMPX_FIXED, 5)) + row('Caliper factor', `${f(S.cf.f, 3)} (n=${S.cf.n})`) + row('After mm/px', f(mmA, 5)) + row('Before aspect (nominal)', `${f(bs?.aspect, 3)} (${f(ACROSS_MM/a.along_mm, 3)})`);
}

/* ---------------- grain features (computed in a worker, cached in annotations/grain_features.json) ---------------- */
const worker = new Worker(new URL('./grain_worker.js', import.meta.url), { type: 'module' }); let wid = 0; const pending = new Map();
worker.onmessage = e => { const p = pending.get(e.data.id); pending.delete(e.data.id); e.data.error ? p.rej(new Error(e.data.error)) : p.res(e.data.f); };
const grainHash = a => JSON.stringify([a.before?.file, a.before?.outline, a.along_mm]);
let grainBusy = false, grainT = null, grainSaveT = null;
function scheduleGrain() { clearTimeout(grainT); grainT = setTimeout(runGrain, 1500); }
async function runGrain() {
  if (grainBusy || !S.src) return; grainBusy = true;
  try { for (const k of S.keys) { const a = S.ann[k]; if (a.before?.outline?.length !== 4) continue; const h = grainHash(a); if (S.grain[k]?.hash === h) continue;
      const blob = await S.src.file(photoPath(k, 'before')); if (!blob) continue; grainState(k);
      const bmp = await createImageBitmap(blob), cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0); const d = cx.getImageData(0, 0, bmp.width, bmp.height).data;
      const gray = new Float32Array(bmp.width*bmp.height); for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = 0.299*d[j] + 0.587*d[j+1] + 0.114*d[j+2];
      const id = ++wid, fpr = new Promise((res, rej) => pending.set(id, { res, rej })); worker.postMessage({ id, gray, W: bmp.width, H: bmp.height, outline: a.before.outline, along: a.along_mm }, [gray.buffer]); bmp.close();
      try { S.grain[k] = { hash: h, ...(await fpr) }; } catch (e) { S.grain[k] = { hash: h, error: e.message }; }
      statsDirty = true; scheduleStats(); clearTimeout(grainSaveT); grainSaveT = setTimeout(() => S.src.writable && S.src.write('annotations/grain_features.json', JSON.stringify(S.grain, null, 1)).catch(() => {}), 2000); }
  } finally { grainBusy = false; grainState(); }
}
function grainState(k) { const n = S.keys.filter(x => S.grain[x] && S.grain[x].hash === grainHash(S.ann[x]) && !S.grain[x].error).length; $('#grainState').textContent = k ? `${t('Grain features')}: ${n}/${S.keys.length} · ${t('computing')} ${k}` : ''; }

/* ---------------- statistics tab ---------------- */
let tab = 'review', statsDirty = true, statsT = null, R = null;
const crackOpt = () => ({ gap: +$('#cGap').value || CRACK_DEFAULTS.gap, angle: +$('#cAng').value || CRACK_DEFAULTS.angle, touch: +$('#cTouch').value || CRACK_DEFAULTS.touch });
function scheduleStats() { if (tab !== 'stats') return; clearTimeout(statsT); statsT = setTimeout(renderStats, 700); }
$$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $('#app').dataset.tab = tab; if (tab === 'stats' && statsDirty) renderStats(); if (tab === 'review') { Object.values(views).forEach(v => { v.size(); v.draw(); }); } });
['#incEdited', '#cGap', '#cAng', '#cTouch', '#selOutcome', '#selTarget'].forEach(id => $(id).addEventListener('change', () => { statsDirty = true; renderStats(); }));
function compute() {
  const ok = new Set($('#incEdited').checked ? ['reviewed', 'edited'] : ['reviewed']), opt = crackOpt(), labs = [...new Set(S.keys.map(k => k.split('_')[0]))], blocks = [];
  for (const l of labs) { const F = S.ann[l + '_F'], B = S.ann[l + '_B']; if (!F || !B || !ok.has(F.status) || !ok.has(B.status)) continue;
    const faces = {}, cr = [], cfc = [], gf = [];
    for (const [fc, a] of [['F', F], ['B', B]]) { const fm = faceMetrics(a, S.cf); if (!fm.am) continue; faces[fc] = fm.row; const c = faceCracks(a, fm.mmA, opt); cr.push(...c.cracks); cfc.push(c.face);
      const g = S.grain[l + '_' + fc]; if (g && g.hash === grainHash(a) && !g.error) gf.push(g); }
    if (!faces.F || !faces.B) continue;
    blocks.push({ label: l, size: +l.slice(1), faces, crackRows: cr, crackFaces: cfc, features: gf.length === 2 ? blockFeatures(gf) : null }); }
  const d = blockTable(blocks), withF = d.filter(r => finite(r.density));
  return { blocks, d, cracks: blocks.flatMap(b => b.crackRows), E: withF.length >= 6 ? allEffects(withF) : [], M: withF.length >= 8 ? models(withF) : null, nF: withF.length };
}
const goto = lab => { $('[data-tab=review]').click(); select(lab + '_F'); };
function renderStats() {
  if (!S.src) return; statsDirty = false; R = compute(); const { d, E, M } = R, faces = S.keys.filter(k => S.ann[k].status === 'reviewed').length;
  $('#tiles').innerHTML = [[t('Blocks measured'), d.length], [t('Faces reviewed'), `${faces} / ${S.keys.length}`], [t('Caliper factor'), `${S.cf.f.toFixed(3)} <small>n=${S.cf.n}</small>`], [t('Grain features'), `${R.nF} / ${d.length}`]]
    .map(([k, v]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  $('#statsNote').textContent = !d.length ? t('no_blocks') : R.nF < d.length ? t('waiting_grain') : '';
  const sizes = [...new Set(d.map(r => r.size))].sort((a, b) => a - b), jit = r => ((r.section.charCodeAt(0) - 67.5)/6)*0.12;
  // 1. size vs shrinkage
  const fits = scatterFit($('#cShrink'), { xLabel: t('Block size (in)'), yLabel: t('Shrinkage (%)'), onClick: p => goto(p.label), xFmt: v => v + '″',
    series: [{ name: t('Across-grain shrinkage'), points: d.map(r => ({ x: r.size, y: r.shrink_across, label: r.label, j: jit(r) })) }, { name: t('Along-grain shrinkage'), points: d.map(r => ({ x: r.size, y: r.shrink_along, label: r.label, j: jit(r) })) }] });
  $('#lShrink').innerHTML = legend([{ name: t('Across-grain shrinkage') }, { name: t('Along-grain shrinkage') }]) + `<p class="cap">${[t('Across-grain shrinkage'), t('Along-grain shrinkage')].map((n, i) => fits[i] ? `${n}: ${fits[i].b.toFixed(2)} %/${t('per inch') === 'per inch' ? 'in' : '英寸'} [95% CI ${fits[i].b_lo.toFixed(2)}, ${fits[i].b_hi.toFixed(2)}], R² = ${fits[i].r2.toFixed(2)}, p ${fits[i].p < 0.001 ? '< 0.001' : '= ' + fits[i].p.toFixed(3)}` : '').join('<br>')}</p>`;
  // 2. size vs cracks
  const f2 = scatterFit($('#cCrack'), { xLabel: t('Block size (in)'), yLabel: t('Total crack length (mm)'), onClick: p => goto(p.label), xFmt: v => v + '″', yZero: true,
    series: [{ name: t('Total crack length (mm)'), points: d.map(r => ({ x: r.size, y: r.crack_mm, label: r.label, j: jit(r), extra: `${t('Cracks per block')}: ${r.cracks}` })) }] });
  $('#lCrack').innerHTML = f2[0] ? `<p class="cap">${f2[0].b.toFixed(1)} mm/${lang === 'zh' ? '英寸' : 'in'} [95% CI ${f2[0].b_lo.toFixed(1)}, ${f2[0].b_hi.toFixed(1)}], R² = ${f2[0].r2.toFixed(2)}, p ${f2[0].p < 0.001 ? '< 0.001' : '= ' + f2[0].p.toFixed(3)}</p>` : '';
  // 3. crack directions
  const dirs = ['along', 'across', 'oblique'], cnt = (s, dir) => d.filter(r => r.size === s).reduce((a, r) => a + r['n_' + dir], 0);
  stacked($('#cDir'), sizes.map(s => s + '″'), dirs.map(x => ({ name: t(x), values: sizes.map(s => cnt(s, x)) })), { yLabel: t('Cracks'), xLabel: t('Block size (in)') });
  $('#lDir').innerHTML = legend(dirs.map(x => ({ name: t(x) })));
  // 4. models
  if (M) {
    hbars($('#cModel'), TARGETS.map(([k, lab, unit]) => { const m = M[k], v = 1 - m.logo_mae/m.baseline_mae; return { name: L(lab), v,
      tip: `<b>${L(lab)}</b><br>${lang === 'zh' ? '模型' : 'model'}: ${m.feats.join(' + ')}<br>LOSO MAE ${m.logo_mae.toFixed(2)} ${unit}<br>${lang === 'zh' ? '猜平均值' : 'guess the mean'}: ${m.baseline_mae.toFixed(2)} ${unit}` }; }),
      { xLabel: t('Better than guessing the average'), lo: Math.min(-0.2, ...TARGETS.map(([k]) => 1 - M[k].logo_mae/M[k].baseline_mae)), hi: 1, fmtv: v => (v*100).toFixed(0) + '%' });
    const sel = $('#selTarget'); if (!sel.options.length) for (const [k, lab] of TARGETS) sel.add(new Option(L(lab), k));
    const m = M[sel.value || TARGETS[0][0]];
    predActual($('#cPred'), m.points, { unit: m.unit, onClick: p => goto(p.label), nameP: t('predicted'), nameA: t('measured') });
    $('#tModel').innerHTML = `<table class="data"><tr><th>${t('Target')}</th><th>${lang === 'zh' ? '选中的特征' : 'features'}</th><th>LOSO MAE</th><th>${lang === 'zh' ? '猜平均值' : 'guess mean'}</th></tr>` +
      TARGETS.map(([k, lab, unit]) => `<tr><td>${L(lab)}</td><td>${M[k].feats.join(' + ')}</td><td>${M[k].logo_mae.toFixed(2)} ${unit}</td><td>${M[k].baseline_mae.toFixed(2)} ${unit}</td></tr>`).join('') + '</table>';
  } else { $('#cModel').innerHTML = ''; $('#cPred').innerHTML = ''; $('#tModel').innerHTML = ''; }
  // 5. grain effects
  const so = $('#selOutcome'); if (!so.options.length) for (const [k, lab] of OUTCOMES) so.add(new Option(L(lab), k));
  const oc = so.value || 'shrink_across', note = x => t(x);
  forest($('#cEff'), ATTRS.map(a => { const e = E.find(x => x.attribute === a.key && x.outcome === oc) || {}; return { ...e, name: `${L(a.names)[1]} (${e.n1 ?? 0}) vs ${L(a.names)[0]} (${e.n0 ?? 0})`,
    tip: `<b>${L(a.desc)}</b><br>g = ${finite(e.g) ? e.g.toFixed(2) : 'n/a'} [${finite(e.g_lo) ? e.g_lo.toFixed(2) : '–'}, ${finite(e.g_hi) ? e.g_hi.toFixed(2) : '–'}]<br>Cliff δ = ${finite(e.delta) ? e.delta.toFixed(2) : '–'}<br>p = ${finite(e.p) ? e.p.toFixed(3) : '–'}<br>LOSO: ${e.loso_note ? note(e.loso_note) : '–'}<br>n80: ${e.n80 ?? '–'} / ${e.n80_half ?? '–'}` }; }),
    { xLabel: t('Hedges g (group 1 − group 0)'), labelW: 210 });
  $('#tEff').innerHTML = `<table class="data"><tr><th>${lang === 'zh' ? '属性' : 'attribute'}</th><th>${t('Outcome')}</th><th>n1/n0</th><th>g [95% CI]</th><th>Cliff δ</th><th>p</th><th>LOSO</th><th>n80</th></tr>` +
    E.map(e => `<tr class="${e.p < 0.05 ? 'sig' : ''}"><td>${L(ATTRS.find(a => a.key === e.attribute).desc)}</td><td>${L(OUTCOMES.find(o => o[0] === e.outcome)[1])}</td><td>${e.n1}/${e.n0}</td><td>${finite(e.g) ? `${e.g.toFixed(2)} [${e.g_lo.toFixed(2)}, ${e.g_hi.toFixed(2)}]` : 'n/a'}</td><td>${finite(e.delta) ? e.delta.toFixed(2) : '–'}</td><td>${finite(e.p) ? e.p.toFixed(3) : '–'}</td><td>${e.loso_note ? note(e.loso_note) : '–'}</td><td>${finite(e.n80) ? e.n80 : '–'} / ${finite(e.n80_half) ? e.n80_half : '–'}</td></tr>`).join('') + '</table>';
  // block table
  const cols = ['label', 'size', 'shrink_across', 'shrink_along', 'shrink_area', 'shear_deg', 'bow_mm', 'cracks', 'crack_mm', 'crack_density', 'density', 'fibre', 'band_tilt', 'band_spread', 'form'];
  $('#tBlocks').innerHTML = `<table class="data"><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>` + d.map(r => `<tr data-lab="${r.label}">${cols.map(c => `<td>${typeof r[c] === 'number' ? (finite(r[c]) ? (+r[c].toFixed(2)) : '–') : r[c]}</td>`).join('')}</tr>`).join('') + '</table>';
  $$('#tBlocks tr[data-lab]').forEach(tr => tr.onclick = () => goto(tr.dataset.lab));
}
$('#bStatsSave').onclick = async () => { if (!R) return; const files = [['web_blocks.csv', toCSV(R.d)], ['web_cracks.csv', toCSV(R.cracks)], ['web_effects.csv', toCSV(R.E)], ['web_models.json', JSON.stringify(R.M ? Object.fromEntries(Object.entries(R.M).map(([k, m]) => [k, { feats: m.feats, logo_mae: m.logo_mae, baseline_mae: m.baseline_mae, model: m.model }])) : {}, null, 1)]];
  for (const [n, txt] of files) await S.src.write('analysis/results/' + n, txt); toast(t('Saved stats')); };
$$('.tog').forEach(b => b.onclick = () => { const el = $(b.dataset.for); el.hidden = !el.hidden; b.textContent = el.hidden ? t('Show table') : t('Hide table'); });
addEventListener('resize', () => { if (tab === 'stats') { clearTimeout(statsT); statsT = setTimeout(renderStats, 300); } });

/* ---------------- language ---------------- */
$$('[data-i]').forEach(el => el.dataset.k = el.textContent.trim());
function applyLang() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  $$('[data-i]').forEach(el => el.textContent = t(el.dataset.k)); $('#notes').placeholder = t('Notes'); $('#calX').placeholder = t('across mm'); $('#calY').placeholder = t('along mm');
  $('#bLang').textContent = lang === 'zh' ? 'English' : '中文'; $('#help').innerHTML = HELP[lang]; $('#startText').textContent = t('start_text'); $('#ro').textContent = t('read_only');
  $$('.tog').forEach(b => b.textContent = $(b.dataset.for).hidden ? t('Show table') : t('Hide table'));
  ['#selOutcome', '#selTarget'].forEach(id => { const s = $(id), v = s.value; s.innerHTML = ''; (id === '#selOutcome' ? OUTCOMES : TARGETS).forEach(([k, lab]) => s.add(new Option(L(lab), k))); if (v) s.value = v; });
  if (S.src) { render(); renderList(); if (S.cur) select(S.cur); statsDirty = true; scheduleStats(); }
}
$('#bLang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; localStorage.setItem('bw-lang', lang); applyLang(); };
applyLang();
