// Render v0.7 3D cover stills from snapshotted live data (deterministic: now = snapshot time).
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { renderCover3dCard } from "../src/core/cover-3d-render.ts";
const dir = process.env.COVER_PREVIEW_DIR || "previews/v0.7-cover-3d";
for (const slug of ["marked", "clsx", "debug"]) {
  const { snapshotAt, data } = JSON.parse(readFileSync(`${dir}/data/${slug}.json`, "utf8"));
  for (const layout of ["cover", "cover-og"]) {
    const t = performance.now();
    const svg = renderCover3dCard(data, { layout, theme: "dark" }, new Date(snapshotAt));
    const ms = performance.now() - t;
    const sfx = layout === "cover-og" ? "-cover-og" : "-cover";
    writeFileSync(`${dir}/live-${slug}${sfx}.svg`, svg);
    const png = new Resvg(svg, { fitTo: { mode: "width", value: layout === "cover-og" ? 1200 : 840 }, font: { loadSystemFonts: true } }).render().asPng();
    writeFileSync(`${dir}/live-${slug}${sfx}.png`, png);
    console.log(`${slug}${sfx}: svg=${svg.length}B png=${png.length}B render=${ms.toFixed(1)}ms`);
  }
}

// Fixtures: maiden ridge + incomplete-history cases (must not invent a transition / force maiden).
const { readFileSync: rf } = await import("node:fs");
const marked = JSON.parse(rf(`${dir}/data/marked.json`, "utf8"));
const now = new Date(marked.snapshotAt);
const weeks = (n, start, per) => Array.from({ length: n }, (_, i) => ({ week: start + i * 7 * 86400, total: per(i) }));
const fixtures = {
  "maiden-young": {
    ...marked.data, fullName: "example/fresh-idea", stars: 180, starHistoryStatus: "ok",
    starHistory: weeks(20, now.getTime() / 1000 - 20 * 7 * 86400, (i) => 2 + i),
    coverReleases: [{ tag: "v0.1.0", date: "2026-09-02" }, { tag: "v0.2.0", date: "2026-11-10" }], latestRelease: "v0.2.0",
  },
  "incomplete-marked": { ...marked.data, starHistory: [], starHistoryStatus: "timeout" },
  "incomplete-sparse": {
    ...marked.data, fullName: "example/one-dump", stars: 4200, starHistory: [], starHistoryStatus: "timeout",
    coverReleases: [{ tag: "v0.1.0", date: "2021-03-01" }, { tag: "v0.1.1", date: "2021-03-04" }], latestRelease: "v0.1.1",
  },
};
const { buildCoverMesh } = await import("../src/core/cover-mesh.ts");
const { coverArcFromRepoData } = await import("../src/core/cover-render.ts");
for (const [slug, data] of Object.entries(fixtures)) {
  const arc = coverArcFromRepoData(data, now);
  console.log(`${slug}: structure=${arc.structure} transition=${arc.transition} reason=${arc.reason}`);
  const svg = renderCover3dCard(data, { layout: "cover", theme: "dark" }, now);
  writeFileSync(`${dir}/fixture-${slug}-cover.svg`, svg);
  writeFileSync(`${dir}/fixture-${slug}-cover.png`, new Resvg(svg, { fitTo: { mode: "width", value: 840 } }).render().asPng());
}
