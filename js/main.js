import { ZH, HELP } from './i18n.js?v=20261216145907';
import { TAPE_MM, ACROSS_MM, MMPX_FIXED, tapeWidth, calOf, caliperFactor, faceMetrics, mergeCracks, toCSV } from './geom.js?v=20261216145907';
import { CRACK_DEFAULTS, faceCracks } from './cracks.js?v=20261216145907';
import { blockTable, allEffects, models, ATTRS, OUTCOMES, TARGETS, finite, linreg, GTYPES, gtype, groupTest } from './stats.js?v=20261216145907';
import { blockFeatures } from './grain.js?v=20261216145907';
import { View } from './review.js?v=20261216145907';
import { scatterFit, forest, stacked, predActual, hbars, legend, COL, showTip, hideTip, strip } from './charts.js?v=20261216145907';
import { Blocks, METRICS, SIZES, SECTIONS, fitCanvas, DIRCOL } from './blocks.js?v=20261216145907';
import { glossaryHtml, miniIcon, TERMS, STAT_TERMS, pic } from './glossary.js?v=20261216145907';
import { draw3d, view3d } from './gs3d.js?v=20261216145907';
import { ACROSS_MM as ACR } from './geom.js?v=20261216145907';
import { FolderSource, FileListSource, UrlSource, canWriteFolders, rememberHandle, recallHandle, download } from './io.js?v=20261216145907';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const qLang = new URLSearchParams(location.search).get('lang'); if (qLang === 'en' || qLang === 'zh') localStorage.setItem('bw-lang', qLang);
let lang = localStorage.getItem('bw-lang') || 'en';
const t = s => lang === 'zh' ? (ZH[s] ?? s) : (s === 'size_warn' ? '⚠ image is now {now}, annotations were made on {was}: the file may have been rotated or replaced' : s === 'read_only' ? 'Read-only: this browser cannot write to the folder, so saves are downloads. Use Chrome or Edge to save straight into the folder.' : s === 'start_text' ? 'Press “Open folder” and pick the Biochar_train folder (with BEFORE (x0_1), AFTER (x0_2) and annotations). Photos are read on your computer only; nothing is uploaded.' : s === 'waiting_grain' ? 'Grain features are still being computed; grain effects and models appear when they are done.' : s === 'no_blocks' ? 'No block has both faces reviewed yet.' : s === 'pred_open' ? 'Open the Biochar_train folder first.' : s === 'pred_missing' ? 'The folder has no site/blocks.json and site/model.json. Run python3 analysis/build_all.py to make them.' : s);
const L = pair => pair[lang === 'zh' ? 1 : 0];
const S = { src: null, auto: null, ann: {}, keys: [], cur: null, undo: [], cf: { f: 1, n: 0 }, grain: {}, photos: new Map() };
const cur = () => S.cur ? S.ann[S.cur] : null;
const clone = o => JSON.parse(JSON.stringify(o));
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200); }

/* ---------------- opening a folder ---------------- */
async function openSource(src, keep = null) {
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
  renderList(); if (S.keys.length) await select(keep && S.keys.includes(keep) ? keep : S.keys[0]);
  S.loadedAt = new Date(); showLoaded();
  toast(`${t('Loaded')}: ${S.keys.length} ${t('faces')}`); markDirty(); if (tab === 'stats') renderStats(); scheduleGrain();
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
function save() { clearTimeout(saveT); saveT = setTimeout(() => { saveT = null; saveNow(); }, 600); }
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
  render(); if (store) { save(); renderList(); markDirty(); scheduleStats(); scheduleGrain(); }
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
  S.cf = caliperFactor(S.ann); save(); metricsPanel(); markDirty(); scheduleStats(); });
$('#bRev').onclick = () => { if (!S.cur) return; const a = cur(); a.status = a.status === 'reviewed' ? 'edited' : 'reviewed'; save(); renderList(); markDirty(); scheduleStats();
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
const worker = new Worker(new URL('./grain_worker.js?v=20261216145907', import.meta.url), { type: 'module' }); let wid = 0; const pending = new Map();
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
      markDirty(); scheduleStats(); clearTimeout(grainSaveT); grainSaveT = setTimeout(() => S.src.writable && S.src.write('annotations/grain_features.json', JSON.stringify(S.grain, null, 1)).catch(() => {}), 2000); }
  } finally { grainBusy = false; grainState(); }
}
function grainState(k) { const n = S.keys.filter(x => S.grain[x] && S.grain[x].hash === grainHash(S.ann[x]) && !S.grain[x].error).length; $('#grainState').textContent = k ? `${t('Grain features')}: ${n}/${S.keys.length} · ${t('computing')} ${k}` : ''; }

/* ---------------- statistics tab ---------------- */
let tab = 'review', statsDirty = true, visDirty = true, rDirty = true, statsT = null, R = null;
function markDirty() { statsDirty = visDirty = rDirty = true; }
const getR = () => { if (rDirty || !R) { R = compute(); rDirty = false; } return R; };
const crackOpt = () => ({ gap: +$('#cGap').value || CRACK_DEFAULTS.gap, angle: +$('#cAng').value || CRACK_DEFAULTS.angle, touch: +$('#cTouch').value || CRACK_DEFAULTS.touch });
function scheduleStats() { if (tab !== 'stats' && tab !== 'visual') return; clearTimeout(statsT); statsT = setTimeout(() => tab === 'stats' ? renderStats() : renderVisual(), 700); }
$$('nav [data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('nav [data-tab]').forEach(x => x.classList.toggle('on', x === b)); $('#app').dataset.tab = tab; if (tab === 'stats' && statsDirty) renderStats(); if (tab === 'visual') renderVisual(); else blocks.visible = false; if (tab === 'pred') showPred(); if (tab === 'review') { Object.values(views).forEach(v => { v.size(); v.draw(); }); } });
['#incEdited', '#cGap', '#cAng', '#cTouch', '#selOutcome', '#selTarget', '#sCrackM'].forEach(id => $(id).addEventListener('change', () => { markDirty(); renderStats(); }));
['#vCrackM', '#vSec', '#vFace', '#vAttr', '#vOut', '#bkFace', '#bkMode', '#bkMetric', '#gsView', '#gsCol', '#gsPic', '#gsBound'].forEach(id => $(id).addEventListener('change', () => renderVisual()));
const GSHORT = { sparse: ['sparse', '稀直'], dense: ['dense', '密直'], slanted: ['slanted', '斜纹'], wavy: ['wavy', '波纹'] };
const GCOL = { sparse: '#257de0', dense: '#f47230', slanted: '#00b894', wavy: '#e0609a' };
const GT_TERMS = { shrink_across_adj: 'shrink_across', aniso_adj: 'shrink_across,shrink_along', log_crack_mm_adj: 'cracks', cracks_adj: 'cracks' };
const GT_OUT = [['shrink_across_adj', ['Across-grain shrinkage', '横纹收缩'], ['pp vs same size', '比同尺寸 (百分点)']], ['aniso_adj', ['Across minus along shrinkage', '横纹减顺纹收缩'], ['pp vs same size', '比同尺寸 (百分点)']],
  ['log_crack_mm_adj', ['Crack length', '裂纹总长'], ['log(1+mm) vs same size', 'log(1+mm)，比同尺寸']], ['cracks_adj', ['Crack count', '裂纹条数'], ['cracks vs same size', '条，比同尺寸']]];
function drawGrainTypes(R) {
  const zh = lang === 'zh', host = $('#gtPanels'); host.innerHTML = ''; const d = R.d.filter(r => r.gtype);
  if (!d.length) { $('#gtHead').textContent = t('waiting_grain'); return; }
  const ps = R.GT.map(([, g]) => g.p).filter(finite), any = ps.some(p => p < 0.05);
  $('#gtHead').className = 'concl ' + (any ? 'yes' : 'no'); $('#gtHead').textContent = any ? (zh ? '有的结果在纹理类型之间有差别（见下方 p < 0.05 的图）' : 'Some results differ between grain types (panels with p < 0.05)') : (zh ? '没有结论：四种纹理类型之间没有统计上明确的差别' : 'No conclusion: no statistically clear difference between the four grain types');
  const cnt = Object.fromEntries(GTYPES.map(([k]) => [k, d.filter(r => r.gtype === k)]));
  $('#gtSub').textContent = (zh ? `${d.length} 块实测木块，已扣除尺寸影响。` : `${d.length} measured blocks, size effect removed. `) + GTYPES.map(([k, n]) => `${L(n)} ${cnt[k].length}`).join(' · ') + (zh ? '。p 为同尺寸内置换检验。' : '. p = permutation test within size.');
  GT_OUT.forEach(([k, n, u], i) => { const card = document.createElement('div'); card.className = 'gtp'; const p = R.GT[i][1].p;
    card.innerHTML = `<h4 data-terms="${GT_TERMS[k]}">${L(n)}</h4><div class="gtv ${p < 0.05 ? 'sig' : ''}">${!finite(p) ? '–' : p < 0.05 ? (zh ? `有差别 · p = ${p.toFixed(3)}` : `Groups differ · p = ${p.toFixed(3)}`) : (zh ? `没有结论 · p = ${p.toFixed(2)}` : `No conclusion · p = ${p.toFixed(2)}`)}</div><div class="plot"></div>`;
    host.appendChild(card); });
  GT_OUT.forEach(([k, n, u], i) => { const card = host.children[i];
    strip(card.querySelector('.plot'), GTYPES.map(([g, gn]) => ({ name: L(GSHORT[g]), color: GCOL[g], points: cnt[g].map(r => ({ y: r[k], label: r.label })) })), { yLabel: L(u), onClick: p => goto(p.label), fmtv: v => (v > 0 ? '+' : '') + v.toFixed(2) }); });
  const secs = GTYPES.map(([g, gn]) => { const by = {}; cnt[g].forEach(r => by[r.section] = (by[r.section] || 0) + 1); return `${L(gn)}: ${Object.entries(by).sort().map(([s, c]) => s + '×' + c).join(' ')}`; }).join(' · ');
  $('#gtNote').textContent = (zh ? '各类型来自哪些切割段：' : 'Cutting sections in each type: ') + secs + (zh ? '。如果一类几乎都来自同一段，差别可能来自那块木板，而不是纹理本身。' : '. If a type comes mostly from one section, a difference may come from that part of the board rather than the grain itself.');
}
function compute() {
  const ok = new Set($('#incEdited').checked ? ['reviewed', 'edited'] : ['reviewed']), opt = crackOpt(), labs = [...new Set(S.keys.map(k => k.split('_')[0]))], blocks = [];
  for (const l of labs) { const F = S.ann[l + '_F'], B = S.ann[l + '_B']; if (!F || !B || !ok.has(F.status) || !ok.has(B.status)) continue;
    const faces = {}, cr = [], cfc = [], gf = [];
    for (const [fc, a] of [['F', F], ['B', B]]) { const fm = faceMetrics(a, S.cf); if (!fm.am) continue; faces[fc] = fm.row; const c = faceCracks(a, fm.mmA, opt); cr.push(...c.cracks); cfc.push(c.face);
      const g = S.grain[l + '_' + fc]; if (g && g.hash === grainHash(a) && !g.error) gf.push(g); }
    if (!faces.F || !faces.B) continue;
    blocks.push({ label: l, size: +l.slice(1), faces, crackRows: cr, crackFaces: cfc, features: gf.length === 2 ? blockFeatures(gf) : null }); }
  const d = blockTable(blocks), withF = d.filter(r => finite(r.density));
  for (const r of d) { r.gtype = gtype(r); r.aniso = r.shrink_across - r.shrink_along; }
  { const g = {}; for (const r of d) (g[r.size] = g[r.size] || []).push(r.aniso); for (const r of d) r.aniso_adj = r.aniso - g[r.size].reduce((a, b) => a + b, 0)/g[r.size].length; }
  return { blocks, d, cracks: blocks.flatMap(b => b.crackRows), GT: GT_OUT.map(([k]) => [k, groupTest(withF, k)]), E: withF.length >= 6 ? allEffects(withF) : [], M: withF.length >= 8 ? models(withF) : null, nF: withF.length };
}
const goto = (lab, face = 'F') => { $('[data-tab=review]').click(); select(lab + '_' + face); };

/* ---------- one data-driven conclusion per Statistics chart (recomputed on every render) ---------- */
const concl = (id, yes, html, note) => { const e = $(id); if (!e) return; e.className = 'concl ' + (yes === null ? '' : yes ? 'yes' : 'no'); e.innerHTML = html + (note ? `<small>${note}</small>` : ''); };
const NOC = () => lang === 'zh' ? '<b>没有结论</b>' : '<b>No conclusion</b>';
const pp = p => 'p ' + pfmt(p);
function conclSize(id, fits, names, unit, dig) { const zh = lang === 'zh';
  const parts = fits.map((f, i) => { if (!f) return ''; const n = names[i], b = f.b.toFixed(dig), ci = `[${f.b_lo.toFixed(dig)}, ${f.b_hi.toFixed(dig)}]`;
    if (f.p >= 0.05) return zh ? `${NOC()}：${n}和尺寸没有明确关系（${pp(f.p)}）。` : `${NOC()}: ${n} shows no clear trend with size (${pp(f.p)}).`;
    return zh ? `<b>木块越大，${n}越${f.b > 0 ? '大' : '小'}</b>：每长 1 英寸 ${f.b > 0 ? '+' : ''}${b}${unit}（95% CI ${ci}，${pp(f.p)}，R² = ${f.r2.toFixed(2)}）。`
      : `<b>Bigger blocks have ${f.b > 0 ? 'more' : 'less'} ${n.toLowerCase()}</b>: ${f.b > 0 ? '+' : ''}${b}${unit} per inch (95% CI ${ci}, ${pp(f.p)}, R² = ${f.r2.toFixed(2)}).`; }).filter(Boolean);
  if (!parts.length) return concl(id, null, zh ? '数据不够（至少要 3 块）。' : 'Not enough blocks yet (need at least 3).');
  const yes = fits.some(f => f && f.p < 0.05), weak = fits.some(f => f && f.p < 0.05 && f.r2 < 0.3);
  concl(id, yes, parts.join(' '), weak ? (zh ? 'R² 低于 0.3：趋势存在，但块与块之间差别很大，尺寸只解释了一小部分。' : 'R² below 0.3: the trend is real but blocks vary a lot; size explains only a small part.') : ''); }
function conclDir(d) { const zh = lang === 'zh', tot = ['along', 'across', 'oblique'].map(k => d.reduce((a, r) => a + (r['n_' + k] || 0), 0)), all = tot.reduce((a, b) => a + b, 0);
  if (!all) return concl('#kDir', null, zh ? '还没有裂纹数据。' : 'No cracks yet.');
  const top = tot.indexOf(Math.max(...tot)), dn = zh ? ['顺纹', '横纹', '斜向'] : ['along the grain', 'across the grain', 'oblique'];
  // is the top share bigger than 1/3 (all directions equally likely)? one-sided binomial, normal approx
  const ph = tot[top]/all, z = (ph - 1/3)/Math.sqrt((1/3)*(2/3)/all), pb = 1 - normCdf(z);
  const rows = d.filter(r => r.cracks > 0 && finite(r.share_across)), f = rows.length >= 3 ? linreg(rows.map(r => r.size), rows.map(r => r.share_across)) : null;
  const a = pb < 0.05 ? (zh ? `<b>大多数裂纹是${dn[top]}的</b>：${all} 条中 ${tot[top]} 条（${(ph*100).toFixed(0)}%，明显多于三分之一，${pp(pb)}）。` : `<b>Most cracks run ${dn[top]}</b>: ${tot[top]} of ${all} (${(ph*100).toFixed(0)}%, clearly more than a third, ${pp(pb)}).`)
    : (zh ? `${NOC()}：三种方向的裂纹数量差不多（最多的是${dn[top]}，${(ph*100).toFixed(0)}%，${pp(pb)}）。` : `${NOC()}: the three directions are about equally common (top: ${dn[top]}, ${(ph*100).toFixed(0)}%, ${pp(pb)}).`);
  const b = !f ? '' : f.p < 0.05 ? (zh ? ` 木块越大，横纹裂纹的占比越${f.b > 0 ? '高' : '低'}（每英寸 ${(f.b*100).toFixed(0)} 个百分点，${pp(f.p)}）。` : ` Bigger blocks have a ${f.b > 0 ? 'higher' : 'lower'} share of across-grain cracks (${(f.b*100).toFixed(0)} points per inch, ${pp(f.p)}).`)
    : (zh ? ` 横纹裂纹占比和尺寸：没有结论（${pp(f.p)}）。` : ` Share of across-grain cracks vs size: no conclusion (${pp(f.p)}).`);
  concl('#kDir', pb < 0.05 || (f && f.p < 0.05), a + b); }
function conclModel(M) { const zh = lang === 'zh'; if (!M) return concl('#kModel', null, zh ? '纹理特征算完后才有模型。' : 'Models appear once grain features are computed.');
  const sk = TARGETS.map(([k, lab]) => ({ n: L(lab), v: 1 - M[k].logo_mae/M[k].baseline_mae })), good = sk.filter(x => x.v >= 0.1), bad = sk.filter(x => x.v < 0.1);
  const f = x => `${x.n} ${x.v >= 0 ? '+' : ''}${(x.v*100).toFixed(0)}%`;
  concl('#kModel', good.length > 0, (good.length ? (zh ? `<b>能比“猜平均值”更准的</b>：${good.map(f).join('，')}。` : `<b>Better than guessing the average</b>: ${good.map(f).join(', ')}.`) : '') +
    (bad.length ? (zh ? ` ${NOC()}（不比猜平均值好 10% 以上）：${bad.map(f).join('，')}。` : ` ${NOC()} (not ≥10% better than the average): ${bad.map(f).join(', ')}.`) : ''),
    zh ? '每次留出一个切割段做测试（LOSO），所以是对新木板的预测能力。' : 'Each cutting section is held out in turn (LOSO), so this is how well it predicts a new part of the board.'); }
function conclPred(m, lab) { const zh = lang === 'zh'; if (!m) return concl('#kPred', null, '');
  const pts = m.points.filter(p => finite(p.pred) && finite(p.actual)), f = pts.length >= 3 ? linreg(pts.map(p => p.pred), pts.map(p => p.actual)) : null;
  const sk = 1 - m.logo_mae/m.baseline_mae, r = f ? Math.sign(f.b)*Math.sqrt(Math.max(0, f.r2)) : NaN;
  if (!f || f.p >= 0.05 || f.b <= 0) return concl('#kPred', false, zh ? `${NOC()}：${lab}的预测值和实测值没有明确关系（r = ${finite(r) ? r.toFixed(2) : '–'}${f ? '，' + pp(f.p) : ''}）。` : `${NOC()}: predicted and measured ${lab.toLowerCase()} are not clearly related (r = ${finite(r) ? r.toFixed(2) : '–'}${f ? ', ' + pp(f.p) : ''}).`);
  concl('#kPred', true, zh ? `<b>${lab}的预测和实测一致</b>（r = ${r.toFixed(2)}，${pp(f.p)}），平均误差 ${m.logo_mae.toFixed(2)} ${m.unit}，比猜平均值 ${sk >= 0 ? '好' : '差'} ${Math.abs(sk*100).toFixed(0)}%。` : `<b>Predictions track the measured ${lab.toLowerCase()}</b> (r = ${r.toFixed(2)}, ${pp(f.p)}); mean error ${m.logo_mae.toFixed(2)} ${m.unit}, ${Math.abs(sk*100).toFixed(0)}% ${sk >= 0 ? 'better' : 'worse'} than guessing the average.`); }
function conclEff(E, oc) { const zh = lang === 'zh', es = E.filter(e => e.outcome === oc && finite(e.p)), ocn = L(OUTCOMES.find(o => o[0] === oc)[1]);
  if (!es.length) return concl('#kEff', null, zh ? '纹理特征算完后才有结果。' : 'Results appear once grain features are computed.');
  const sig = es.filter(e => e.p < 0.05), nm = e => L(ATTRS.find(a => a.key === e.attribute).names);
  if (!sig.length) return concl('#kEff', false, zh ? `${NOC()}：扣除尺寸后，四个纹理特征都没有明显改变${ocn}（最小 ${pp(Math.min(...es.map(e => e.p)))}）。` : `${NOC()}: after removing size, none of the four grain features clearly changes ${ocn.toLowerCase()} (smallest ${pp(Math.min(...es.map(e => e.p)))}).`);
  const txt = sig.map(e => zh ? `<b>${nm(e)[1]}的木块${ocn}${e.g > 0 ? '更高' : '更低'}</b>（相对${nm(e)[0]}，g = ${e.g.toFixed(2)}，${pp(e.p)}${e.loso_note === 'holds' ? '，去掉任一切割段方向都不变' : e.loso_note === 'flips' ? '，但去掉某个切割段后方向会反过来' : '，但某一组只来自个别切割段'}）`
    : `<b>${nm(e)[1]} blocks have ${e.g > 0 ? 'higher' : 'lower'} ${ocn.toLowerCase()}</b> than ${nm(e)[0]} (g = ${e.g.toFixed(2)}, ${pp(e.p)}${e.loso_note === 'holds' ? ', holds when any one section is left out' : e.loso_note === 'flips' ? ', but flips when one section is left out' : ', but one group comes from only a few sections'})`);
  const exp = es.length*0.05;
  concl('#kEff', true, txt.join(zh ? '；' : '; ') + (zh ? '。' : '.'), zh ? `同时检验了 ${es.length} 个特征，纯碰运气平均会出现 ${exp.toFixed(1)} 个 p < 0.05，所以单个结果要谨慎看。` : `${es.length} features were tested, so about ${exp.toFixed(1)} would reach p < 0.05 by chance alone; treat a single hit with care.`); }
const normCdf = z => { const t = 1/(1 + 0.2316419*Math.abs(z)), d = 0.3989423*Math.exp(-z*z/2), q = d*t*(0.3193815 + t*(-0.3565638 + t*(1.781478 + t*(-1.821256 + t*1.330274)))); return z > 0 ? 1 - q : q; };
function renderStats() {
  if (!S.src) return; statsDirty = false; R = getR(); const { d, E, M } = R, faces = S.keys.filter(k => S.ann[k].status === 'reviewed').length;
  $('#tiles').innerHTML = [[t('Blocks measured'), d.length], [t('Faces reviewed'), `${faces} / ${S.keys.length}`], [t('Caliper factor'), `${S.cf.f.toFixed(3)} <small>n=${S.cf.n}</small>`], [t('Grain features'), `${R.nF} / ${d.length}`]]
    .map(([k, v]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  $('#statsNote').textContent = !d.length ? t('no_blocks') : R.nF < d.length ? t('waiting_grain') : '';
  drawGrainTypes(R);
  const fS = drawShrink($('#cShrink'), $('#lShrink'), d, goto), cmS = $('#sCrackM').value || 'crack_mm', fC = drawCrack($('#cCrack'), $('#lCrack'), d, goto, false, cmS); drawDir($('#cDir'), $('#lDir'), d);
  conclSize('#kShrink', fS || [], [t('Across-grain shrinkage'), t('Along-grain shrinkage')], '%', 2);
  conclSize('#kCrack', fC || [], [cmS === 'cracks' ? t('Cracks per block') : t('Total crack length (mm)').replace(/ ?\(mm\)/, '')], cmS === 'cracks' ? '' : ' mm', cmS === 'cracks' ? 2 : 0);
  conclDir(d); conclModel(M);
  // 4. models
  if (M) {
    hbars($('#cModel'), TARGETS.map(([k, lab, unit]) => { const m = M[k], v = 1 - m.logo_mae/m.baseline_mae; return { name: L(lab), v,
      tip: `<b>${L(lab)}</b><br>${lang === 'zh' ? '模型' : 'model'}: ${m.feats.join(' + ')}<br>LOSO MAE ${m.logo_mae.toFixed(2)} ${unit}<br>${lang === 'zh' ? '猜平均值' : 'guess the mean'}: ${m.baseline_mae.toFixed(2)} ${unit}` }; }),
      { xLabel: t('Better than guessing the average'), lo: Math.min(-0.2, ...TARGETS.map(([k]) => 1 - M[k].logo_mae/M[k].baseline_mae)), hi: 1, fmtv: v => (v*100).toFixed(0) + '%' });
    const sel = $('#selTarget'); if (!sel.options.length) for (const [k, lab] of TARGETS) sel.add(new Option(L(lab), k));
    const m = M[sel.value || TARGETS[0][0]];
    conclPred(m, L(TARGETS.find(x => x[0] === (sel.value || TARGETS[0][0]))[1]));
    predActual($('#cPred'), m.points, { unit: m.unit, onClick: p => goto(p.label), nameP: t('predicted'), nameA: t('measured') });
    $('#tModel').innerHTML = `<table class="data"><tr><th>${t('Target')}</th><th>${lang === 'zh' ? '选中的特征' : 'features'}</th><th>LOSO MAE</th><th>${lang === 'zh' ? '猜平均值' : 'guess mean'}</th></tr>` +
      TARGETS.map(([k, lab, unit]) => `<tr><td>${L(lab)}</td><td>${M[k].feats.join(' + ')}</td><td>${M[k].logo_mae.toFixed(2)} ${unit}</td><td>${M[k].baseline_mae.toFixed(2)} ${unit}</td></tr>`).join('') + '</table>';
  } else { concl('#kPred', null, ''); $('#cModel').innerHTML = ''; $('#cPred').innerHTML = ''; $('#tModel').innerHTML = ''; }
  const so = $('#selOutcome'); if (!so.options.length) for (const [k, lab] of OUTCOMES) so.add(new Option(L(lab), k));
  drawEff($('#cEff'), E, so.value || 'shrink_across'); conclEff(E, so.value || 'shrink_across'); const note = x => t(x);
  $('#tEff').innerHTML = `<table class="data"><tr><th>${lang === 'zh' ? '属性' : 'attribute'}</th><th>${t('Outcome')}</th><th>n1/n0</th><th>g [95% CI]</th><th>Cliff δ</th><th>p</th><th>LOSO</th><th>n80</th></tr>` +
    E.map(e => `<tr class="${e.p < 0.05 ? 'sig' : ''}"><td>${L(ATTRS.find(a => a.key === e.attribute).desc)}</td><td>${L(OUTCOMES.find(o => o[0] === e.outcome)[1])}</td><td>${e.n1}/${e.n0}</td><td>${finite(e.g) ? `${e.g.toFixed(2)} [${e.g_lo.toFixed(2)}, ${e.g_hi.toFixed(2)}]` : 'n/a'}</td><td>${finite(e.delta) ? e.delta.toFixed(2) : '–'}</td><td>${finite(e.p) ? e.p.toFixed(3) : '–'}</td><td>${e.loso_note ? note(e.loso_note) : '–'}</td><td>${finite(e.n80) ? e.n80 : '–'} / ${finite(e.n80_half) ? e.n80_half : '–'}</td></tr>`).join('') + '</table>';
  if (R.nF < d.length) for (const id of ['#kModel', '#kPred', '#kEff', '#gtHead']) { const e = $(id); e.className = 'concl';
    e.insertAdjacentHTML('afterbegin', `<small style="color:#b45309;margin:0 0 4px">${lang === 'zh' ? `纹理特征还在计算（${R.nF}/${d.length} 块），下面的结论只基于已算好的木块，算完会自动更新。` : `Grain features are still being computed (${R.nF} of ${d.length} blocks). This uses only those blocks and updates when they are done.`}</small>`); }
  // block table
  const cols = ['label', 'size', 'shrink_across', 'shrink_along', 'shrink_area', 'shear_deg', 'bow_mm', 'cracks', 'crack_mm', 'crack_density', 'density', 'fibre', 'band_tilt', 'band_spread', 'form'];
  $('#tBlocks').innerHTML = `<table class="data"><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>` + d.map(r => `<tr data-lab="${r.label}">${cols.map(c => `<td>${typeof r[c] === 'number' ? (finite(r[c]) ? (+r[c].toFixed(2)) : '–') : r[c]}</td>`).join('')}</tr>`).join('') + '</table>';
  $$('#tBlocks tr[data-lab]').forEach(tr => tr.onclick = () => goto(tr.dataset.lab));
}

const jit = r => ((r.section.charCodeAt(0) - 67.5)/6)*0.12, perIn = () => lang === 'zh' ? '英寸' : 'in';
const pfmt = p => p < 0.001 ? '< 0.001' : '= ' + p.toFixed(3);
function drawShrink(host, leg, d, onClick, compact) {
  const fits = scatterFit(host, { xLabel: t('Block size (in)'), yLabel: t('Shrinkage (%)'), onClick: p => onClick(p.label), xFmt: v => v + '″',
    series: [{ name: t('Across-grain shrinkage'), points: d.map(r => ({ x: r.size, y: r.shrink_across, label: r.label, j: jit(r) })) }, { name: t('Along-grain shrinkage'), points: d.map(r => ({ x: r.size, y: r.shrink_along, label: r.label, j: jit(r) })) }] });
  if (compact) { leg.innerHTML = legend([{ name: t('Across-grain shrinkage') }, { name: t('Along-grain shrinkage') }]); return fits; }
  leg.innerHTML = legend([{ name: t('Across-grain shrinkage') }, { name: t('Along-grain shrinkage') }]) + `<p class="cap">${[t('Across-grain shrinkage'), t('Along-grain shrinkage')].map((n, i) => fits[i] ? `${n}: ${fits[i].b.toFixed(2)} %/${perIn()} [95% CI ${fits[i].b_lo.toFixed(2)}, ${fits[i].b_hi.toFixed(2)}], R² = ${fits[i].r2.toFixed(2)}, p ${pfmt(fits[i].p)}` : '').join('<br>')}</p>`; return fits;
}
function drawCrack(host, leg, d, onClick, compact, metric = 'crack_mm') {
  const cnt = metric === 'cracks', yl = cnt ? t('Cracks per block') : t('Total crack length (mm)');
  const f2 = scatterFit(host, { xLabel: t('Block size (in)'), yLabel: yl, onClick: p => onClick(p.label), xFmt: v => v + '″', yZero: true,
    series: [{ name: yl, points: d.map(r => ({ x: r.size, y: r[metric], label: r.label, j: jit(r), extra: cnt ? `${t('Total crack length (mm)')}: ${r.crack_mm.toFixed(0)}` : `${t('Cracks per block')}: ${r.cracks}` })) }] });
  if (compact) { leg.innerHTML = ''; return f2; }
  leg.innerHTML = f2[0] ? `<p class="cap">${f2[0].b.toFixed(cnt ? 2 : 1)} ${cnt ? '' : 'mm'}/${perIn()} [95% CI ${f2[0].b_lo.toFixed(cnt ? 2 : 1)}, ${f2[0].b_hi.toFixed(cnt ? 2 : 1)}], R² = ${f2[0].r2.toFixed(2)}, p ${pfmt(f2[0].p)}</p>` : ''; return f2;
}
function drawDir(host, leg, d) {
  const sizes = [...new Set(d.map(r => r.size))].sort((a, b) => a - b), dirs = ['along', 'across', 'oblique'], cnt = (s, dir) => d.filter(r => r.size === s).reduce((a, r) => a + r['n_' + dir], 0);
  stacked(host, sizes.map(s => s + '″'), dirs.map(x => ({ name: t(x), values: sizes.map(s => cnt(s, x)) })), { yLabel: t('Cracks'), xLabel: t('Block size (in)') });
  leg.innerHTML = legend(dirs.map(x => ({ name: t(x) })));
}
function drawEff(host, E, oc) {
  const note = x => t(x);
  forest(host, ATTRS.map(a => { const e = E.find(x => x.attribute === a.key && x.outcome === oc) || {}; return { ...e, name: `${L(a.names)[1]} (${e.n1 ?? 0}) vs ${L(a.names)[0]} (${e.n0 ?? 0})`,
    tip: `<b>${L(a.desc)}</b><br>g = ${finite(e.g) ? e.g.toFixed(2) : 'n/a'} [${finite(e.g_lo) ? e.g_lo.toFixed(2) : '–'}, ${finite(e.g_hi) ? e.g_hi.toFixed(2) : '–'}]<br>Cliff δ = ${finite(e.delta) ? e.delta.toFixed(2) : '–'}<br>p = ${finite(e.p) ? e.p.toFixed(3) : '–'}<br>LOSO: ${e.loso_note ? note(e.loso_note) : '–'}<br>n80: ${e.n80 ?? '–'} / ${e.n80_half ?? '–'}` }; }),
    { xLabel: t('Hedges g (group 1 − group 0)'), labelW: 250 });
}

/* ---------------- visualize tab ---------------- */
const blocks = new Blocks($('#blocksCard'), { get S() { return S; }, t, photoPath, crackOpt: () => crackOpt(), open: k => { $('[data-tab=review]').click(); select(k); } });
const demoHits = new Map();
const baseOnTex = blocks.onTex; let demoT = null;
blocks.onTex = k => { baseOnTex(k); if (tab === 'visual') { clearTimeout(demoT); demoT = setTimeout(() => { drawDemos(); drawGrainSpace(); }, 250); } };
const FEAT_OF = { dense: ['density', '/cm', 2], fslant: ['fibre', '°', 1], curved: ['band_spread', '°', 0], bslant: ['band_tilt', '°', 0] };
function demoRow(cv, labs, face, kind) {
  const W = cv.parentElement.clientWidth || 600, H = 300, cx = fitCanvas(cv, W, H), hits = []; demoHits.set(cv, hits); if (!labs.length) return;
  const gap = 14, foot = kind === 'eff' ? 40 : 34, maxAlong = Math.max(...labs.map(l => S.ann[l + '_' + face]?.along_mm || 0));
  const s = Math.min((W - gap*(labs.length - 1))/(labs.length*ACR), (H - foot - 8)/maxAlong), slot = (W - gap*(labs.length - 1))/labs.length;
  labs.forEach((lab, i) => { const k = lab + '_' + face, a = S.ann[k]; if (!a) return; const x = slot/2 + i*(slot + gap), y = (H - foot)/2 + 2;
    const m = blocks.metricsOf(k);
    if (kind === 'shrink') { blocks.drawFace(cx, k, 'before', x, y, s, { ghost: true }); blocks.drawFace(cx, k, 'after', x, y, s, { cracks: 'none' }); }
    else if (kind === 'eff') blocks.drawFace(cx, k, 'before', x, y, s);
    else blocks.drawFace(cx, k, 'after', x, y, s, { cracks: kind === 'dir' ? 'dir' : 'plain', crackWidth: 2 });
    hits.push({ x0: x - slot/2, x1: x + slot/2, k });
    cx.fillStyle = '#191919'; cx.textAlign = 'center'; cx.font = '600 12px -apple-system,Segoe UI,sans-serif'; cx.fillText(kind === 'eff' ? lab : lab.slice(1) + '″', x, H - foot + 14);
    cx.font = '11.5px -apple-system,Segoe UI,sans-serif'; cx.fillStyle = '#555';
    const f1 = v => Number.isFinite(v) ? v.toFixed(1) : '–';
    const line = kind === 'shrink' ? `↔ ${f1(m?.across)}%  ↕ ${f1(m?.along)}%` : kind === 'cracks' ? `${m?.cracks ?? '–'} · ${Number.isFinite(m?.crack_mm) ? m.crack_mm.toFixed(0) : '–'} mm` : kind === 'dir' ? '' : (demoCap[i] || '');
    if (kind === 'dir') { const fc = a.after?.outline ? faceCracksFor(k) : null; if (fc) { const parts = [['n_along', 0], ['n_across', 1], ['n_oblique', 2]]; let xx = x - 30; for (const [key, ci] of parts) { cx.fillStyle = DIRCOL[ci]; cx.fillRect(xx, H - foot + 22, 8, 8); cx.fillStyle = '#555'; cx.textAlign = 'left'; cx.fillText(fc[key], xx + 10, H - foot + 30); xx += 22; } } }
    else cx.fillText(line, x, H - foot + 30); });
}
let demoCap = [];
const faceCracksFor = k => { const a = S.ann[k]; const fm = faceMetrics(a, S.cf); return fm.am ? faceCracks(a, fm.mmA, crackOpt()).face : null; };
document.addEventListener('click', e => { const cv = e.target; if (!(cv instanceof HTMLCanvasElement) || !demoHits.has(cv)) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left; const h = demoHits.get(cv).find(h => x >= h.x0 && x <= h.x1); if (h) { $('[data-tab=review]').click(); select(h.k); } });
function sectionLabs(sec) { return SIZES.map(z => sec + z).filter(l => S.ann[l + '_F'] || S.ann[l + '_B']); }
function drawDemos() {
  if (!S.src || tab !== 'visual') return; const sec = $('#vSec').value || 'A', face = $('#vFace').value;
  const labs = sectionLabs(sec);
  demoRow($('#vdShrink'), labs, face, 'shrink'); demoRow($('#vdCrack'), labs, face, 'cracks'); demoRow($('#vdDir'), labs, face, 'dir');
  const R = getR(), ak = $('#vAttr').value || 'dense', [fk, unit, dg] = FEAT_OF[ak], A = ATTRS.find(a => a.key === ak), rows = R.d.filter(r => finite(r[fk]) && finite(r[ak]));
  const g0 = rows.filter(r => r[ak] === 0).sort((a, b) => a[fk] - b[fk]), g1 = rows.filter(r => r[ak] === 1).sort((a, b) => b[fk] - a[fk]);
  const ex = [g0[0], g0[Math.floor(g0.length/2)], g1[Math.floor(g1.length/2)], g1[0]].filter(Boolean).filter((r, i, arr) => arr.findIndex(q => q.label === r.label) === i);
  demoCap = ex.map(r => `${L(A.names)[r[ak]]} · ${r[fk].toFixed(dg)}${unit}`);
  demoRow($('#vdEff'), ex.map(r => r.label), face, 'eff');
  $('#vxEff').textContent = ex.length ? `${L(A.names)[0]}  ←  →  ${L(A.names)[1]}` : t('waiting_grain');
}

/* ---------------- grain space ---------------- */
const GS_AX = { density: ['density', ['Ring density (/cm)', '年轮密度 (/cm)'], 2.35, 2], fibre: ['fibre', ['Fibre slope (°)', '纤维斜度 (°)'], 4, 1], tilt: ['band_tilt', ['Ring band tilt (°)', '年轮带倾角 (°)'], 8, 0], spread: ['band_spread', ['Ring band spread (°)', '年轮带离散 (°)'], 15, 0] };
const GS_VIEWS = [['density|tilt', ['Top: density × ring band tilt', '俯视：年轮密度 × 年轮带倾角']], ['density|fibre', ['Front: density × fibre slope', '正视：年轮密度 × 纤维斜度']], ['fibre|tilt', ['Side: fibre slope × ring band tilt', '侧视：纤维斜度 × 年轮带倾角']], ['tilt|spread', ['Ring bands: tilt × spread', '年轮带：倾角 × 离散']]];
const DIV = { neg: [37, 125, 224], mid: [200, 204, 210], pos: [244, 114, 48] };   // diverging: blue – grey – orange
const divCol = (v, m) => { if (!finite(v)) return '#c8ccd2'; const u = Math.max(-1, Math.min(1, v/(m || 1))), A = u < 0 ? DIV.neg : DIV.pos, w = Math.abs(u); return `rgb(${DIV.mid.map((c, i) => Math.round(c + (A[i] - c)*w)).join(',')})`; };
let gsHits = [];
function gsColorLegend(oc, mx) { const zh = lang === 'zh', f1 = v => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) : '–';
  $('#gsLegend').innerHTML = oc ? `<span>${zh ? '比同尺寸平均' : 'vs same-size average'}:</span> ${f1(-mx)} ${[-1, -0.5, 0, 0.5, 1].map(u => `<i style="background:${divCol(u*mx, mx)}"></i>`).join('')} ${f1(mx)}` : ''; }
let gs3Reset = '3d';
function drawGrainSpace3d(R, oc, pic, bound) {
  const zh = lang === 'zh', host = $('#gs3'), rows = R.d.filter(r => finite(r.density) && finite(r.fibre) && finite(r.band_tilt));
  if (!rows.length) { host.innerHTML = ''; $('#gsCap').textContent = t('waiting_grain'); $('#gsGroups').innerHTML = ''; return; }
  const W = host.parentElement.clientWidth || 700, H = Math.round(Math.min(640, W*0.82)), vals = oc ? rows.map(r => r[oc + '_adj']).filter(finite) : [], mx = vals.length ? Math.max(...vals.map(Math.abs)) : 1, PX = 1.3;
  const face = r => { const k = r.label + '_' + ($('#vFace').value || 'F'), along = r.size*25.4, w = Math.round(ACR*PX + 12), h = Math.round((pic === 'after' ? along*0.95 : along)*PX + 12), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = oc ? divCol(r[oc + '_adj'], mx) : '#fff'; x.fillRect(0, 0, w, h);
    if (pic === 'after') { x.fillStyle = '#fff'; x.fillRect(5, 5, w - 10, h - 10); blocks.drawFace(x, k, 'after', w/2, h/2, PX, { cracks: 'plain', crackWidth: 1.5 }); } else blocks.drawFace(x, k, 'before', w/2, h/2, PX); return c; };
  const A = k => GS_AX[k], ax = ['density', 'fibre', 'tilt'].map(k => ({ key: A(k)[0], name: L(A(k)[1]), cut: A(k)[2], sqrt: k === 'tilt' }));
  const f2 = v => finite(v) ? v.toFixed(2) : '–';
  draw3d(host, rows, { W, H, ax, bound, mm: 0.0032/PX, face, reset: gs3Reset, hide: hideTip, pick: r => { $('[data-tab=review]').click(); select(r.label + '_' + ($('#vFace').value || 'F')); },
    tip: (e, r) => showTip(e, `<b>${r.label}</b> · ${L(GTYPES.find(g => g[0] === r.gtype)?.[1] || ['', ''])}<br>${zh ? '密度' : 'density'} ${f2(r.density)} · ${zh ? '纤维' : 'fibre'} ${f2(r.fibre)}° · ${zh ? '带倾角' : 'band tilt'} ${f2(r.band_tilt)}°${oc ? `<br>${L(OUTCOMES.find(o => o[0] === oc)[1])}: ${(r[oc + '_adj'] > 0 ? '+' : '') + f2(r[oc + '_adj'])} ${zh ? '（比同尺寸）' : 'vs same size'}` : ''}`) })
    .then(() => { $('#gsCap').textContent = ''; }).catch(e => { console.error('gs3d', e && e.stack); $('#gsCap').textContent = zh ? '三维视图需要联网加载 three.js，加载失败。' : 'The 3D view needs to load three.js from the internet, and it failed.'; });
  gs3Reset = null;
  gsColorLegend(oc, mx);
  const f1 = v => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) : '–';
  $('#gsGroups').innerHTML = `<div class="gsg">${GTYPES.map(([g, gn]) => { const m = rows.filter(r => r.gtype === g), v = m.map(r => oc ? r[oc + '_adj'] : 0).filter(finite), mu = oc && v.length ? v.reduce((p, x) => p + x, 0)/v.length : NaN;
    return `<div class="gsq"><h4><i style="background:${divCol(mu, mx)}"></i>${L(gn)}</h4>${oc ? `<div class="v">${f1(mu)}${oc.startsWith('shrink') ? '%' : ''}</div><div class="n">${zh ? '比同尺寸平均' : 'vs same-size avg'} · n = ${m.length}</div>` : `<div class="n">n = ${m.length}</div>`}<div class="n">${m.map(r => r.label).join(' ')}</div></div>`; }).join('')}</div>`;
}
document.querySelectorAll('[data-v3]').forEach(b => b.onclick = () => view3d(b.dataset.v3));
function drawGrainSpace() {
  const R = getR(), zh = lang === 'zh', vv = $('#gsView'), vc = $('#gsCol');
  if (!vv.options.length) { [['3d', ['3D: all three (drag to rotate)', '三维：三个一起看（可拖动旋转）']], ...GS_VIEWS].forEach(([k, n]) => vv.add(new Option(L(n), k))); vv.value = vv.dataset.keep || '3d'; }
  if (!vc.options.length) { vc.add(new Option(zh ? '不着色（只看纹理）' : 'nothing (grain only)', '')); OUTCOMES.forEach(([k, lab]) => vc.add(new Option(L(lab) + (zh ? '（扣除尺寸）' : ' (size-adjusted)'), k))); vc.value = vc.dataset.keep || ''; }
  const is3 = vv.value === '3d'; $('#gsCv').hidden = is3; $('#gs3').hidden = !is3; $('#gs3Bar').hidden = !is3;
  if (is3) return drawGrainSpace3d(R, vc.value, $('#gsPic').value, $('#gsBound').checked);
  const [ax, ay] = vv.value.split('|').map(k => GS_AX[k]), oc = vc.value, pic = $('#gsPic').value, bound = $('#gsBound').checked;
  const rows = R.d.filter(r => finite(r[ax[0]]) && finite(r[ay[0]])), cv = $('#gsCv'), W = cv.parentElement.clientWidth || 700, H = Math.round(Math.min(620, W*0.8)), cx = fitCanvas(cv, W, H); gsHits = [];
  if (!rows.length) { $('#gsCap').textContent = t('waiting_grain'); $('#gsGroups').innerHTML = ''; return; }
  const m = { l: 52, r: 30, t: 34, b: 46 }, xs = rows.map(r => r[ax[0]]), ys = rows.map(r => r[ay[0]]);
  // angle axes are long-tailed (a few blocks at 40–80°), so they use a square-root scale
  const sq = a => a[0] === 'band_tilt' || a[0] === 'band_spread', fx = sq(ax) ? v => Math.sqrt(Math.max(0, v)) : v => v, fy = sq(ay) ? v => Math.sqrt(Math.max(0, v)) : v => v;
  const pad = (lo, hi, z) => { const d = (hi - lo) || 1; return [z ? Math.max(0, lo - d*0.06) : lo - d*0.1, hi + d*0.1]; };
  const [x0, x1] = pad(fx(Math.min(...xs, ax[2])), fx(Math.max(...xs, ax[2])), sq(ax)), [y0, y1] = pad(fy(Math.min(...ys, ay[2])), fy(Math.max(...ys, ay[2])), sq(ay));
  const X = v => m.l + (fx(v) - x0)/(x1 - x0)*(W - m.l - m.r), Y = v => H - m.b - (fy(v) - y0)/(y1 - y0)*(H - m.t - m.b);
  cx.font = '11.5px -apple-system,Segoe UI,sans-serif'; cx.fillStyle = '#666'; cx.strokeStyle = '#eceef1'; cx.lineWidth = 1;
  const SQT = [0, 2, 5, 10, 20, 40, 80], tkA = (a, lo, hi) => sq(a) ? SQT.filter(v => Math.sqrt(v) >= lo && Math.sqrt(v) <= hi) : tk(lo, hi);
  const tk = (lo, hi) => { const st = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20].find(s => (hi - lo)/s <= 7) || 50, out = []; for (let v = Math.ceil(lo/st)*st; v <= hi; v += st) out.push(+v.toFixed(6)); return out; };
  for (const v of tkA(ax, x0, x1)) { cx.beginPath(); cx.moveTo(X(v), m.t); cx.lineTo(X(v), H - m.b); cx.stroke(); cx.textAlign = 'center'; cx.fillText(v, X(v), H - m.b + 15); }
  for (const v of tkA(ay, y0, y1)) { cx.beginPath(); cx.moveTo(m.l, Y(v)); cx.lineTo(W - m.r, Y(v)); cx.stroke(); cx.textAlign = 'right'; cx.fillText(v, m.l - 6, Y(v) + 4); }
  cx.fillStyle = '#191919'; cx.font = '12px -apple-system,Segoe UI,sans-serif'; cx.textAlign = 'center'; cx.fillText(L(ax[1]), (m.l + W - m.r)/2, H - 10);
  cx.save(); cx.translate(14, (m.t + H - m.b)/2); cx.rotate(-Math.PI/2); cx.fillText(L(ay[1]), 0, 0); cx.restore();
  const names = k => ({ density: zh ? ['稀', '密'] : ['sparse', 'dense'], fibre: zh ? ['纤维直', '纤维斜'] : ['fibre straight', 'fibre slanted'], band_tilt: zh ? ['带直', '带斜'] : ['bands straight', 'bands slanted'], band_spread: zh ? ['带不弯', '带弯曲'] : ['bands not curved', 'bands curved'] })[k];
  if (bound) { cx.save(); cx.strokeStyle = '#e05a8a'; cx.setLineDash([6, 4]); cx.lineWidth = 1.3;
    cx.beginPath(); cx.moveTo(X(ax[2]), m.t); cx.lineTo(X(ax[2]), H - m.b); cx.moveTo(m.l, Y(ay[2])); cx.lineTo(W - m.r, Y(ay[2])); cx.stroke(); cx.restore();
    const nx = names(ax[0]), ny = names(ay[0]), xb = X(ax[2]), yb = Y(ay[2]);
    cx.fillStyle = 'rgba(176,51,106,.75)'; cx.font = '600 11.5px -apple-system,Segoe UI,sans-serif';
    for (const [a, b] of [[0, 1], [1, 1], [0, 0], [1, 0]]) { cx.textAlign = a ? 'right' : 'left'; cx.fillText(`${nx[a]} · ${ny[b]}`, a ? W - m.r - 4 : m.l + 4, b ? m.t + 12 : H - m.b - 6); }
    cx.fillStyle = '#9aa5b1'; cx.font = '11px -apple-system,Segoe UI,sans-serif'; cx.textAlign = 'left'; cx.fillText(`${ax[2]}`, X(ax[2]) + 3, H - m.b - 4); cx.textAlign = 'right'; cx.fillText(`${ay[2]}`, W - m.r, Y(ay[2]) - 4); }
  const vals = oc ? rows.map(r => r[oc + '_adj']).filter(finite) : [], mx = vals.length ? Math.max(...vals.map(Math.abs)) : 1;
  const s = Math.min(0.42, (W - m.l - m.r)/1100*0.42*1.6);
  const order = [...rows].sort((a, b) => a.size - b.size);
  for (const r of order) { const x = X(r[ax[0]]), y = Y(r[ay[0]]), k = r.label + '_' + ($('#vFace').value || 'F');
    const along = r.size*25.4, w = ACR*s + 8, h = (pic === "after" ? along*0.95 : along)*s + 8;
    cx.fillStyle = oc ? divCol(r[oc + '_adj'], mx) : '#fff'; cx.shadowColor = 'rgba(0,0,0,.18)'; cx.shadowBlur = 4; cx.fillRect(x - w/2, y - h/2, w, h); cx.shadowBlur = 0;
    if (pic === 'after') { cx.fillStyle = '#fff'; cx.fillRect(x - w/2 + 4, y - h/2 + 4, w - 8, h - 8); blocks.drawFace(cx, k, 'after', x, y, s, { cracks: 'plain', crackWidth: 1 }); }
    else blocks.drawFace(cx, k, 'before', x, y, s);
    gsHits.push({ x, y, w, h, r, k }); }
  // legend + group averages (size-adjusted, so 0 = a typical block of the same size)
  const f1 = v => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) : '–';
  $('#gsLegend').innerHTML = oc ? `<span>${zh ? '比同尺寸平均' : 'vs same-size average'}:</span> ${f1(-mx)} ${[-1, -0.5, 0, 0.5, 1].map(u => `<i style="background:${divCol(u*mx, mx)}"></i>`).join('')} ${f1(mx)}` : '';
  { const nx = names(ax[0]), ny = names(ay[0]), q = [[0, 1], [1, 1], [0, 0], [1, 0]];
    $('#gsGroups').innerHTML = `<div class="gsg">${q.map(([a, b]) => { const g = rows.filter(r => (r[ax[0]] >= ax[2]) === !!a && (r[ay[0]] >= ay[2]) === !!b).map(r => oc ? r[oc + '_adj'] : 0).filter(finite), mu = oc && g.length ? g.reduce((p, v) => p + v, 0)/g.length : NaN;
      return `<div class="gsq"><div class="gico">${miniIcon(ax[0] === 'fibre' ? 'fibre' : ax[0] === 'density' ? 'density' : ax[0], a)}${miniIcon(ay[0] === 'fibre' ? 'fibre' : ay[0] === 'density' ? 'density' : ay[0], b)}</div><h4><i style="background:${divCol(mu, mx)}"></i>${nx[a]} · ${ny[b]}</h4>${oc ? `<div class="v">${f1(mu)}${oc.startsWith('shrink') ? '%' : ''}</div><div class="n">${zh ? '比同尺寸平均' : 'vs same-size avg'} · n = ${g.length}</div>` : `<div class="n">n = ${g.length}</div>`}</div>`; }).join('')}</div>`; }
  $('#gsCap').textContent = '';
}
$('#gsCv').addEventListener('mousemove', e => { const r = e.target.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = [...gsHits].reverse().find(h => Math.abs(x - h.x) <= h.w/2 && Math.abs(y - h.y) <= h.h/2 + 12);
  if (!h) { hideTip(); return; } const R0 = h.r, oc = $('#gsCol').value;
  showTip(e, `<b>${R0.label}</b><br>${t('Ring density')}: ${R0.density.toFixed(2)} /cm<br>${t('Fibre slope')}: ${R0.fibre.toFixed(1)}°<br>${lang === 'zh' ? '年轮带倾角/离散' : 'band tilt / spread'}: ${R0.band_tilt.toFixed(0)}° / ${R0.band_spread.toFixed(0)}°` + (oc ? `<br>${L(OUTCOMES.find(o => o[0] === oc)[1])}: ${finite(R0[oc]) ? R0[oc].toFixed(2) : '–'} (${finite(R0[oc + '_adj']) ? (R0[oc + '_adj'] > 0 ? '+' : '') + R0[oc + '_adj'].toFixed(2) : '–'})` : '')); });
$('#gsCv').addEventListener('mouseleave', hideTip);
$('#gsCv').addEventListener('click', e => { const r = e.target.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = [...gsHits].reverse().find(h => Math.abs(x - h.x) <= h.w/2 && Math.abs(y - h.y) <= h.h/2 + 12); if (h) { hideTip(); $('[data-tab=review]').click(); select(h.k); } });
function renderVisual() {
  if (!S.src) return; visDirty = false; const R = getR(), d = R.d;
  const vs = $('#vSec'); if (!vs.options.length) for (const s of SECTIONS) vs.add(new Option(s, s));
  const fill = (el, items, def) => { if (el.options.length) return; items.forEach(([k, n]) => el.add(new Option(n, k))); el.value = el.dataset.keep || def; };
  const va = $('#vAttr'), vo = $('#vOut'), bm = $('#bkMetric');
  fill(va, ATTRS.map(a => [a.key, L(a.desc)]), 'dense'); fill(vo, OUTCOMES.map(([k, lab]) => [k, L(lab)]), 'shrink_across'); fill(bm, METRICS.map(([k, n]) => [k, t(n)]), 'across');
  const pick = lab => { $('#vSec').value = lab[0]; drawDemos(); };
  const fs = drawShrink($('#vShrink'), $('#vlShrink'), d, pick, true), cm = $('#vCrackM').value || 'crack_mm', fc = drawCrack($('#vCrack'), $('#vlCrack'), d, pick, true, cm); drawDir($('#vDir'), $('#vlDir'), d); drawEff($('#vEff'), R.E, vo.value || 'shrink_across');
  const zh = lang === 'zh', hl = (id, h, sb) => { $('#hl' + id).textContent = h; $('#sb' + id).textContent = sb; };
  if (fs[0]) hl('Shrink', fs[0].b < 0 ? (zh ? '木块越大，收缩越小' : 'Bigger blocks shrink less') : (zh ? '木块越大，收缩越大' : 'Bigger blocks shrink more'),
    zh ? `每长 1 英寸：横纹 ${fs[0].b.toFixed(1)}%，顺纹 ${fs[1].b.toFixed(1)}%` : `Per extra inch: ${fs[0].b.toFixed(1)}% across, ${fs[1].b.toFixed(1)}% along the grain`);
  if (fc[0]) hl('Crack', fc[0].b > 0 ? (zh ? '木块越大，裂纹越多' : 'Bigger blocks crack more') : (zh ? '木块越大，裂纹越少' : 'Bigger blocks crack less'),
    cm === 'cracks' ? (zh ? `每长 1 英寸，多约 ${fc[0].b.toFixed(1)} 条裂纹${fc[0].r2 < 0.3 ? '，但块与块差别很大' : ''}` : `About ${fc[0].b.toFixed(1)} more cracks per extra inch${fc[0].r2 < 0.3 ? ', but blocks vary a lot' : ''}`)
    : (zh ? `每长 1 英寸，裂纹总长多约 ${fc[0].b.toFixed(0)} mm${fc[0].r2 < 0.3 ? '，但块与块差别很大' : ''}` : `About ${fc[0].b.toFixed(0)} mm more crack per extra inch${fc[0].r2 < 0.3 ? ', but blocks vary a lot' : ''}`));
  const tot = ['along', 'across', 'oblique'].map(k => d.reduce((a, r) => a + r['n_' + k], 0)), all = tot.reduce((a, b) => a + b, 0), top = tot.indexOf(Math.max(...tot)), dn = [t('along'), t('across'), t('oblique')];
  if (all) hl('Dir', zh ? `大多数裂纹是${['沿纹', '横纹', '斜向'][top]}的` : `Most cracks run ${['along', 'across', 'oblique to'][top]} the grain`, zh ? `${(tot[top]/all*100).toFixed(0)}% 的裂纹（${all} 条中的 ${tot[top]} 条）` : `${(tot[top]/all*100).toFixed(0)}% of ${all} cracks`);
  const oc = vo.value || 'shrink_across', es = R.E.filter(e => e.outcome === oc && finite(e.p)), sig = es.filter(e => e.p < 0.05), ocn = L(OUTCOMES.find(o => o[0] === oc)[1]);
  hl('Eff', !es.length ? (zh ? '纹理特征计算中…' : 'Grain features are being computed…') : sig.length ? (zh ? `${sig.map(e => L(ATTRS.find(a => a.key === e.attribute).names)[1]).join('、')}会改变${ocn}` : `${sig.map(e => L(ATTRS.find(a => a.key === e.attribute).names)[1]).join(', ')} changes ${ocn.toLowerCase()}`) : (zh ? `纹理对${ocn}没有明显影响` : `Grain makes no clear difference to ${ocn.toLowerCase()}`),
    zh ? '已扣除尺寸的影响；点越靠右，“组 1”越大' : 'Size effect removed; further right = group 1 is higher');
  hl('Gs', zh ? '每块木块按纹理属性摆放' : 'Every block placed by its grain', zh ? '选一个结果着色，看哪一组偏高或偏低' : 'Colour by a result to see which group runs high or low');
  $('#vxShrink').textContent = zh ? '虚线 = 烧前尺寸' : 'Dashed = size before charring'; $('#vxCrack').textContent = ''; $('#vxDir').textContent = '';
  drawDemos(); drawGrainSpace(); blocks.render();
}
function showLoaded() { if (!S.loadedAt) return; const n = new Set(S.keys.map(k => k.split('_')[0])).size;
  $('#loadedAt').textContent = `${t('Data loaded')} ${S.loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })} · ${n} ${t('blocks')} · ${S.keys.length} ${t('faces')}`; }
const VER = (new URL(import.meta.url).searchParams.get('v') || 'dev'); { const d = VER.length === 14 ? new Date(Date.UTC(+VER.slice(0, 4), +VER.slice(4, 6) - 1, +VER.slice(6, 8), +VER.slice(8, 10), +VER.slice(10, 12))) : null;
  $('#ver').textContent = 'v ' + (d ? d.toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : VER); }
$('#ver').title = t('Web page version (last update)');
async function reloadData() {
  if (!S.src) return; const btns = $$('.bReload'); btns.forEach(b => { b.disabled = true; b.dataset.old = b.innerHTML; b.textContent = t('Reloading…'); });
  try { await reloadInner(); } finally { btns.forEach(b => { b.disabled = false; b.innerHTML = b.dataset.old; }); }
  $('#loadedAt').classList.add('flash'); setTimeout(() => $('#loadedAt').classList.remove('flash'), 1600);
}
async function reloadInner() { if (saveT) { clearTimeout(saveT); saveT = null; await saveNow(); }
  const keepTab = tab; await openSource(S.src, S.cur); markDirty(); blocks.tex.clear();
  predLoaded = false; if (keepTab === 'stats') renderStats(); else if (keepTab === 'visual') renderVisual(); else if (keepTab === 'pred') showPred(true);
  toast(`${t('Data reloaded')}: ${S.keys.length} ${t('faces')}`);
}
$$('.bReload').forEach(b => b.onclick = reloadData);

/* ---------------- prediction tab: the 3D page in prediction/, fed with site/ data from the opened folder ---------------- */
let predUrls = [];
window.biocharLang = () => lang;
window.biocharPrediction = async () => {
  if (!S.src) return { error: t('pred_open') };
  const bj = await S.src.text('site/blocks.json'), mj = await S.src.text('site/model.json');
  if (!bj || !mj) return { error: t('pred_missing') };
  predUrls.forEach(u => URL.revokeObjectURL(u)); predUrls = []; const map = new Map(), data = JSON.parse(bj), model = JSON.parse(mj), need = new Set();
  JSON.stringify(data, (k, v) => { if (typeof v === 'string' && v.startsWith('tex/')) need.add(v); return v; });
  await Promise.all([...need].map(async p => { const f = await S.src.file('site/' + p); if (f) { const u = URL.createObjectURL(f); predUrls.push(u); map.set(p, u); } }));
  return { data, model, url: p => map.get(p) || '' };
};
let predLoaded = false;
function showPred(force) { if (!predLoaded || force) { $('#predFrame').src = 'prediction/index.html?' + Date.now(); predLoaded = true; return; }
  // the frame was hidden (0×0) while another tab was open: re-fit once it has its size again
  const fr = $('#predFrame'); requestAnimationFrame(() => requestAnimationFrame(() => { try { fr.contentWindow.biocharRefit?.(); } catch (e) {} })); setTimeout(() => { try { fr.contentWindow.biocharRefit?.(); } catch (e) {} }, 300); }
$('#bStatsSave').onclick = async () => { if (!R) return; const files = [['web_blocks.csv', toCSV(R.d)], ['web_cracks.csv', toCSV(R.cracks)], ['web_effects.csv', toCSV(R.E)], ['web_models.json', JSON.stringify(R.M ? Object.fromEntries(Object.entries(R.M).map(([k, m]) => [k, { feats: m.feats, logo_mae: m.logo_mae, baseline_mae: m.baseline_mae, model: m.model }])) : {}, null, 1)]];
  for (const [n, txt] of files) await S.src.write('analysis/results/' + n, txt); toast(t('Saved stats')); };
$('#glossBody').hidden = localStorage.getItem('bw-gloss') === 'hidden';
$('#bGloss').onclick = () => { const g = $('#glossBody'); g.hidden = !g.hidden; localStorage.setItem('bw-gloss', g.hidden ? 'hidden' : 'shown'); $('#bGloss').textContent = g.hidden ? t('Show') : t('Hide'); };
$$('.tog[data-for]').forEach(b => b.onclick = () => { const el = $(b.dataset.for); el.hidden = !el.hidden; b.textContent = el.hidden ? t('Show table') : t('Hide table'); });
addEventListener('resize', () => { if (tab === 'stats' || tab === 'visual') { clearTimeout(statsT); statsT = setTimeout(() => tab === 'stats' ? renderStats() : renderVisual(), 300); } });

/* ---------------- language ---------------- */
$$('[data-i]').forEach(el => el.dataset.k = el.textContent.trim());
function applyLang() {
  showLoaded();
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  $$('[data-i]').forEach(el => el.textContent = t(el.dataset.k)); $('#notes').placeholder = t('Notes'); $('#calX').placeholder = t('across mm'); $('#calY').placeholder = t('along mm');
  $('#help').innerHTML = HELP[lang]; $('#startText').textContent = t('start_text'); $('#ro').textContent = t('read_only');
  $$('.tog[data-for]').forEach(b => b.textContent = $(b.dataset.for).hidden ? t('Show table') : t('Hide table'));
  $('#glossBody').innerHTML = glossaryHtml(lang); $('#bGloss').textContent = $('#glossBody').hidden ? t('Show') : t('Hide');
  ['#selOutcome', '#selTarget'].forEach(id => { const s = $(id), v = s.value; s.innerHTML = ''; (id === '#selOutcome' ? OUTCOMES : TARGETS).forEach(([k, lab]) => s.add(new Option(L(lab), k))); if (v) s.value = v; });
  ['#vAttr', '#vOut', '#bkMetric', '#gsView', '#gsCol'].forEach(id => { const el = $(id), v = el.value; el.innerHTML = ''; if (v) el.dataset.keep = v; });
  if (S.src) { render(); renderList(); if (S.cur) select(S.cur); markDirty(); scheduleStats(); }
}
$('#bLang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; localStorage.setItem('bw-lang', lang); applyLang(); try { $('#predFrame').contentWindow?.setLang?.(lang); } catch (e) {} };
applyLang();

/* ---------- chart titles in Statistics: hover shows the picture of the term, click jumps to it in the glossary ---------- */
const termInfo = k => { const T = TERMS.find(x => x[0] === k); if (T) return { name: L(T[1]), pic: pic(k), def: L(T[2]) };
  const i = +k.replace('stat', ''), S2 = STAT_TERMS[i]; return S2 ? { name: L(S2[0]), pic: '', def: L(S2[1]) } : null; };
const termKeys = el => el.dataset.terms.split(',').filter(k => termInfo(k));
document.addEventListener('mouseover', e => { const el = e.target.closest?.('#stats [data-terms]'); if (!el) return;
  const ks = termKeys(el); if (!ks.length) return;
  showTip(e, `<div class="ttip">${ks.map(k => { const x = termInfo(k); return `<div class="tt">${x.pic}<b>${x.name}</b><span>${x.def}</span></div>`; }).join('')}</div><div class="tthint">${lang === 'zh' ? '点击查看图例说明' : 'Click to see it in “What the terms mean”'}</div>`); });
document.addEventListener('mousemove', e => { const el = e.target.closest?.('#stats [data-terms]'); if (el) { const t = document.querySelector('.tip'); if (t && t.style.display === 'block') { const r = t.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14; if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y + r.height > innerHeight - 8) y = Math.max(8, e.clientY - r.height - 14); t.style.left = x + 'px'; t.style.top = y + 'px'; } } });
document.addEventListener('mouseout', e => { const el = e.target.closest?.('#stats [data-terms]'); if (el && !el.contains(e.relatedTarget)) hideTip(); });
document.addEventListener('click', e => { const el = e.target.closest?.('#stats [data-terms]'); if (!el || e.target.closest('select,button')) return; hideTip();
  const ks = termKeys(el); if (!ks.length) return; const g = $('#glossBody');
  if (g.hidden) { g.hidden = false; localStorage.setItem('bw-gloss', 'shown'); $('#bGloss').textContent = t('Hide'); }
  const cards = ks.map(k => g.querySelector(`.gterm[data-term="${k}"]`)).filter(Boolean); if (!cards.length) return;
  cards[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  $$('.gterm.hit').forEach(c => c.classList.remove('hit')); cards.forEach(c => { c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); }); });
