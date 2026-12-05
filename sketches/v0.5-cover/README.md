# v0.5 cover sketches — round 3 (review only)

Not product code. Branch: `sketch/v0.5-cover`. Do not merge to `main`.

## What changed in this round

Round 2 passed the composition gate with two remaining fixes:

1. **marked — pre-2020 baseline is now in the deck.** The y-axis is scaled from 0, so the mass already starts at ≈ 20,010 stars (Jan 2020) and rises gently to 37,342. Release columns **sit on the deck**, not on the floor. This is a high 高台, not a climb from zero (and not a fake flat plateau). Weekly history is still incomplete before Jan 2020; those earlier stars are the starting deck height, not invented weekly points.
2. **debug — same event encoding before and after the cut.** Each of the 44 releases is an **8px-wide** unit on a calendar time axis. The 806-day silence is **whitespace proportional to days** (~256px on this scale), not stretched post-gap blocks. Dense same-day releases pack sideways at the same width; packing does not inflate later releases.

clsx (solid left / empty right) is unchanged.

## Structures (unchanged from round 2)

| Cover | Structure | Primary ink |
|-------|-----------|-------------|
| `markedjs/marked` | **VOLUME / 高台** | Cumulative-star mass from 0 (deck already high at the pre-2020 baseline) + release-per-month columns sitting on the deck (2026 lit). |
| `lukeed/clsx` | **SPLIT / 左实右空** | Solid cumulative body only until last release; empty quiet field on the right. |
| `debug-js/debug` | **SEVERED CHAIN / 被空档切开** | Fixed-width release blocks on a time axis, cut by an 806-day void. |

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
