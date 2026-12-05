# v0.5 project cover — PR preview notes

## Live product renders (this PR)

Generated via `layout=cover` / `cover-og` TypeScript pipeline on 2026-12-05:

| Repo | Structure | Files |
|------|-----------|-------|
| markedjs/marked | VOLUME (高台) | `live-marked-cover.svg/.png`, `live-marked-cover-og.*` |
| lukeed/clsx | SPLIT (左实右空) | `live-clsx-cover.*` |
| debug-js/debug | SEVERED (被空档切开) | `live-debug-cover.*` |

Approved review sketches (reference): `marked-cover.*`, `clsx-cover.*`, `debug-cover.*`, annotated PNGs, `contact-sheet-clean.png`.

## Landing / share motion

- `public/index.html` hero uses the three approved covers with **structure-specific** CSS performances (volume deck rise, split left-fill, severed chain cut). Not one shared fade.
- `prefers-reduced-motion: reduce` → static frames, no looping motion.
- README SVG + OG PNG remain complete static frames (no SMIL / CSS animation inside the card SVG).
- `src/share-page.ts` defaults to cover-og PNG for `og:image` (still server-rendered meta). Wrapped share still works with `layout=wrapped`.

## How to try

```text
/api/card?repo=markedjs/marked&layout=cover&theme=dark
/api/card.png?repo=lukeed/clsx&layout=cover-og&theme=dark
/share?repo=debug-js/debug&layout=cover-og&theme=dark
```
