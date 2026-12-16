# Biochar 标注与统计 / Biochar annotation & statistics

A static web tool (no build step) for annotating before/after photos of charred wood blocks and viewing live statistics.

**Privacy:** this repository contains code only. Photos and annotations stay on your computer; the page reads them in the browser and never uploads anything.

## Use

1. Open the site (GitHub Pages) in **Chrome or Edge**.
2. Click **打开文件夹 / Open folder** and choose your `Biochar_train` folder (it must contain `BEFORE/`, `AFTER/`, `auto_annotations.json`, and optionally `annotations/`).
3. Allow read/write when the browser asks. The folder is remembered; next time click **重新打开 / Reopen**.

Other browsers (Safari, Firefox) open the folder read-only; saves become downloads.

## Tabs

- **标注 / Review**: edit outlines, tape and cracks; enter caliper readings; merge cracks (Ctrl/⌘Z to undo). Saves automatically to `annotations/review_annotations.json` and `annotations/review_metrics.csv` (a timestamped backup goes to `annotations/backups/` on open).
- **统计 / Statistics**: recomputed live from the current annotations.
  - Size vs shrinkage, size vs crack length (linear fit with 95% band).
  - Crack direction by size (along / across / diagonal).
  - Model error (leave-one-section-out, ridge) and predicted vs measured.
  - Grain effects after size adjustment (Hedges g with bootstrap 95% CI, within-size permutation p).
  - Block table. Click any dot to jump to that block in Review.
  - **把统计结果存到文件夹 / Save stats** writes `analysis/results/web_blocks.csv`, `web_cracks.csv`, `web_effects.csv`, `web_models.json`.

Grain features are computed from the before photos in a background worker and cached in `annotations/grain_features.json`.

## Scale

After-photo scale = 23.8125 mm / 438 px × caliper factor (median of caliper / photo over faces with caliper readings).

## Local run

```
python3 -m http.server 8000
# open http://localhost:8000/
```
