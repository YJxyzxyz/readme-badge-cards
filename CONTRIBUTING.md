# Contributing

Thanks for helping out! The project is small on purpose — a pure rendering core with two thin shells around it (a Vercel function and a GitHub Action).

```bash
npm install
npm run check      # typecheck + tests + build
npm run dev        # local preview at http://localhost:3000
npm run samples    # regenerate assets/*.svg from fixture data
```

## Layout

| Path | What lives there |
| --- | --- |
| `src/core/` | Pure rendering: `renderCard(data, options, now) → svg`. No I/O, no clock, no network. |
| `src/github.ts` | GitHub REST fetcher with typed errors (404, rate limit, auth, network). |
| `src/params.ts` | Parses/validates query parameters shared by the API and the Action. |
| `src/service.ts` | Request → SVG response (headers, caching, error cards). |
| `api/card.ts` | Vercel serverless entry point. |
| `src/action/` | GitHub Action entry point (bundled to `dist/action/index.cjs`). |
| `public/index.html` | Static preview / snippet generator. |
| `scripts/` | Build, dev server, sample generation, fixtures. |

## Adding a theme

1. Add an entry to `themes` in `src/core/themes.ts` (see the existing ones for the colour roles).
2. Run `npm run samples` and look at the PNG/SVG result.
3. Add it to the gallery in `README.md` / `README.zh-CN.md`.

The theme test in `tests/render.test.ts` automatically picks it up.

## Pull requests

- Keep `npm run check` green.
- **Commit the rebuilt `dist/`** — GitHub Actions run the committed bundle, and CI fails if it is stale.
- Commit regenerated `assets/` if you changed the rendering.
