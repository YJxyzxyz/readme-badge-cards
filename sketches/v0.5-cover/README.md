# v0.5 cover sketches — round 2 (review only)

Not product code. Branch: `sketch/v0.5-cover`. Do not merge to `main`.

## Gate feedback addressed

Round 1 failed: three recolored line-chart posters; marked’s weekly-star stroke drooped while the caption said “still shipping.”

Round 2 uses **three different structures**:

| Cover | Structure | Primary ink |
|-------|-----------|-------------|
| `markedjs/marked` | **VOLUME / 高台** | Rising **cumulative-star mass** + **release-per-month columns** (2026 columns bright). Still-shipping is in the body, not only the caption. |
| `lukeed/clsx` | **SPLIT / 左实右空** | Solid cumulative body **only until** last release; **empty quiet field** dominates the right. |
| `debug-js/debug` | **SEVERED CHAIN / 被空档切开** | Horizontal **release blocks** with a literal **806-day void** cutting the chain. Not a line chart. |

Decorative circles removed. No shared poster skeleton (no universal “title + polyline + sentence + orbs”).

## Honesty

- Star-history window: **2020-01-12 → 2026-11-29** (official `stargazers/history`). Incomplete before that — noted on annotated marked; pre-2020 debug blocks use a mid stub.
- Marked does **not** use weekly new-star velocity as the protagonist (that series dips in 2026 and fought “still shipping”).
- Absolute dates on turning-point labels only.

## Files

- Clean: `marked-cover.{svg,png}`, `clsx-cover.{svg,png}`, `debug-cover.{svg,png}`
- Annotated: `*-cover-annotated.{svg,png}` with DATA MAP
- `contact-sheet-clean.png`, `data/arcs.json`, `src/render_covers.py`

## Sentences

- marked: *Still shipping: v18.4.0 landed Nov 30, 2026 — five days before this sketch.*
- clsx: *Quiet since v2.1.1 on Apr 23, 2024 — 956 days without a release.*
- debug: *Cut by silence: 806 days with no release between 4.3.4 (Mar 17, 2022) and 4.3.5 (May 31, 2024).*

## Regenerate

```bash
python3 src/render_covers.py
# PNG via @resvg/resvg-js width 1200
```
