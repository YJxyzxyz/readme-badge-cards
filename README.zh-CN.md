<div align="center">

# readme-badge-cards

**开源的「项目故事卡」：语言构成、活跃度、涨星曲线、年末 Repo Wrapped，以及可分享的 PNG/OG。**

[English](README.md) · 简体中文

<img src="assets/card-aurora.svg" alt="aurora 主题项目故事卡" width="495" />

</div>

这不是个人 GitHub stats / streak / 奖杯工具的又一个克隆（那类需求请看 [github-readme-stats](https://github.com/anuraghazra/github-readme-stats) 等）。我们专注 **仓库/项目 README** 里好看、可自托管的 SVG 卡片。

本 README 里的图都是 [`assets/`](assets) 里提交的 fixture 渲染结果，不依赖线上部署也能显示。

## 故事卡 vs 紧凑 pin

| 完整故事卡 (`layout=default`) | 紧凑 pin (`layout=compact`) |
| --- | --- |
| <img src="assets/card-story-vs-pin-story.svg" width="420" alt="故事卡" /> | <img src="assets/card-story-vs-pin-compact.svg" width="320" alt="紧凑卡" /> |

## 项目封面（`layout=cover`）

主交付：用仓库自己的弧线形状当主角（持续发版的高台、曾经在发→后来静默的左实右空、被空档切开的发版链），不是 stars/forks 统计行。结构有硬边界；「曾经在发、后来静默」必须有 prior-shipping 证据，不会用残缺 star history 编造转折。发版谱系（链、空档、现在该看哪一版）写在**静态帧**上。

```markdown
[![Project cover](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=cover&theme=dark)](https://github.com/owner/name)
```

示例：

| 高台 · marked | 左实右空 · clsx | 被空档切开 · debug |
| --- | --- | --- |
| <img src="assets/card-cover-marked.svg" width="280" alt="marked cover" /> | <img src="assets/card-cover-clsx.svg" width="280" alt="clsx cover" /> | <img src="assets/card-cover-debug.svg" width="280" alt="debug cover" /> |

封面 SVG / OG PNG 是**完整静态帧**；落地页有结构相关的动效，并遵守 `prefers-reduced-motion`。

## Repo Wrapped

一张可分享的「仓库这一年」故事卡——讲的是**项目**，不是个人年报。主标题是固定优先级的**年度结论句**（涨星倍数 → 首次发版 → 社区涌入 → 跨过 N star → 发布 N 次 → 安静维护年），不是裸的 `+N stars`。

```markdown
[![Repo Wrapped 2026](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=wrapped&theme=aurora&year=2026)](https://github.com/owner/name)
```

### 分享到 X / Slack（PNG + 分享页）

X / Slack **通常不会展开 SVG**。请复制分享页（带 `og:image` 指向 PNG）或直接 PNG：

```text
https://readme-badge-cards.vercel.app/share?repo=owner/name&theme=aurora&year=2026
https://readme-badge-cards.vercel.app/api/card.png?repo=owner/name&layout=wrapped-og&theme=aurora&year=2026
```

Action 仍写入 SVG 产物（`layout=wrapped` **或** `wrapped-og` 时**一次运行写出 README + OG 两个文件**）。站外发帖请用托管 PNG / 分享 URL。

<img src="assets/card-wrapped-aurora.svg" width="360" alt="Repo Wrapped aurora" />
<img src="assets/card-wrapped-og-aurora.svg" width="480" alt="Repo Wrapped OG" />

示例（中等体量仓库，避免 mega-repo）：

```markdown
[![Wrapped](https://readme-badge-cards.vercel.app/api/card?repo=YJxyzxyz/readme-badge-cards&layout=wrapped&theme=aurora&year=2026)](https://github.com/YJxyzxyz/readme-badge-cards)
```

封面示例（中等体量、2026 故事较完整，避开 mega-repo）：

```markdown
[![Wrapped · marked](https://readme-badge-cards.vercel.app/api/card?repo=markedjs/marked&layout=wrapped&theme=aurora&year=2026)](https://github.com/markedjs/marked)
[![Wrapped · clsx](https://readme-badge-cards.vercel.app/api/card?repo=lukeed/clsx&layout=wrapped&theme=aurora&year=2026)](https://github.com/lukeed/clsx)
```

分享链接：

```text
https://readme-badge-cards.vercel.app/share?repo=markedjs/marked&theme=aurora&year=2026
https://readme-badge-cards.vercel.app/share?repo=lukeed/clsx&theme=aurora&year=2026
```

会尽量展示：年度结论、本年涨星、发布、本年打开的 issues/PR、带 release 标记的提交节奏、最忙一周、**首次 vs 回归贡献者计数/占比**（不做双排行榜）、以及可验证的里程碑。单项接口超时/限流时软失败。托管 API 约 8 秒总时限；Action 更宽，便于首次 `stats/*` 202 重试。Action 文件名：`owner__name__wrapped-2026.svg` / `…__wrapped-og-2026.svg`。

## 两种用法

### 1 · 托管 API（Vercel）

公开实例：[readme-badge-cards.vercel.app](https://readme-badge-cards.vercel.app/)

```markdown
[![my repo](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&theme=aurora)](https://github.com/owner/name)
```

预览页可选主题、layout、`title_mode`、各区块显隐，并在仓库发生重定向/改名时给出提示。本地：`npm run dev` → http://localhost:3000。

建议在 Vercel 配置无权限的 `GITHUB_TOKEN`，否则共享出口 IP 很容易碰到匿名 60 次/小时限制。涨星曲线默认回溯 26 周（`sparkline_weeks`，最大 52），控制分页请求数。

### 2 · GitHub Action

见 [`examples/update-cards.yml`](examples/update-cards.yml) 与 [`action.yml`](action.yml)。支持与 API 相同的 `theme` / `layout` / `title_mode` / `hide` / `show` / `sparkline_weeks` 等参数。

## 主要参数

| 参数 | 说明 |
| --- | --- |
| `repo` | `owner/name`（会跟随重定向/改名） |
| `theme` | `light` / `dark` / `aurora` / `minimal` |
| `layout` | `default` / `compact` / `hero` / `wide` / **`wrapped`** / **`wrapped-og`**（1200×630 分享图；compact 默认隐藏 contributors/release/prs） |
| `year` | 仅 `layout=wrapped`：日历年，默认当前 UTC 年 |
| `title_mode` | `canonical`（默认）/ `requested` / `both`（canonical + 小字 `was …`） |
| `hide` / `show` | 区块：`description,stars,forks,issues,prs,languages,activity,sparkline,contributors,license,release`（issues 与 PRs 分开统计） |
| `sparkline_weeks` | 涨星曲线周数 1–52；不足/超时/限流时显示明确的「Star growth unavailable」占位，并区分原因，而不是留空或一律写限流；**不抓 stargazer 身份列表** |
| `contributors_count` | 贡献者头像数量 1–12（头像内嵌为 `data:` URI，避免 README/Camo 裂图） |
| `cache_seconds` | 仅 API，默认 14400（约 4 小时）；卡片使用绝对推送日期，避免相对时间在缓存期内过期 |

成功响应带有 `X-RBC-Requested` / `X-RBC-Canonical` / `X-RBC-Redirected` 头，供预览页提示改名。

日常故事卡用名词标签（`1.2k stars` / `3 PRs`）；GraphQL 失败时**省略** issues/PRs，不会把 REST 合并计数误标为 issues。

## 主题与布局

见英文 README 的 Theme gallery；`assets/` 另有 `card-hero-aurora.svg`、`card-wide-dark.svg`、改名与 compact 样例。

## 开发

```bash
npm install && npm test && npm run typecheck && npm run build
npm run samples
npm run dev
```

## License

MIT
