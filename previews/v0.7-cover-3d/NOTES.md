# v0.7 cover 3D — sample gate (review-only sketch, not a product PR)

Stacked on PR #8 (`feat/v0.6-cover-evidence` @ `2e7efb6`): v0.6 classification + evidence carry over unchanged.
Data: live snapshots in `data/*.json` (taken 2026-12-07 UTC+8); every frame renders with `now = snapshotAt`, so it is reproducible.

## Pipeline (one mesh, one camera)

1. `src/core/cover-mesh.ts` — pure, no deps. Builds a real 3D terrain per repo from the same `CoverArc`:
   x = calendar time (0…100), z = deck depth (−18…0, camera at +z), y = height from star mass.
   Releases are box solids standing on the deck. The structure is **never re-decided** here.
   - volume: rising growth deck + monthly release columns (current year lit); the front face is full-height vertical year segments over a thin baseline foot (see Year segments).
   - split: plateau up to the last release; its right end is a solid cliff in the last shipping year's colour; the quiet field is a separate slab sunk below it, sloping away toward now. Quiet years on the field use the field grey.
   - severed: two land masses; no ground or year segment spans the cut; a dark canyon floor far below. Same-width release units on a calendar axis (`placeReleaseXs`, day-proportional gaps, packing never eats later quiet). Canyon walls take the colour of the year that meets the cut.
   - maiden: a short ridge that reaches only ~55% of the axis (same zoom as everyone else); no year segments (short window).
2. Fixed perspective camera `COVER_CAMERA` (eye 70,46,96 → target 50,0,−9, fov 30°, three.js `lookAt` convention).
3. Back-face culling → Lambert shading per face (ambient 0.38 + 0.62·max(0, n·L), light from upper-left-front) → painter's sort far→near → SVG polygons (`src/core/cover-3d-render.ts`). Uniform zoom from a canonical world box, so every repo is the same camera **and** the same zoom.
4. Evidence labels are projected from world anchors into reserved rows: NOW / LAST RELEASE / N-DAY CUT sit in a label row above all geometry with a dashed look-at leader; gap edge dates go in axis rows (staggered); the caption band is untouched.
5. Landing/share prototype (`scene-preview.html`, `scene.js`): three.js fed the SAME `buildCoverMesh` faces and camera. Face colors are baked with the still's `faceFill` + `wallDepthShade` as vertex colors on a `MeshBasicMaterial`, so the rest pose matches the SVG still exactly (orbit looks painted — that is intentional). Limited orbit (±26° azimuth), no zoom/pan. Motion: plateau rises, columns grow from their own bases, field sinks, canyon splits apart, ridge emerges. Progress 1 = the README frame. `prefers-reduced-motion` or no WebGL → the static still (`chooseCoverSceneMode`).

## Gate checklist

| Repo | Shape (no text needed) | Evidence on the still |
|------|------------------------|-----------------------|
| markedjs/marked — volume | wide raised mesa whose deck rises with window star mass; the front is full-height vertical year bands (colour = release count) over a thin 20,068★ baseline foot; a forest of columns, 2026 lit; deck-top quarter ticks; side face darkens toward the back and bottom | `NOW · v18.4.0 · Nov 30, 2026` above the geometry (GIT-2's overlap fixed), `BASELINE · 20,068★ before Jan 19, 2020` in the thin foot, year labels such as `2020 · 14` and `2023 · 41` centred under each visible segment (including the partial 2020); no cliff, no field, no cut |
| lukeed/clsx — split (transition) | orange plateau of solid full-height year bands rising to a 2024 cliff (2021 is quiet grey — no releases that year), then a grey field sunk below it; 2025–2026 merge visually with the field | `LAST RELEASE · v2.1.1 · Apr 23, 2024` + leader to the lit column, `SHIPPED · v1.0.1 → v2.1.1` on the plateau face, `QUIET FIELD · 958 DAYS · NO RELEASE` in the empty air over the sunk field |
| debug-js/debug — severed | two green blocks with a chasm and a dark floor between them; full-height year bands on both masses, nothing spanning the gap; the 2022 and 2024 walls at the cut are different colours | `806-DAY CUT`, `NO RELEASE` in the chasm, `4.3.4 · Mar 17, 2022` / `4.3.5 · May 31, 2024` on the row above the years, `YYYY · N` year labels on the shared axis row (including quiet `2019 · 0`), `NOW · last 4.4.3 · Sep 13, 2025` |
| maiden fixture | short low ridge on the left half | `NOW · v0.2.0 · Nov 10, 2026` |
| incomplete fixtures | flat plain base (no invented year segments), labelled `STAR HISTORY INCOMPLETE · deck drawn flat`; no field, no chasm | sparse one-dump repo stays volume and now says `Last release v0.1.1 on Mar 4, 2021; only 2 releases, too few to call it a transition.` (same wording as #8; no invented transition) |

## Size / budget

- README/OG still: ~2–7 ms per render server-side after a cold first (~26 ms), SVG 37–109 KB (marked 109.0 KB, clsx 69.5 KB, debug 37.7 KB). No new runtime deps.
- three.js is in `src/scene/` only. A test checks that no other `src/` file imports `three`. Action bundle 118,586 → 118,883 B (+297 B, only the sentence fix).
- Prototype scene bundle `scene.js`: 585 KB min / 152 KB gzip (three core + OrbitControls + CSS2D + cover-mesh). It's for landing/share only, lazy-loaded in a product version.

## Frames

Stills: `live-{marked,clsx,debug}-cover(.og).{svg,png}`, `fixture-*-cover.{svg,png}`.
Scene (headless Chrome + SwiftShader WebGL): `scene-frames/*-t0xx.png` (mid-animation), `*-t100.png` (rest camera = README still), `*-az-orbit.png` (orbited), `marked-scene-vs-still.png`, `clsx-reduced-motion.png` and `debug-no-webgl.png` (fallback to the still).

Regenerate: `npx tsx scripts/snapshot-cover-data.mjs` (needs GH_TOKEN) → `npx tsx scripts/render-3d-samples.mjs` → `npx tsx scripts/build-scene-preview.mjs`.

## Follow-up (stacked on #8 @ 14dc62b)

- **Caption wording** (same as #8): volume + trailing silence is not "Still shipping". Variants: "only N releases, too few…", "releases spanned only N days, too short…", or "no release since."
- **Unbreakable dates**: "May 31, 2024" stays on one wrap line (840px debug caption).
- **Year labels** sit at the horizontal centre of each visible year segment's front-bottom edge, projected through COVER_CAMERA (partial years like marked's 2020 are centred on the visible part). The label is `YYYY · N` (N = releases that year, and may be 0). If that is wider than the projected segment minus 4px padding on each side, fall back to `YYYY`. If the year alone still does not fit, skip the label. A test asserts the SVG x matches the projected segment centre within 2px. **Severed uses the same lower axis row** as the other structures (y≈363 on the 840px still). Cut-edge dates stay on the row above it (y≈328) so they do not collide with the years, the `NO RELEASE` chasm label, or the two-line caption. On the 840px still most debug years fall back to `YYYY` (the count form is too wide); 2016 (short first year) and 2022 (the left cut wall, only ~March of that year is visible) are skipped as too narrow. The OG frame can show `YYYY · N` for the years that fit, including quiet `2019 · 0`.
- **marked growth**: star growth is expressed only by the deck-top rise (window star mass, 20,068★ → current), above a thin baseline foot. The front face does not encode stars with thickness. See below.
- **Scene labels**: CSS2D overlays from the same anchors as the still, reprojected every frame, so NOW / LAST RELEASE / CUT / versions+dates / years follow the terrain when you orbit. Rest pose uses the same mesh + camera; year labels in the still stay in the 2D axis band (caption-band rule) under the segment centres, and the scene hangs the same `YYYY · N` strings from those front-bottom anchors, offset slightly below the slab so they do not sit on the baseline foot. Severed now draws year labels on that same row, with cut-edge dates kept on the row above.

## Year segments (informational base, not decoration)

The plain slab front is split **vertically** by calendar year (`src/core/cover-strata.ts`). x is already time, so there are no wedding-cake steps and no horizontal stacking.

- Each year is a **full-height solid band** from the deck top down to the top of a thin baseline foot (`BASELINE_BAND = 3.25` world units) that runs the full width of the mass and still carries the `BASELINE · 20,068★ …` label. Segments have no gaps or floating parts.
- **Height / stars:** the deck-top rise is the only star-growth encoding. Front-face thickness is not used.
- **Segment colour = release count** on a stepped luminance scale within each structure's deck palette. Unique positive counts in the window are sorted and mapped evenly from a lifted dark mix of the deck colour to a light mix (`shippingFill`). The dark end is raised so the fewest-release year still reads against the near-black card background (it was disappearing into `#0b1220` on marked). Adjacent different counts differ by at least one clear luminance step (tested, ΔY ≥ 22). Years with the same count share a colour and are separated only by a thin vertical seam. The axis label `YYYY · N` is what names the count; there is no separate swatch legend.
- **0 releases** use a uniform quiet grey (`#57534e`, the same family as clsx's quiet field), not the dark end of the shipping scale.
- clsx: the plateau carries years through 2024 (the cliff); 2021 is quiet grey (no releases that year). 2025–2026 sit on the sunk field in the same quiet grey, so they merge visually with the field.
- debug: the same year mapping on both masses, clipped so nothing spans the gap. The left canyon wall is 2022 (1 release, dark); the right wall is 2024 (4 releases, mid) — distinguishable. 2019 (0 releases) is quiet grey on the left mass.
- Incomplete / untrustworthy history: a plain unsegmented base, no invented years.
- Side faces keep a depth gradient (darker toward the back and the bottom) from z-split caps + `wallDepthShade`. Front faces skip the y-gradient so year colours stay comparable.
- Deck tops keep faint projected quarter ticks, with a stronger line at each Jan 1.
- The three.js scene uses the same baked fills (vertex colors) so the still is the exact rest pose.
