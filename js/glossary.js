// Picture glossary: what each statistics term means on a block, before and after charring.
// Small hand-drawn SVG schematics (not data). Crack-direction colours match the charts (blue along, orange across, aqua oblique).
import { COL } from './charts.js?v=20261216145734';
const WOOD = '#ead9bd', WOODL = '#c9ab7c', CHAR = '#4a4340', INK = '#191919', MUT = '#8a8f96', CRK = '#ffd43b', HI = '#c2410c';
const svg = (inner, w = 150, h = 120) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-hidden="true">${inner}</svg>`;
const defs = `<defs><marker id="ga" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${INK}"/></marker></defs>`;
const grainLines = (x, y, w, h, n = 7, tilt = 0, col = WOODL) => Array.from({ length: n }, (_, i) => { const gx = x + (i + 0.5)*w/n; return `<line x1="${gx - tilt}" y1="${y + 3}" x2="${gx + tilt}" y2="${y + h - 3}" stroke="${col}" stroke-width="1"/>`; }).join('');
const before = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${MUT}" stroke-dasharray="4 3"/>`;
const after = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${CHAR}" rx="1.5"/>${grainLines(x, y, w, h, 6, 0, '#6b625c')}`;
const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1.2" marker-start="url(#ga)" marker-end="url(#ga)"/>`;
const label = (x, y, s, anchor = 'middle', col = INK) => `<text x="${x}" y="${y}" font-size="10" fill="${col}" text-anchor="${anchor}">${s}</text>`;
const grainArrow = (x, y1, y2) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${MUT}" stroke-width="1" marker-end="url(#ga)"/>${label(x + 4, y1 + 2, 'grain', 'start', MUT)}`;

const PICS = {
  shrink_across: () => svg(defs + before(25, 15, 100, 80) + after(38, 19, 74, 72) + arrow(25, 104, 125, 104) + arrow(38, 112, 112, 112).replace(/stroke="#191919"/g, `stroke="${HI}"`) + grainArrow(138, 20, 90)),
  shrink_along: () => svg(defs + before(35, 10, 70, 100) + after(40, 18, 60, 86) + arrow(20, 10, 20, 110) + arrow(28, 18, 28, 104).replace(/stroke="#191919"/g, `stroke="${HI}"`) + grainArrow(120, 20, 90)),
  shrink_area: () => svg(defs + `<rect x="30" y="12" width="90" height="96" fill="${WOOD}"/>` + after(42, 20, 66, 80) + before(30, 12, 90, 96) + label(75, 117, 'area lost = tan ring', 'middle', MUT)),
  shear: () => svg(defs + before(35, 15, 80, 90) + `<path d="M43 22 L113 18 L107 100 L37 104 Z" fill="${CHAR}"/>` + `<path d="M43 40 A18 18 0 0 0 58 23" fill="none" stroke="${CRK}" stroke-width="1.5"/>` + label(64, 46, 'θ', 'start', '#fff')),
  bow: () => svg(defs + before(35, 12, 80, 96) + `<path d="M42 18 Q60 60 42 102 L108 102 Q126 60 108 18 Z" fill="${CHAR}"/>` + `<line x1="42" y1="18" x2="42" y2="102" stroke="${CRK}" stroke-dasharray="3 2"/>` + arrow(42, 60, 51, 60) + label(56, 63, 'bow', 'start', '#fff')),
  cracks: () => svg(defs + after(35, 12, 80, 96) + `<path d="M50 20 L54 45 L52 70" stroke="${CRK}" stroke-width="2" fill="none"/><path d="M80 40 L83 60 L80 90" stroke="${CRK}" stroke-width="2" fill="none"/><path d="M98 75 L104 100" stroke="${CRK}" stroke-width="2" fill="none"/>` + label(75, 118, '3 cracks · Σ length', 'middle', MUT)),
  direction: () => svg(defs + after(35, 12, 80, 96) + `<path d="M55 20 L56 70" stroke="${COL[0]}" stroke-width="2.5"/><path d="M45 85 L105 88" stroke="${COL[1]}" stroke-width="2.5"/><path d="M75 30 L102 60" stroke="${COL[2]}" stroke-width="2.5"/>` + grainArrow(128, 20, 90)),
  density: () => svg(defs + after(35, 12, 80, 96) + `<path d="M50 20 L54 45 L52 70" stroke="${CRK}" stroke-width="2" fill="none"/><path d="M80 40 L83 60 L80 90" stroke="${CRK}" stroke-width="2" fill="none"/>` + label(75, 118, 'mm of crack ÷ cm² of face', 'middle', MUT)),
  edge: () => svg(defs + after(35, 12, 80, 96) + `<path d="M35 60 L55 58 L70 64" stroke="${CRK}" stroke-width="2.2" fill="none"/><circle cx="35" cy="60" r="3.5" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M85 35 L90 55" stroke="${MUT}" stroke-width="2" fill="none"/>` + label(75, 118, 'starts ≤ 2 mm from the edge', 'middle', MUT)),
  tortuosity: () => svg(defs + after(30, 22, 90, 76) + `<path d="M40 60 C50 40 58 80 68 58 S86 40 96 62 S108 70 112 58" stroke="${CRK}" stroke-width="2" fill="none"/><line x1="40" y1="60" x2="112" y2="58" stroke="#fff" stroke-dasharray="3 3"/>` + label(75, 14, 'crack length ÷ straight chord', 'middle', MUT)),
  ring_density: () => svg(defs + `<rect x="30" y="12" width="90" height="96" fill="${WOOD}"/>` + Array.from({ length: 7 }, (_, i) => `<rect x="${33 + i*12.5}" y="12" width="5" height="96" fill="${WOODL}"/>`).join('') + arrow(33, 114, 70.5, 114) + label(52, 107, '1 cm', 'middle', INK)),
  fibre: () => svg(defs + `<rect x="30" y="12" width="90" height="96" fill="${WOOD}"/>` + grainLines(30, 12, 90, 96, 9, 8, '#a98455') + `<line x1="75" y1="15" x2="75" y2="105" stroke="${MUT}" stroke-dasharray="3 2"/><path d="M75 40 A22 22 0 0 1 81 41" stroke="${HI}" fill="none" stroke-width="1.5"/>` + label(86, 36, 'slope', 'start', INK)),
  band_tilt: () => svg(defs + `<rect x="30" y="12" width="90" height="96" fill="${WOOD}"/><clipPath id="bc"><rect x="30" y="12" width="90" height="96"/></clipPath><g clip-path="url(#bc)">` + Array.from({ length: 6 }, (_, i) => `<line x1="${22 + i*18}" y1="8" x2="${42 + i*18}" y2="112" stroke="${WOODL}" stroke-width="5"/>`).join('') + '</g>' + label(75, 119, 'bands lean (≥ 8°)', 'middle', MUT)),
  band_curve: () => svg(defs + `<rect x="30" y="12" width="90" height="96" fill="${WOOD}"/><clipPath id="bd"><rect x="30" y="12" width="90" height="96"/></clipPath><g clip-path="url(#bd)">` + Array.from({ length: 6 }, (_, i) => `<path d="M${28 + i*18} 8 Q${58 + i*18} 60 ${28 + i*18} 112" stroke="${WOODL}" stroke-width="5" fill="none"/>`).join('') + '</g>' + label(75, 119, 'bands bend (spread ≥ 15°)', 'middle', MUT)),
  size: () => svg(defs + [1.5, 2.5, 3.5, 4.5, 5.5].map((s, i) => { const h = s*16, x = 8 + i*28; return `<rect x="${x}" y="${100 - h*0.85}" width="22" height="${h*0.85}" fill="${WOOD}" stroke="${WOODL}"/>` + label(x + 11, 113, s + '″', 'middle', MUT); }).join(''), 150, 120),
};

// [pic, title, what it is on the block, what happens during charring]
export const TERMS = [
  ['size', ['Block size', '木块尺寸'], ['Length of the block along the grain: 1.5″ to 6.5″. The across-grain width (3.5″) and thickness are the same for every block.', '木块顺纹方向的长度，从 1.5″ 到 6.5″。每块的横纹宽度（3.5″）和厚度都一样。'], ['Bigger blocks heat less evenly, so the inside and outside shrink at different times.', '木块越大，受热越不均匀，里外收缩的时间不同步。']],
  ['shrink_across', ['Across-grain shrinkage', '横纹收缩'], ['How much the width across the grain got smaller: 1 − after width ÷ 88.9 mm.', '横纹方向的宽度缩小了多少：1 − 烧后宽度 ÷ 88.9 mm。'], ['Cell walls lose water and volatiles and collapse sideways. Wood always shrinks most across the grain.', '细胞壁失去水分和挥发物后横向塌缩。木材在横纹方向收缩最大。']],
  ['shrink_along', ['Along-grain shrinkage', '顺纹收缩'], ['How much the length along the grain got smaller: 1 − after length ÷ original length.', '顺纹方向的长度缩小了多少：1 − 烧后长度 ÷ 原长。'], ['Long cellulose fibres resist shortening, so this is usually smaller than across-grain shrinkage.', '纤维素长链抵抗缩短，所以顺纹收缩通常比横纹小。']],
  ['shrink_area', ['Area shrinkage', '面积收缩'], ['Face area lost: 1 − after area ÷ before area (combines both directions).', '表面积损失：1 − 烧后面积 ÷ 烧前面积（两个方向合在一起）。'], ['Overall mass and volume loss as wood turns to char.', '木材变成炭时整体质量和体积的损失。']],
  ['shear', ['Shear angle', '剪切角'], ['How far the corners are from square after charring (the face becomes a parallelogram).', '烧后四个角偏离直角的程度（表面变成平行四边形）。'], ['Uneven shrinkage on the two diagonals, often from slanted fibres or rings.', '两条对角线方向收缩不均，常因纤维或年轮倾斜。']],
  ['bow', ['Bow', '侧弯'], ['Largest gap between a long edge and a straight line (mm).', '长边偏离直线的最大距离（mm）。'], ['One side shrinks more than the other, so the edge curves.', '一侧比另一侧收缩得多，边就弯了。']],
  ['cracks', ['Cracks (count) and total crack length', '裂纹条数与总长'], ['Drawn crack pieces are merged into whole cracks (gap ≤ 2 mm, angle ≤ 30°); length is summed in mm.', '画的裂纹段合并成完整裂纹（间隙 ≤ 2 mm、角度 ≤ 30°），长度按 mm 加总。'], ['Shrinkage stress exceeds what the char can hold, so it splits.', '收缩应力超过炭能承受的程度，于是开裂。']],
  ['direction', ['Crack direction', '裂纹方向'], ['Angle of each crack to the grain: along < 30°, across > 60°, oblique in between.', '每条裂纹与纹理的夹角：小于 30° 为沿纹，大于 60° 为横纹，中间为斜向。'], ['Along-grain splits open between fibres; across-grain cracks break the fibres.', '沿纹裂纹在纤维之间裂开；横纹裂纹则把纤维拉断。']],
  ['density', ['Crack density', '裂纹密度'], ['Total crack length per cm² of the after face, so big and small blocks compare fairly.', '每平方厘米烧后表面上的裂纹总长，让大小木块可以公平比较。'], ['How intensely the face cracked, independent of block size.', '表面开裂的强度，和木块大小无关。']],
  ['edge', ['Share of cracks from an edge', '从边缘开始的裂纹占比'], ['Fraction of cracks whose end lies within 2 mm of the outline.', '端点离轮廓 2 mm 以内的裂纹所占的比例。'], ['Edges dry and shrink first, so cracks often start there.', '边缘先干、先收缩，裂纹常从这里开始。']],
  ['tortuosity', ['Crack tortuosity', '裂纹曲折度'], ['Crack length ÷ straight distance between its ends (1 = straight).', '裂纹长度 ÷ 两端直线距离（1 表示笔直）。'], ['Cracks that follow wavy grain or rings are more winding.', '沿着弯曲纹理或年轮走的裂纹更曲折。']],
  ['ring_density', ['Ring density', '年轮密度'], ['Coarse ring bands per cm on the before photo (dense ≥ 2.35 /cm).', '烧前照片上每厘米的粗年轮带数（≥ 2.35 /cm 算密）。'], ['Latewood and earlywood shrink differently; more bands means more internal boundaries.', '晚材和早材收缩不同；年轮带越多，内部界面越多。']],
  ['fibre', ['Fibre slope', '纤维斜度'], ['Average angle of the fine fibre texture to the block axis (slanted ≥ 4°).', '细纤维纹理与木块轴线的平均夹角（≥ 4° 算斜）。'], ['Slanted fibres turn along-grain shrinkage into sideways shear.', '纤维倾斜会把顺纹收缩变成侧向剪切。']],
  ['band_tilt', ['Ring bands slanted', '年轮带倾斜'], ['Mean tilt of the ring bands on the face (≥ 8° and not curved).', '表面年轮带的平均倾角（≥ 8° 且不弯曲）。'], ['Rings meet the face at an angle, so shrinkage pulls diagonally.', '年轮斜着穿过表面，收缩会斜向拉扯。']],
  ['band_curve', ['Ring bands curved', '年轮带弯曲'], ['Spread of band angles across the face (curved ≥ 15°).', '表面各处年轮带角度的离散程度（≥ 15° 算弯曲）。'], ['Curved rings (near the pith) shrink unevenly and tend to check.', '弯曲的年轮（靠近髓心）收缩不均，容易开裂。']],
];
export const STAT_TERMS = [
  [['Hedges g', 'Hedges g'], ['Difference between two groups in standard deviations, after removing the size effect. |g| ≈ 0.2 small, 0.5 medium, 0.8 large. The bar is the 95% bootstrap interval.', '两组之间相差几个标准差（已扣除尺寸影响）。|g| 约 0.2 为小、0.5 为中、0.8 为大。横线是 95% bootstrap 区间。']],
  [['p (permutation)', 'p（置换检验）'], ['How often shuffling the group labels within each size gives an effect this large. Small p means unlikely to be chance.', '在每个尺寸内部随机打乱分组时，出现这么大效应的频率。p 越小越不像偶然。']],
  [['LOSO MAE', 'LOSO MAE'], ['Leave one section (A–F) out: fit on five sections, predict the sixth, average the absolute error. Compared with guessing the mean.', '留出一个段（A–F）：用另外五段拟合、预测这一段，取绝对误差的平均。再和“猜平均值”比较。']],
  [['95% CI and R²', '95% CI 与 R²'], ['Range that likely holds the true slope; R² is the share of the variation explained by size.', '真实斜率大概率所在的范围；R² 是尺寸能解释的变异比例。']],
];
export function glossaryHtml(lang) {
  const L = p => p[lang === 'zh' ? 1 : 0], hd = lang === 'zh' ? ['在木块上', '炭化过程中'] : ['On the block', 'During charring'];
  return `<div class="gl">${TERMS.map(([k, n, on, ch]) => `<div class="gterm" data-term="${k}">${PICS[k]()}<h4>${L(n)}</h4><p><b>${hd[0]}:</b> ${L(on)}</p><p><b>${hd[1]}:</b> ${L(ch)}</p></div>`).join('')}</div>` +
    `<div class="gl stat">${STAT_TERMS.map(([n, d], i) => `<div class="gterm" data-term="stat${i}"><h4>${L(n)}</h4><p>${L(d)}</p></div>`).join('')}</div>`;
}
export const pic = k => PICS[k]?.() || '';
// tiny icons for the two states of each grain attribute (Grain space group cards)
export function miniIcon(key, on) {
  const bg = `<rect x="1" y="1" width="34" height="34" rx="3" fill="${WOOD}" stroke="${WOODL}"/>`, clip = id => `<clipPath id="${id}"><rect x="1" y="1" width="34" height="34" rx="3"/></clipPath>`;
  let g = '';
  if (key === 'density') { const n = on ? 7 : 3; for (let i = 0; i < n; i++) g += `<rect x="${3 + i*32/n}" y="1" width="${on ? 2.2 : 3}" height="34" fill="#a98455"/>`; }
  else if (key === 'fibre') { for (let i = 0; i < 6; i++) { const x = 5 + i*5.2, d = on ? 5 : 0; g += `<line x1="${x - d}" y1="2" x2="${x + d}" y2="34" stroke="#a98455" stroke-width="1"/>`; } }
  else if (key === 'band_tilt') { for (let i = -1; i < 5; i++) { const x = 4 + i*8, d = on ? 9 : 0; g += `<line x1="${x - d}" y1="0" x2="${x + d}" y2="36" stroke="#a98455" stroke-width="3"/>`; } }
  else if (key === 'band_spread') { for (let i = 0; i < 4; i++) { const x = 5 + i*8; g += on ? `<path d="M${x} 0 Q${x + 9} 18 ${x} 36" stroke="#a98455" stroke-width="3" fill="none"/>` : `<line x1="${x + 3}" y1="0" x2="${x + 3}" y2="36" stroke="#a98455" stroke-width="3"/>`; } }
  const id = 'mi' + key + (on ? 1 : 0) + Math.random().toString(36).slice(2, 7);
  return `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true"><defs>${clip(id)}</defs>${bg}<g clip-path="url(#${id})">${g}</g></svg>`;
}
