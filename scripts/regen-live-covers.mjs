import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { fetchRepoData, COVER_TOTAL_BUDGET_MS, COVER_HISTORY_TIMEOUT_MS } from "../src/github.ts";
import { renderCoverCard } from "../src/core/cover-render.ts";

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  console.error("missing GH_TOKEN");
  process.exit(1);
}

const samples = [
  { repo: "markedjs/marked", slug: "marked" },
  { repo: "lukeed/clsx", slug: "clsx" },
  { repo: "debug-js/debug", slug: "debug" },
];

const outDir = process.env.COVER_PREVIEW_DIR || "previews/v0.5-cover";
const publicDir = "public/covers";

for (const s of samples) {
  const started = Date.now();
  const data = await fetchRepoData(s.repo, {
    token,
    sparklineWeeks: 360,
    deadlineMs: Date.now() + COVER_TOTAL_BUDGET_MS + 8_000,
    historyTimeoutMs: COVER_HISTORY_TIMEOUT_MS + 6_000,
    include: {
      history: true,
      contributors: false,
      release: true,
      languages: false,
      counts: false,
      wrapped: false,
      cover: true,
    },
  });
  const histLen = data.starHistory?.length ?? 0;
  const relLen = data.coverReleases?.length ?? 0;
  console.log(`${s.repo}: hist=${histLen} status=${data.starHistoryStatus} releases=${relLen} stars=${data.stars} elapsed=${Date.now()-started}ms`);

  for (const layout of ["cover", "cover-og"]) {
    const svg = renderCoverCard(data, { layout, theme: "dark" }, new Date());
    const suffix = layout === "cover-og" ? "-cover-og" : "-cover";
    const svgPath = `${outDir}/live-${s.slug}${suffix}.svg`;
    writeFileSync(svgPath, svg);
    const png = new Resvg(svg, {
      fitTo: { mode: "width", value: layout === "cover-og" ? 1200 : 840 },
    }).render().asPng();
    writeFileSync(`${outDir}/live-${s.slug}${suffix}.png`, png);
    console.log(`  wrote ${svgPath} (${svg.length} bytes) png=${png.length}`);

    if (layout === "cover") {
      writeFileSync(`${publicDir}/${s.slug}-cover.svg`, svg);
      writeFileSync(`${publicDir}/${s.slug}-cover.png`, png);
    }
  }
}
console.log("done");
