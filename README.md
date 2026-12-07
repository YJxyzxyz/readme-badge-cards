<div align="center">

# readme-badge-cards

**Open-source project covers for GitHub READMEs — each repo’s own arc shape, plus story cards, year-end Repo Wrapped, and shareable PNG/OG.**

[![CI](https://github.com/YJxyzxyz/readme-badge-cards/actions/workflows/ci.yml/badge.svg)](https://github.com/YJxyzxyz/readme-badge-cards/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FYJxyzxyz%2Freadme-badge-cards&env=GITHUB_TOKEN&envDescription=Optional%20GitHub%20token%20(no%20scopes%20needed)%20to%20lift%20the%2060%20requests%2Fhour%20API%20limit&project-name=readme-badge-cards&repository-name=readme-badge-cards)

English · [简体中文](README.zh-CN.md)

<img src="assets/card-cover-marked.svg" alt="Project cover for markedjs/marked — volume / high deck" width="720" />

</div>

One Markdown image URL gives you a **project cover**: the repository’s own arc shape (still-shipping volume, quiet field after the last release, or a release chain cut by silence) — plus classic story cards and screenshot-friendly **Repo Wrapped**. Hosted API or GitHub Action, zero JS on the viewer side.

> This is **not** a personal GitHub stats / streak / trophy clone (see [github-readme-stats](https://github.com/anuraghazra/github-readme-stats) and friends for that). We focus on **repositories** you want to showcase in a project README or docs site.

The images in this README are real fixture renders in [`assets/`](assets), so they work without a deployment.

## Project cover (`layout=cover`)

The main deliverable. Shape is the protagonist — not a stars/forks stats row. Classification uses hard boundaries (volume / split transition / severed / maiden). A quiet present is a **transition** only with prior-shipping evidence. Turning-point lineage (release chain, quiet gaps, which line to look at now) is readable on the **static frame** itself.

| Volume (still shipping) | Split · transition (used to ship → quiet) | Severed chain (cut by silence) |
| --- | --- | --- |
| <img src="assets/card-cover-marked.svg" width="280" alt="marked cover" /> | <img src="assets/card-cover-clsx.svg" width="280" alt="clsx cover" /> | <img src="assets/card-cover-debug.svg" width="280" alt="debug cover" /> |

```markdown
[![Project cover](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=cover&theme=dark)](https://github.com/owner/name)
```

Share / OG (PNG):

```text
https://readme-badge-cards.vercel.app/share?repo=owner/name&theme=dark&layout=cover-og
https://readme-badge-cards.vercel.app/api/card.png?repo=owner/name&layout=cover-og&theme=dark
```

Cover SVG and OG PNG are **complete static frames** (safe for GitHub README / crawlers). The landing page adds structure-specific motion; `prefers-reduced-motion` shows the static frame.

## Story card vs compact pin

| Full story (`layout=default`) | Compact pin (`layout=compact`) |
| --- | --- |
| <img src="assets/card-story-vs-pin-story.svg" width="420" alt="story card" /> | <img src="assets/card-story-vs-pin-compact.svg" width="320" alt="compact pin" /> |

Use the story card when you want growth + languages to sell the project; use compact when pinning several repos side by side.


## Repo Wrapped

A shareable **“this year in the repo”** card — project story, not a personal GitHub Wrapped. The hero is a **fixed-pattern year conclusion** (e.g. star-growth multiplier, first release, community influx, or quiet maintenance), not a raw `+N stars` number.

```markdown
[![Repo Wrapped 2026](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=wrapped&theme=aurora&year=2026)](https://github.com/owner/name)
```

### Share on X / Slack (PNG + share page)

X and Slack generally **do not unfurl SVG**. Copy the **share page** (HTML with `og:image` → PNG) or the direct PNG:

```text
https://readme-badge-cards.vercel.app/share?repo=owner/name&theme=aurora&year=2026
https://readme-badge-cards.vercel.app/api/card.png?repo=owner/name&layout=wrapped-og&theme=aurora&year=2026
```

The Action still writes SVG artifacts (`layout=wrapped` **or** `wrapped-og` emits **both** README + OG files in one run). Use the hosted PNG / share URL when posting outside GitHub.

| README (`layout=wrapped`) | Share PNG (`layout=wrapped-og`) |
| --- | --- |
| <img src="assets/card-wrapped-aurora.svg" width="360" alt="Repo Wrapped aurora" /> | <img src="assets/card-wrapped-og-aurora.svg" width="480" alt="Repo Wrapped OG aurora" /> |

**Example repos** (mid-size, complete-enough 2026 stories — not mega-repos):

```markdown
[![Wrapped](https://readme-badge-cards.vercel.app/api/card?repo=YJxyzxyz/readme-badge-cards&layout=wrapped&theme=aurora&year=2026)](https://github.com/YJxyzxyz/readme-badge-cards)
```

Cover examples (mid-size, visually complete 2026 stories — not mega-repos):

```markdown
[![Wrapped · marked](https://readme-badge-cards.vercel.app/api/card?repo=markedjs/marked&layout=wrapped&theme=aurora&year=2026)](https://github.com/markedjs/marked)
[![Wrapped · clsx](https://readme-badge-cards.vercel.app/api/card?repo=lukeed/clsx&layout=wrapped&theme=aurora&year=2026)](https://github.com/lukeed/clsx)
```

Share URLs to copy:

```text
https://readme-badge-cards.vercel.app/share?repo=markedjs/marked&theme=aurora&year=2026
https://readme-badge-cards.vercel.app/share?repo=lukeed/clsx&theme=aurora&year=2026
```

What it highlights (soft-fail individually if an API is slow or rate-limited):

- Year conclusion headline (fixed priority: × growth → first release → community influx → crossed N stars → shipped N releases → quiet year)
- Stars gained · releases · issues opened · PRs opened (year-scoped — **not** current open counts)
- Commit activity rhythm with release markers + busiest week
- First-time vs returning contributors (**counts / % only**, no leaderboard)
- Project milestone when data supports it (e.g. crossed 1k stars)

`year` defaults to the current calendar year. Action files: `owner__name__wrapped-2026.svg` / `owner__name__wrapped-og-2026.svg` — **one Action run with `layout=wrapped` (or `wrapped-og`) writes both**. The hosted API keeps a tight ~8s budget (under Vercel’s 10s cap); the GitHub Action uses a longer budget so first-run `stats/*` 202 retries can finish.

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
[![my repo](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&theme=aurora)](https://github.com/owner/name)
```

Open [`https://readme-badge-cards.vercel.app/`](https://readme-badge-cards.vercel.app/) for the interactive preview: theme, layout (including **wrapped**), year, title mode, block toggles, copy Markdown, and a redirect hint when `owner/name` was renamed.

Locally: `npm run dev` then open http://localhost:3000.

*(Recommended)* set a `GITHUB_TOKEN` on Vercel — a fine-grained or classic token with **no scopes** is enough for public data. Without it GitHub allows only 60 requests/hour per IP. Star-history pagination is capped (`sparkline_weeks`, default 26) so one card stays within a small number of API calls.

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
          layout: default
          title_mode: both
          # For Repo Wrapped, set layout: wrapped (emits both README + OG SVGs)
          # year: "2026"
```

Then reference the generated files (`cards/<owner>__<name>.svg`, or `…__wrapped-2026.svg` / `…__wrapped-og-2026.svg`) from your README.

**Inputs** (also: `hide`, `show`, `langs_count`, `sparkline_weeks`, `contributors_count`, `options`, `output-dir`, `token`, `commit`, `commit-message`) — see [`action.yml`](action.yml).

## Options

All options work as query parameters on the hosted API; the Action accepts the same ones through dedicated inputs and `options`.

| Parameter | Example | Description |
| --- | --- | --- |
| `repo` | `facebook/react` | **Required** (API only). `owner/name` (redirects/renames are followed) |
| `theme` | `aurora` | `light` (default), `dark`, `aurora`, `minimal` |
| `layout` | `wrapped` | `default`, `compact`, `hero`, `wide`, **`wrapped`** (README Repo Wrapped), **`wrapped-og`** (1200×630 share/OG) |
| `title_mode` | `both` | `canonical` (default), `requested`, or `both` (canonical + small `was owner/name` when redirected) |
| `hide` | `issues,sparkline` | Any of `description`, `stars`, `forks`, `issues`, `prs`, `languages`, `activity`, `sparkline`, `contributors`, `license`, `release`. Open issues and open PRs are fetched separately via GraphQL (not the combined REST `open_issues_count`). |
| `show` | `contributors` | Force-show sections that compact would hide |
| `langs_count` | `5` | Languages in the legend, 1–6 |
| `sparkline_weeks` | `26` | Weeks of star history (1–52, max 2 API pages). History soft-fails with an explicit **“Star growth unavailable”** placeholder (not a silent gap); the detail distinguishes timed out / rate-limited / not enough history. Privacy-safe [`stargazers/history`](https://docs.github.com/en/rest/activity/starring) — **no stargazer identity scraping** |
| `contributors_count` | `5` | Max contributor avatars, 1–12 |
| `hide_border` | `true` | Remove the border |
| `radius` | `8` | Corner radius, 0–40 |
| `bg_color` `title_color` `text_color` `muted_color` `icon_color` `border_color` | `bg_color=0d1117` | Hex colours without `#` |
| `cache_seconds` | `7200` | API only. CDN/browser cache, 1800–172800 (default 14400 ≈ 4 h) |

Errors are rendered as a themed SVG card with **HTTP 200** so GitHub's image proxy does not hide them.

Response headers on success: `X-RBC-Requested`, `X-RBC-Canonical`, `X-RBC-Redirected` (used by the preview page).

> Open **issues** and open **PRs** are shown separately (GraphQL). If GraphQL is unavailable those fields are **omitted** — we never label REST `open_issues_count` (issues+PRs combined) as “issues”.
>
> Everyday story cards use **noun labels** (`1.2k stars`, `1 PR`, `3 PRs`), **absolute push dates** (cache-safe for ~4h CDN TTL), **embedded contributor avatars** (`data:` URIs so Camo/README proxies do not crack), and an explicit sparkline unavailable state with a reason that matches the failure (not a blanket “rate-limited” when history is simply short).

## Theme gallery

| | |
| --- | --- |
| **`light`** <br> <img src="assets/card-light.svg" width="400" alt="light theme" /> | **`dark`** <br> <img src="assets/card-dark.svg" width="400" alt="dark theme" /> |
| **`aurora`** <br> <img src="assets/card-aurora.svg" width="400" alt="aurora theme" /> | **`minimal`** <br> <img src="assets/card-minimal.svg" width="400" alt="minimal theme" /> |

Redirect-aware title (`title_mode=both` on a renamed repo), compact pin, hero, and wide:

<img src="assets/card-big-aurora.svg" width="400" alt="renamed repo, aurora" /> <img src="assets/card-compact-dark.svg" width="320" alt="compact dark" />

<img src="assets/card-hero-aurora.svg" width="560" alt="hero aurora" />

<img src="assets/card-wide-dark.svg" width="520" alt="wide dark" />

## Develop

```bash
npm install
npm test
npm run typecheck
npm run build
npm run samples                 # refresh assets/*.svg from fixtures
npm run samples -- --png /tmp/p # optional PNGs
npm run dev                     # http://localhost:3000
```

## License

MIT
