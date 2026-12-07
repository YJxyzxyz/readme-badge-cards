// Snapshot live cover data (releases + star history) so 3D sketches render deterministically.
import { writeFileSync } from "node:fs";
import { fetchRepoData, COVER_TOTAL_BUDGET_MS, COVER_HISTORY_TIMEOUT_MS } from "../src/github.ts";
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const outDir = process.env.COVER_DATA_DIR || "previews/v0.7-cover-3d/data";
for (const [repo, slug] of [["markedjs/marked","marked"],["lukeed/clsx","clsx"],["debug-js/debug","debug"]]) {
  const data = await fetchRepoData(repo, { token, sparklineWeeks: 360,
    deadlineMs: Date.now() + COVER_TOTAL_BUDGET_MS + 8000, historyTimeoutMs: COVER_HISTORY_TIMEOUT_MS + 6000,
    include: { history: true, contributors: false, release: true, languages: false, counts: false, wrapped: false, cover: true } });
  writeFileSync(`${outDir}/${slug}.json`, JSON.stringify({ snapshotAt: new Date().toISOString(), data }, null, 1));
  console.log(repo, data.starHistoryStatus, data.starHistory?.length, data.coverReleases?.length, data.stars);
}
