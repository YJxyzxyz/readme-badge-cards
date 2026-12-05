/**
 * Renders sample cards from fixture data into `assets/` (SVG, committed so that the README
 * renders without a deployment). Pass `--png <dir>` to additionally rasterise them with resvg.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { renderCard, renderErrorCard, themeNames } from "../src/core/index.js";
import { fixtureBigRepo, fixtureQuietRepo, fixtureRepo, fixtureWrappedPartial, FIXTURE_NOW } from "./fixtures.js";

const assetsDir = resolve(import.meta.dirname, "../assets");
const pngFlag = process.argv.indexOf("--png");
const pngDir = pngFlag >= 0 ? resolve(process.argv[pngFlag + 1] ?? "previews") : undefined;

mkdirSync(assetsDir, { recursive: true });
if (pngDir) mkdirSync(pngDir, { recursive: true });

const outputs: Record<string, string> = {};
for (const theme of themeNames) {
  outputs[`card-${theme}`] = renderCard(fixtureRepo, { theme }, FIXTURE_NOW);
}
outputs["card-big-dark"] = renderCard(fixtureBigRepo, { theme: "dark", langsCount: 5, titleMode: "both" }, FIXTURE_NOW);
outputs["card-big-aurora"] = renderCard(
  fixtureBigRepo,
  { theme: "aurora", hide: new Set(["issues"]), titleMode: "both" },
  FIXTURE_NOW,
);
outputs["card-quiet-minimal"] = renderCard(fixtureQuietRepo, { theme: "minimal" }, FIXTURE_NOW);
outputs["card-compact-dark"] = renderCard(
  fixtureRepo,
  { theme: "dark", layout: "compact", hide: new Set(["sparkline", "contributors", "license", "release"]) },
  FIXTURE_NOW,
);
outputs["card-hero-aurora"] = renderCard(fixtureRepo, { theme: "aurora", layout: "hero" }, FIXTURE_NOW);
outputs["card-wide-dark"] = renderCard(fixtureBigRepo, { theme: "dark", layout: "wide", titleMode: "both" }, FIXTURE_NOW);
outputs["card-story-vs-pin-story"] = renderCard(fixtureRepo, { theme: "aurora" }, FIXTURE_NOW);
outputs["card-story-vs-pin-compact"] = renderCard(
  fixtureRepo,
  {
    theme: "dark",
    layout: "compact",
    hide: new Set(["sparkline", "contributors", "license", "release", "languages", "activity", "prs"]),
  },
  FIXTURE_NOW,
);
outputs["card-wrapped-aurora"] = renderCard(fixtureRepo, { theme: "aurora", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
outputs["card-wrapped-dark"] = renderCard(fixtureBigRepo, { theme: "dark", layout: "wrapped", year: 2026, titleMode: "both" }, FIXTURE_NOW);
outputs["card-wrapped-light"] = renderCard(fixtureRepo, { theme: "light", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
outputs["card-wrapped-minimal"] = renderCard(fixtureQuietRepo, { theme: "minimal", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
outputs["card-wrapped-partial"] = renderCard(fixtureWrappedPartial, { theme: "aurora", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
outputs["card-wrapped-og-aurora"] = renderCard(fixtureBigRepo, { theme: "aurora", layout: "wrapped-og", year: 2026, titleMode: "both" }, FIXTURE_NOW);
outputs["card-wrapped-og-dark"] = renderCard(fixtureRepo, { theme: "dark", layout: "wrapped-og", year: 2026 }, FIXTURE_NOW);
outputs["card-error"] = renderErrorCard(
  "Repository not found",
  "Could not find “someone/does-not-exist”. Check the spelling, or make sure the repository is public.",
);

for (const [name, svg] of Object.entries(outputs)) {
  writeFileSync(join(assetsDir, `${name}.svg`), svg + "\n");
  if (pngDir) {
    const png = new Resvg(svg, {
      fitTo: { mode: "zoom", value: 2 },
      font: {
        loadSystemFonts: true,
        defaultFontFamily: "Liberation Sans",
        sansSerifFamily: "Liberation Sans",
        monospaceFamily: "Liberation Mono",
      },
    })
      .render()
      .asPng();
    writeFileSync(join(pngDir, `${name}.png`), png);
  }
}
console.log(`Wrote ${Object.keys(outputs).length} samples to ${assetsDir}${pngDir ? ` (+ PNGs in ${pngDir})` : ""}`);
