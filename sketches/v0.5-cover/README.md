# v0.5 cover sketches — project arc marks

Review samples only. **Not** implemented in the product repo. No PR, merge, or tag.

## Idea

The next-phase main deliverable is a **project cover**: a unique visual mark whose protagonist is that repository’s own **arc shape** (not a stats dashboard, not Wrapped-with-different-numbers).

Primary stroke = **9-week smoothed weekly new stars** from GitHub’s official `stargazers/history` API (2020-01-12 → 2026-11-29).  
Annotations = real releases / gaps / milestones.  
One verifiable sentence per cover.

**Honesty note:** star-history for these repos only goes back to Jan 2020. Older lifetime stars exist but are outside this series (called out on annotated marked).

## The three repos

| File stem | Repo | Why this shape |
|-----------|------|----------------|
| `marked-cover` | `markedjs/marked` | Mid/large, dense releases, **high sustained plateau** of weekly stars (~2.4k–2.8k new/year 2020–2025), still shipping (`v18.4.0` on 2026-11-30). |
| `clsx-cover` | `lukeed/clsx` | Smaller utility: **climb → crest → quiet shelf**. Last release `v2.1.1` on 2024-04-23 (956 days quiet). Commit activity last 52 weeks = **0**. |
| `debug-cover` | `debug-js/debug` | **Quiet / quietly maintained** pick (see below). Long **descending** slope; 806-day release gap (4.3.4 → 4.3.5). |

### Why `debug-js/debug` as the quiet repo

- Mid-size public library (~11.5k★) — not linux/react, not a toy hello-world.
- Shape is visibly different from the other two: year-by-year decay in new stars (**890 in 2020 → 130 in 2026**), sparse late releases, long quiet gap.
- Contrast: marked stays high; clsx crests then shelves after a hard last-release cutoff; debug **slides down** into calm over many years.
- Alternatives considered: `moment/moment` (maintenance-mode famous, but larger ★ and sparse GitHub Releases metadata), `jashkenas/underscore` (quiet but weaker release evidence on the Releases API).

## Files

Clean covers (share/OG composition: shape + one sentence):

- `marked-cover.svg` / `marked-cover.png`
- `clsx-cover.svg` / `clsx-cover.png`
- `debug-cover.svg` / `debug-cover.png`

Annotated (DATA MAP callouts):

- `marked-cover-annotated.svg` / `marked-cover-annotated.png`
- `clsx-cover-annotated.svg` / `clsx-cover-annotated.png`
- `debug-cover-annotated.svg` / `debug-cover-annotated.png`

Source data & renderer:

- `data/arcs.json` — fetched public meta, releases, weekly history
- `src/render_covers.py` — regenerates SVGs from that JSON

## Data → ink mapping

### markedjs/marked
- **Filled cyan ribbon** = smoothed weekly new stars (stays high 2020–2025; soft 2026 taper is real).
- **Violet baseline ticks** = GitHub Releases (191 from `v0.3.7` 2017-12-01 through `v18.4.0` 2026-11-30; ticks in-window only).
- **Pink dot** = latest release `v18.4.0` (2026-11-30).
- **Amber mark (annotated)** ≈ crossed 30k stars in-window (week of 2023-10-29; cumulative reconstructed from history + current star count).
- Sentence: *Still shipping: v18.4.0 landed Nov 30, 2026 — five days before this sketch.*

### lukeed/clsx
- **Orange stroke** = smoothed weekly new stars.
- **Yellow crest** ≈ peak smoothed inflow (~Jan 2024); 2023 was the peak year (2,315 new stars).
- **Shaded quiet field** = calendar span after last release `v2.1.1` (2024-04-23).
- **Baseline ticks** = all 12 Releases (`v1.0.1` → `v2.1.1`).
- Sentence: *Quiet since v2.1.1 on Apr 23, 2024 — 956 days without a release.*

### debug-js/debug
- **Green stroke** = smoothed weekly new stars (descending).
- **Dashed band** = no release from `4.3.4` (2022-03-17) to `4.3.5` (2024-05-31) — **806 days**.
- **Dot** = last release `4.4.3` (2025-09-13).
- **Amber mark (annotated)** ≈ crossed 10k stars (week of 2022-07-31).
- Sentence: *Quietly maintained: new stars fell from 890 in 2020 to 130 in 2026.*

## Gate check (“recognizable without text”)

**Pass, with the compositional chrome doing real work.**

Without reading words, the three silhouettes still differ:

1. **marked** — filled high plateau ribbon (area), cyan, busy tick texture underneath.
2. **clsx** — single orange climb with a **shaded right-hand quiet field** after the crest.
3. **debug** — green long descent with a **dashed mid-timeline gap band**.

If you stripped fill/field/gap and only compared raw line wiggles, marked’s 2026 taper and debug’s descent would be closer — so the arc-specific layout (not just recoloring one template) is load-bearing, which matches the locked concept.

## Regenerate

```bash
python3 src/render_covers.py
# then resvg via the project’s @resvg/resvg-js, width 1200
```

Fetched with `GH_TOKEN` against public GitHub API on 2026-12-05 (Asia/Shanghai).
