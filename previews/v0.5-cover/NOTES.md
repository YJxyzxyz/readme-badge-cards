# v0.5 project cover — PR preview notes

## Live product renders (this PR)

Regenerated via `layout=cover` / `cover-og` TypeScript pipeline with **complete** star history (`hist=360`, `status=ok`) on 2026-12-05 (Asia/Shanghai):

| Repo | Structure | Files |
|------|-----------|-------|
| markedjs/marked | VOLUME (高台) | `live-marked-cover.svg/.png`, `live-marked-cover-og.*` |
| lukeed/clsx | SPLIT (左实右空) | `live-clsx-cover.*` |
| debug-js/debug | SEVERED (被空档切开) | `live-debug-cover.*` |

Approved review sketches (reference): `marked-cover.*`, `clsx-cover.*`, `debug-cover.*`, annotated PNGs, `contact-sheet-clean.png`.

## Review fixes in this round

- Incomplete star history no longer freezes a blank cover in CDN (`X-RBC-Cover-Incomplete` + short TTL).
- Split still draws the last-release **cutoff + quiet field** even when star history is empty (honest incomplete label allowed; shape is required).
- Truncated/incomplete history does **not** reclassify a repo as maiden — keep release-based structure.
- Debug long absolute-date sentence wraps (bold-aware) instead of clipping the card edge.
- Share page uses the same three structure-specific keyframe sets as the landing (not one shared fade), with `prefers-reduced-motion`.

## No-login motion preview

Open locally (no Vercel auth):

```text
previews/v0.5-cover/motion-preview.html
```

Uses the regenerated `live-*-cover.svg` files and the three landing/share motion performances (Replay button included).

## Landing / share motion

- `public/index.html` hero: structure-specific CSS (volume deck rise, split left-fill, severed chain cut).
- `src/share-page.ts`: cover share stages use `data-structure` + the same keyframes; optional `structure=` query (samples mapped for marked/clsx/debug).
- README SVG + OG PNG remain complete static frames (no SMIL / CSS animation inside the card SVG).

## How to try

```text
/api/card?repo=markedjs/marked&layout=cover&theme=dark
/api/card.png?repo=lukeed/clsx&layout=cover-og&theme=dark
/share?repo=debug-js/debug&layout=cover-og&theme=dark
```


## Caption band (layout rule)

Every cover reserves a dedicated bottom **caption band** for the verifiable sentence. Axis/year/tick labels sit in a band above it and never share a baseline with the caption — at 840, OG 1200, and other sizes (`coverBottomBands`).

## Partial history timeout

If the star-history crawl times out after some pages arrive, status is `timeout` (not `ok`) and the cover is short-cached with `X-RBC-Cover-Incomplete`.

## Shape motion

Landing, share, and `motion-preview.html` inline the SVG and animate deck/columns/field/gap classes (`.rbc-deck`, `.rbc-cols`, `.rbc-field`, `.rbc-gap`). Whole-card scale/wipe is not the performance. README SVG + OG PNG stay static frames.
