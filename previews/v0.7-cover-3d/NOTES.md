# v0.7 cover 3D — sample gate (review-only sketch, not a product PR)

Stacked on PR #8 (`feat/v0.6-cover-evidence` @ `2e7efb6`): v0.6 classification + evidence carry over unchanged.
Data: live snapshots in `data/*.json` (taken 2026-12-07 UTC+8); every frame renders with `now = snapshotAt`, so it is reproducible.

## Pipeline (one mesh, one camera)

1. `src/core/cover-mesh.ts` — pure, no deps. Builds a real 3D terrain per repo from the same `CoverArc`:
   x = calendar time (0…100), z = deck depth (−18…0, camera at +z), y = height from star mass.
   Releases are box solids standing on the deck. The structure is **never re-decided** here.
   - volume: wedding-cake annual sediment (see Strata) with monthly release columns; current year lit. Deck top is the top of the stack.
   - split: plateau up to the last release; its right end is a cliff showing the shipping stack; the quiet field is a separate slab sunk below it, sloping away toward now, with the later years refit as thin layers.
   - severed: two land masses; no ground or stratum spans the cut; a dark canyon floor far below. Same-width release units on a calendar axis (`placeReleaseXs`, day-proportional gaps, packing never eats later quiet). Canyon walls show the stack interrupted at the break year.
   - maiden: a short ridge that reaches only ~55% of the axis (same zoom as everyone else); no yearly layers (short window).
2. Fixed perspective camera `COVER_CAMERA` (eye 70,46,96 → target 50,0,−9, fov 30°, three.js `lookAt` convention).
3. Back-face culling → Lambert shading per face (ambient 0.38 + 0.62·max(0, n·L), light from upper-left-front) → painter's sort far→near → SVG polygons (`src/core/cover-3d-render.ts`). Uniform zoom from a canonical world box, so every repo is the same camera **and** the same zoom.
4. Evidence labels are projected from world anchors into reserved rows: NOW / LAST RELEASE / N-DAY CUT sit in a label row above all geometry with a dashed look-at leader; gap edge dates go in axis rows (staggered); the caption band is untouched.
5. Landing/share prototype (`scene-preview.html`, `scene.js`): three.js fed the SAME `buildCoverMesh` faces and camera. Face colors are baked with the still's `faceFill` + `wallDepthShade` as vertex colors on a `MeshBasicMaterial`, so the rest pose matches the SVG still exactly (orbit looks painted — that is intentional). Limited orbit (±26° azimuth), no zoom/pan. Motion: plateau rises, columns grow from their own bases, field sinks, canyon splits apart, ridge emerges. Progress 1 = the README frame. `prefers-reduced-motion` or no WebGL → the static still (`chooseCoverSceneMode`).

## Gate checklist

| Repo | Shape (no text needed) | Evidence on the still |
|------|------------------------|-----------------------|
| markedjs/marked — volume | wide raised mesa of annual layers (thick 20,068★ baseline at the bottom, yearly bands stacked by stars gained, wedding-cake steps at each Jan 1), a forest of columns; the 2026 columns are lit; deck-top quarter ticks; side face darkens toward the back and bottom | `NOW · v18.4.0 · Nov 30, 2026` above the geometry (GIT-2's overlap fixed), `BASELINE · 20,068★ before Jan 19, 2020` in the bottom layer, years 2021–2026 in the caption band on the layer boundaries; no cliff, no field, no cut |
| lukeed/clsx — split (transition) | orange plateau of shipping-year layers rising to a cliff (2024 is the last plateau year), then a grey field sunk below it whose quiet years read as thin bands | `LAST RELEASE · v2.1.1 · Apr 23, 2024` + leader to the lit column, `SHIPPED · v1.0.1 → v2.1.1` on the plateau face, `QUIET FIELD · 958 DAYS · NO RELEASE` in the empty air over the sunk field |
| debug-js/debug — severed | two green blocks with a chasm and a dark floor between them; the same annual stack on both masses, interrupted at the canyon so no layer spans the gap | `806-DAY CUT`, `NO RELEASE` in the chasm, `4.3.4 · Mar 17, 2022` / `4.3.5 · May 31, 2024` on either wall, `NOW · last 4.4.3 · Sep 13, 2025` |
| maiden fixture | short low ridge on the left half | `NOW · v0.2.0 · Nov 10, 2026` |
| incomplete fixtures | flat plain baseline (no invented yearly layers), labelled `STAR HISTORY INCOMPLETE · deck drawn flat`; no field, no chasm | sparse one-dump repo stays volume and now says `Last release v0.1.1 on Mar 4, 2021; only 2 releases, too few to call it a transition.` (same wording as #8; no invented transition) |

## Size / budget

- README/OG still: ~4–7 ms per render server-side after a cold first (~27 ms), SVG 60–93 KB (marked 92.6 KB, clsx 62.0 KB, debug 60.2 KB). No new runtime deps.
- three.js is in `src/scene/` only. A test checks that no other `src/` file imports `three`. Action bundle 118,586 → 118,883 B (+297 B, only the sentence fix).
- Prototype scene bundle `scene.js`: 580 KB min / 150 KB gzip (three core + OrbitControls + CSS2D + cover-mesh). It's for landing/share only, lazy-loaded in a product version.

## Frames

Stills: `live-{marked,clsx,debug}-cover(.og).{svg,png}`, `fixture-*-cover.{svg,png}`.
Scene (headless Chrome + SwiftShader WebGL): `scene-frames/*-t0xx.png` (mid-animation), `*-t100.png` (rest camera = README still), `*-az-orbit.png` (orbited), `marked-scene-vs-still.png`, `clsx-reduced-motion.png` and `debug-no-webgl.png` (fallback to the still).

Regenerate: `npx tsx scripts/snapshot-cover-data.mjs` (needs GH_TOKEN) → `npx tsx scripts/render-3d-samples.mjs` → `npx tsx scripts/build-scene-preview.mjs`.

## Follow-up (stacked on #8 @ 14dc62b)

- **Caption wording** (same as #8): volume + trailing silence is not "Still shipping". Variants: "only N releases, too few…", "releases spanned only N days, too short…", or "no release since."
- **Unbreakable dates**: "May 31, 2024" stays on one wrap line (840px debug caption).
- **Year ticks** are projected from the slab's front-top at that calendar time (Jan 1) through COVER_CAMERA. A test asserts the SVG x matches that projected point within 2px. marked 2026 now sits on the left edge of the 2026 columns (was ~17px left of that edge / ~72px left of the group's centre). clsx 2024 marks Jan 1 on the plateau, slightly left of the April 23 cliff (correct for a year tick).
- **marked growth / strata**: layer thickness is proportional to stars gained that year, including the 20,068★ baseline as the bottom layer, so the deck still rises left→right. See below.
- **Scene labels**: CSS2D overlays from the same anchors as the still, reprojected every frame, so NOW / LAST RELEASE / CUT / versions+dates / years follow the terrain when you orbit. Rest pose uses the same mesh + camera; years in the still stay in the 2D axis band (caption-band rule) aligned with layer boundaries, while the scene hangs them on the front-top edge. Severed does not draw year ticks (avoids colliding with the cut-edge dates), same as the still.

## Strata (informational base, not decoration)

The plain solid-color slab is replaced by a wedding-cake geological stack (`src/core/cover-strata.ts`).

- One band per calendar year in the window, plus a bottom **baseline** layer (stars already held at the start of the history, e.g. 20,068★ for marked).
- **Thickness = stars gained that year** (baseline uses `baselineStars`). Zero-star in-window years still get a thin visible band (`MIN_QUIET_BAND = 0.22`); the remaining height is scaled so the stack still ends at the deck top.
- **Tone = release count that year**, normalized to the busiest year in the window (not plain light/dark alternation). A year with 0 releases is the darkest band; the busiest year is the lightest. Adjacent years with the same count still separate because **seams are always drawn**.
- A layer exists only for x ≥ that year's Jan 1 (later years step in from the left), so the front face reads as sediment deposited over time.
- Incomplete / untrustworthy history: do not invent yearly layers — keep a plain baseline.
- clsx: the plateau carries baseline + years up to the last release (2024 is the last shipping band on the cliff); 2025–2026 are refit into the sunk quiet field so quiet years read thin. The break year is the cliff.
- debug: the same y-stack on both masses; layers do not span the gap, so the canyon walls show the interruption and the break year is obvious.
- Side faces use a depth gradient (darker toward the back and the bottom) from z-split caps + `wallDepthShade`, not a flat fill.
- Deck tops get faint projected quarter ticks, with a stronger line at each Jan 1, so the time axis also reads on the terrain itself.
- The three.js scene uses the same baked fills (vertex colors) so the still is the exact rest pose.
