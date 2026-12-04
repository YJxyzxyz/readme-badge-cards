<div align="center">

# readme-badge-cards

**为你的 GitHub README 生成好看、可换主题的 SVG 仓库卡片 —— 支持在线 API 和 GitHub Action 两种用法。**

[English](README.md) · 简体中文

<img src="assets/card-aurora.svg" alt="aurora 主题示例" width="495" />

</div>

一行 Markdown，就能得到一张带有 star、fork、issue、语言占比和“最近推送”状态的卡片。内置四套主题，本质只是一张 SVG，看的人不需要装任何东西。

> 本页图片是用示例数据真实渲染并提交在 [`assets/`](assets) 里的，不需要部署也能显示。

## 两种用法

### 1 · 在线 API（Vercel）

公共实例已经部署在 [readme-badge-cards.vercel.app](https://readme-badge-cards.vercel.app/)，可以直接使用：

```markdown
[![my repo](https://readme-badge-cards.vercel.app/api/card?repo=owner/name&theme=dark)](https://github.com/owner/name)
```

打开 [`https://readme-badge-cards.vercel.app/`](https://readme-badge-cards.vercel.app/) 可以在预览页里输入仓库、选主题并复制 Markdown。

如果想自己部署一份，点击 [Deploy with Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FYJxyzxyz%2Freadme-badge-cards&env=GITHUB_TOKEN) 一键部署。（推荐）在 Vercel 项目里设置环境变量 `GITHUB_TOKEN`，公开数据不需要勾选任何权限。不设置的话，GitHub 对匿名请求每小时只允许 60 次。

### 2 · GitHub Action

在你的仓库里新建 `.github/workflows/update-cards.yml`（见 [`examples/update-cards.yml`](examples/update-cards.yml)）：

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
          theme: aurora
```

生成的文件在 `cards/<owner>__<name>.svg`，在 README 里 `![](cards/owner__name.svg)` 即可。

## 参数

| 参数 | 示例 | 说明 |
| --- | --- | --- |
| `repo` | `facebook/react` | 必填（仅 API），`owner/name` |
| `theme` | `dark` | `light`（默认）、`dark`、`aurora`、`minimal` |
| `hide` | `issues,activity` | 可选 `description`、`stars`、`forks`、`issues`、`languages`、`activity` |
| `langs_count` | `5` | 图例里显示的语言数，1–6 |
| `hide_border` | `true` | 隐藏边框 |
| `radius` | `8` | 圆角，0–40 |
| `bg_color` / `title_color` / `text_color` … | `bg_color=0d1117` | 不带 `#` 的十六进制颜色 |
| `cache_seconds` | `7200` | 仅 API，缓存时间，1800–172800 |

出错（仓库不存在、触发限流、参数错误）时会渲染成同主题的小卡片，而不是一张裂图。

## 主题

| | |
| --- | --- |
| **`light`** <br> <img src="assets/card-light.svg" width="400" alt="light" /> | **`dark`** <br> <img src="assets/card-dark.svg" width="400" alt="dark" /> |
| **`aurora`** <br> <img src="assets/card-aurora.svg" width="400" alt="aurora" /> | **`minimal`** <br> <img src="assets/card-minimal.svg" width="400" alt="minimal" /> |

## 本地开发

```bash
npm install
npm run dev      # http://localhost:3000
npm run check    # 类型检查 + 测试 + 构建
```

## 参与贡献

欢迎提 Issue 和 PR，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。新增一个主题只需要十几行代码。

## 许可证

[MIT](LICENSE) © 2026 Yizhe Xiao（[@YJxyzxyz](https://github.com/YJxyzxyz)）
