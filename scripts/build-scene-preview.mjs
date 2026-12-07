// v0.7 sketch: bundle the three.js cover scene + per-repo arcs into a no-login local prototype.
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { coverArcFromRepoData } from "../src/core/cover-render.ts";
const dir = process.env.COVER_PREVIEW_DIR || "previews/v0.7-cover-3d";
await build({
  entryPoints: ["src/scene/cover-scene.ts"],
  outfile: `${dir}/scene.js`,
  bundle: true,
  format: "iife",
  minify: true,
  target: "es2020",
  legalComments: "none",
  logLevel: "warning",
});
const sz = statSync(`${dir}/scene.js`).size;
console.log(`scene.js ${(sz / 1024).toFixed(0)} KB, gzip ${(gzipSync(readFileSync(`${dir}/scene.js`)).length / 1024).toFixed(0)} KB`);
const inputs = {};
for (const slug of ["marked", "clsx", "debug"]) {
  const { snapshotAt, data } = JSON.parse(readFileSync(`${dir}/data/${slug}.json`, "utf8"));
  inputs[slug] = { arc: coverArcFromRepoData(data, new Date(snapshotAt)), now: snapshotAt, stillUrl: `live-${slug}-cover.svg`, fullName: data.fullName };
}
writeFileSync(`${dir}/scene-data.js`, `window.RBC_SCENE_INPUTS=${JSON.stringify(inputs)};\n`);
