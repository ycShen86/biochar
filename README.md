# Biochar annotation & statistics

A static web tool (no build step) for annotating before/after photos of charred wood blocks and viewing live statistics.

**Privacy:** this repository contains code only. Photos and annotations stay on your computer; the page reads them in the browser and never uploads anything.

## Use

1. Open the site (GitHub Pages) in **Chrome or Edge**.
2. Click **Open folder** and choose your `Biochar_train` folder (it must contain `BEFORE/`, `AFTER/`, `auto_annotations.json`, and optionally `annotations/`).
3. Allow read/write when the browser asks. The folder is remembered; next time click **Reopen**.

Other browsers (Safari, Firefox) open the folder read-only; saves become downloads.

## Tabs

- **Review**: edit outlines, tape and cracks; enter caliper readings; merge cracks (Ctrl/⌘Z to undo). Saves automatically to `annotations/review_annotations.json` and `annotations/review_metrics.csv` (a timestamped backup goes to `annotations/backups/` on open).
- **Statistics**: recomputed live from the current annotations.
  - Size vs shrinkage, size vs crack length (linear fit with 95% band).
  - Crack direction by size (along / across / diagonal).
  - Model error (leave-one-section-out, ridge) and predicted vs measured.
  - Grain effects after size adjustment (Hedges g with bootstrap 95% CI, within-size permutation p).
  - Block table. Click any dot to jump to that block in Review.
  - **Save stats to folder** writes `analysis/results/web_blocks.csv`, `web_cracks.csv`, `web_effects.csv`, `web_models.json`.

  - **What the terms mean**: a picture glossary showing what each variable is on the block and what happens to it during charring.
- **Visualize**: each relationship side by side: real blocks at true scale on the left (size vs shrinkage, size vs cracks, crack direction, grain effects) and the matching chart on the right. Click a dot to switch section, click a block to edit it. At the bottom, **All blocks** shows every block in a section × size matrix (before, after and cracks), coloured by a chosen measure.

Grain features are computed from the before photos in a background worker and cached in `annotations/grain_features.json`.

## Scale

After-photo scale = 23.8125 mm / 438 px × caliper factor (median of caliper / photo over faces with caliper readings).

## Updating

Run `python3 tools/stamp.py` before each commit so browsers load the new files instead of cached ones. The version shown at the top right is the time of the last update.

## Prediction tab

The 3D prediction page lives in `prediction/`. It reads `site/blocks.json`, `site/model.json` and `site/tex/` from the opened folder (written by `analysis/build_all.py`), so no data is in this repository.

## Local run

```
python3 -m http.server 8000
# open http://localhost:8000/
```
