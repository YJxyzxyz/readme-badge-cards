<div align="center">

# readme-badge-cards

**开源的「项目故事卡」：语言构成、活跃度、涨星曲线，以及年末 Repo Wrapped，一行 Markdown 贴进 README。**

[English](README.md) · 简体中文

<img src="assets/card-aurora.svg" alt="aurora 主题项目故事卡" width="495" />

</div>

这不是个人 GitHub stats / streak / 奖杯工具的又一个克隆（那类需求请看 [github-readme-stats](https://github.com/anuraghazra/github-readme-stats) 等）。我们专注 **仓库/项目 README** 里好看、可自托管的 SVG 卡片。

本 README 里的图都是 [`assets/`](assets) 里提交的 fixture 渲染结果，不依赖线上部署也能显示。

## 故事卡 vs 紧凑 pin

| 完整故事卡 (`layout=default`) | 紧凑 pin (`layout=compact`) |
| --- | --- |
| <img src="assets/card-story-vs-pin-story.svg" width="420" alt="故事卡" /> | <img src="assets/card-story-vs-pin-compact.svg" width="320" alt="紧凑卡" /> |

## Repo Wrapped（v0.3）

一张可分享的「仓库这一年」故事卡——讲的是**项目**，不是个人年报。主标题是固定优先级的**年度结论句**（涨星倍数 → 首次发版 → 社区涌入 → 跨过 N star → 发布 N 次 → 安静维护年），不是裸的 `+N stars`。

```markdown
[![Repo Wrapped 2026](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=wrapped&theme=aurora&year=2026)](https://github.com/owner/name)
```

分享图（1200×630）用独立布局 `wrapped-og`，不会和 README 卡文件名冲突：

```markdown
![Repo Wrapped OG](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&layout=wrapped-og&theme=aurora&year=2026)
```

<img src="assets/card-wrapped-aurora.svg" width="360" alt="Repo Wrapped aurora" />
<img src="assets/card-wrapped-og-aurora.svg" width="480" alt="Repo Wrapped OG" />

会尽量展示：年度结论、本年涨星、发布、本年打开的 issues/PR、带 release 标记的提交节奏、最忙一周、**首次 vs 回归贡献者计数/占比**（不做双排行榜）、以及可验证的里程碑。单项接口超时/限流时软失败。托管 API 使用约 8 秒的总时限（避开 Vercel 10 秒上限）；GitHub Action 使用更宽的时限，方便首次运行时等待 `stats/*` 的 202 重试。Action 文件名：`owner__name__wrapped-2026.svg` / `…__wrapped-og-2026.svg`。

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
| `sparkline_weeks` | 涨星曲线周数 1–52（最多 2 页 API）；超时/限流时软失败，卡片其余部分照常渲染；**不抓 stargazer 身份列表** |
| `contributors_count` | 贡献者头像数量 1–12 |
| `cache_seconds` | 仅 API，默认 14400（约 4 小时） |

成功响应带有 `X-RBC-Requested` / `X-RBC-Canonical` / `X-RBC-Redirected` 头，供预览页提示改名。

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
