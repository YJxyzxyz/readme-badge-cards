<div align="center">

# readme-badge-cards

**Beautiful, themeable SVG repo cards for your GitHub README — as a hosted API or a GitHub Action.**

[![CI](https://github.com/YJxyzxyz/readme-badge-cards/actions/workflows/ci.yml/badge.svg)](https://github.com/YJxyzxyz/readme-badge-cards/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FYJxyzxyz%2Freadme-badge-cards&env=GITHUB_TOKEN&envDescription=Optional%20GitHub%20token%20(no%20scopes%20needed)%20to%20lift%20the%2060%20requests%2Fhour%20API%20limit&project-name=readme-badge-cards&repository-name=readme-badge-cards)

English · [简体中文](README.zh-CN.md)

<img src="assets/card-aurora.svg" alt="Sample card, aurora theme" width="495" />

</div>

One line of Markdown gives you a card with stars, forks, issues, a language breakdown and a “last pushed” indicator — in four themes, with zero dependencies on the viewer's side (it is just an SVG).

> The images in this README are real renders of fixture data, committed in [`assets/`](assets), so they work without any deployment.

## Two ways to use it

| | **Hosted API** | **GitHub Action** |
| --- | --- | --- |
| How | Deploy to Vercel (one click), paste an image URL | Add a workflow, cards are committed as SVG files |
| Freshness | On request, cached for 4 h (configurable) | On your schedule (e.g. daily) |
| Rate limits | Uses your `GITHUB_TOKEN` env var on the server | Uses the workflow's built-in token |
| Best for | Profile READMEs, docs, anywhere an `<img>` works | Repos that want no third-party service at all |

### 1 · Hosted API (Vercel)

A public instance is already running at [readme-badge-cards.vercel.app](https://readme-badge-cards.vercel.app/). Use it directly:

```markdown
[![my repo](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&theme=dark)](https://github.com/owner/name)
```

Open [`https://readme-badge-cards.vercel.app/`](https://readme-badge-cards.vercel.app/) for the interactive preview page: type a repo, pick a theme, copy the snippet.

To run your own instance, click **Deploy with Vercel** above (or `vercel deploy` from a clone). *(Recommended)* set a `GITHUB_TOKEN` environment variable — a fine-grained or classic token with **no scopes** is enough for public data. Without it GitHub allows only 60 requests/hour per IP, which a shared serverless IP burns through quickly.

### 2 · GitHub Action

Add `.github/workflows/update-cards.yml` ([also in `examples/`](examples/update-cards.yml)):

```yaml
name: Update README cards
on:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  cards:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: YJxyzxyz/readme-badge-cards@v0
        with:
          repos: |
            owner/name
            owner/other-repo
          theme: aurora
```

Then reference the generated files (`cards/<owner>__<name>.svg`) from your README:

```markdown
![my repo](cards/owner__name.svg)
```

**Inputs**

| Input | Default | Description |
| --- | --- | --- |
| `repos` | *(required)* | `owner/name`, comma- or newline-separated |
| `theme` | `light` | `light`, `dark`, `aurora`, `minimal` |
| `hide` | | Sections to hide, comma-separated |
| `langs_count` | `4` | Languages to list (1–6) |
| `options` | | Extra options as a query string, e.g. `hide_border=true&radius=8` |
| `output-dir` | `cards` | Where SVGs are written |
| `token` | `${{ github.token }}` | Token used to read repository data |
| `commit` | `true` | Commit & push changed files (needs `contents: write`) |
| `commit-message` | `chore: update readme cards` | Commit message |

Output: `files` — comma-separated list of generated files.

## Options

All options work as query parameters on the hosted API; the Action accepts the same ones through `theme`, `hide`, `langs_count` and `options`.

| Parameter | Example | Description |
| --- | --- | --- |
| `repo` | `facebook/react` | **Required** (API only). `owner/name` |
| `theme` | `dark` | `light` (default), `dark`, `aurora`, `minimal` |
| `hide` | `issues,activity` | Any of `description`, `stars`, `forks`, `issues`, `languages`, `activity` |
| `langs_count` | `5` | Languages in the legend, 1–6 (the bar always shows the rest as “Other”) |
| `hide_border` | `true` | Remove the border |
| `radius` | `8` | Corner radius, 0–40 |
| `bg_color` `title_color` `text_color` `muted_color` `icon_color` `border_color` | `bg_color=0d1117` | Hex colours without `#` (3, 4, 6 or 8 digits) |
| `cache_seconds` | `7200` | API only. CDN/browser cache, 1800–172800 (default 14400) |

Errors (unknown repo, rate limit, bad parameter) are rendered as a small card in the same theme instead of a broken image. They are served with HTTP 200 on purpose, because GitHub's image proxy hides the body of non-2xx images.

> Note: GitHub's REST API counts open pull requests in the “issues” number.

## Theme gallery

| | |
| --- | --- |
| **`light`** <br> <img src="assets/card-light.svg" width="400" alt="light theme" /> | **`dark`** <br> <img src="assets/card-dark.svg" width="400" alt="dark theme" /> |
| **`aurora`** <br> <img src="assets/card-aurora.svg" width="400" alt="aurora theme" /> | **`minimal`** <br> <img src="assets/card-minimal.svg" width="400" alt="minimal theme" /> |

More samples: a big repo with `hide=issues` in `aurora`, and the error card.

<img src="assets/card-big-aurora.svg" width="400" alt="big repo, aurora" /> <img src="assets/card-error.svg" width="400" alt="error card" />

## Develop locally

```bash
npm install
npm run dev        # http://localhost:3000 — preview page + /api/card
npm run check      # typecheck + tests + build (bundles the Action into dist/)
npm run samples    # regenerate assets/*.svg from fixtures
```

Set `GITHUB_TOKEN` in your shell before `npm run dev` to avoid the anonymous rate limit.

The renderer lives in [`src/core`](src/core) and is a pure function — `renderCard(data, options, now) → string` — so you can use it directly in your own scripts:

```ts
import { renderCard } from "./src/core/index.js";

const svg = renderCard(
  {
    fullName: "me/my-repo",
    description: "Hello",
    stars: 42,
    forks: 3,
    languages: [{ name: "TypeScript", percent: 100 }],
    pushedAt: "2026-12-01T00:00:00Z",
  },
  { theme: "dark" },
);
```

## Roadmap

- [ ] Profile / user card (followers, top repos)
- [ ] More themes + a `theme=custom` playground
- [ ] Contribution-activity sparkline
- [ ] Publish the core as an npm package
- [ ] Release tags (`v0`, `v0.1.0`) for the Action

## Contributing

Issues and PRs are very welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Adding a theme is a ~15 line change.

## License

[MIT](LICENSE) © 2026 Yizhe Xiao ([@YJxyzxyz](https://github.com/YJxyzxyz)). Icons are from [GitHub Octicons](https://github.com/primer/octicons) (MIT).
