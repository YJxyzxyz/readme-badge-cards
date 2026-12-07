# v0.6 cover evidence — classification rules + sample gate

## Hard boundaries (implemented in `src/core/cover.ts`)

| Structure | Wins when | Must NOT |
|-----------|-----------|----------|
| **severed** | ≥6 releases AND longest *internal* gap ≥365d AND that gap ≥ trailing silence | Invent a cut from trailing quiet alone |
| **split** (transition) | Trailing silence ≥365d after last release AND **prior shipping** (`hasPriorShipping`: ≥3 releases and first→last span ≥180d) | Classify from present quiet shape alone; invent a transition from incomplete history |
| **maiden** | Young by release/history age (or low stars with young age) | Be forced by truncated/empty star history |
| **volume** | Default: still shipping / continuous; also trailing quiet **without** prior-shipping evidence | Invent a false turning point |

Incomplete / truncated / empty history: never reclassify to maiden; never invent a transition; short-cache incomplete covers (`timeout` ≠ `ok`).

## Sample gate (static frames)

| Repo | Expected | Evidence on frame |
|------|----------|-------------------|
| markedjs/marked | VOLUME | 高台 deck + columns; `NOW · last tag · absolute date`; sentence `Still shipping…`; no cut invention |
| lukeed/clsx | SPLIT · TRANSITION | 左实右空; `SHIPPED · first → last`; `LAST RELEASE · …` on cutoff; `QUIET FIELD`; sentence `Used to ship, then quiet…` |
| debug-js/debug | SEVERED | 806-day cut; both-side versions + absolute dates; `last …` look-at; sentence `Cut by silence…` |
| incomplete-history fixture | not a transition / not forced maiden | Honest incomplete label; release-led structure only |

## Lineage

Release ticks / chain, quiet gaps, and `data-rbc-lookat` mark which line to look at now. Same story as the structure — not a second poster. README SVG + OG PNG stay complete static frames.

## Files

Live renders: `live-{marked,clsx,debug}-cover(.og).{svg,png}` (generated via `scripts/regen-live-covers.mjs` into this folder after copy from `previews/v0.5-cover` paths or regen).

## Caption copy (follow-up)

Volume + trailing silence ≥365d is **not** a transition, and the sentence must not say “Still shipping”:

- fewer than 3 releases: `Last release {tag} on {date}; only N releases, too few to call it a transition.`
- 3+ releases whose first→last span is under 180d: `…; releases spanned only N days, too short to call it a transition.`
- otherwise: `Last release {tag} on {date}; no release since.`

Absolute dates in captions (`May 31, 2024`) are unbreakable wrap tokens, so the 840px debug sentence no longer splits a date across lines.
