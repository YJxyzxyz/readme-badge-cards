import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import {
  CARD_HEIGHT_WRAPPED_OG,
  CARD_WIDTH_WRAPPED,
  CARD_WIDTH_WRAPPED_OG,
  bucketActivity,
  estimateWrappedContentBottom,
  releaseBucketMarks,
  renderCard,
  renderWrappedCard,
} from "../src/core/index.js";
import { fixtureBigRepo, fixtureQuietRepo, fixtureRepo, fixtureWrappedPartial, FIXTURE_NOW } from "../scripts/fixtures.js";
import { parseOptions } from "../src/params.js";
import type { RepoData } from "../src/core/types.js";

const rasterise = (svg: string) => new Resvg(svg).render();

describe("layout=wrapped", () => {
  it("parses wrapped, wrapped-og, and year", () => {
    expect(parseOptions(new URLSearchParams("layout=wrapped&year=2025")).layout).toBe("wrapped");
    expect(parseOptions(new URLSearchParams("layout=wrapped-og")).layout).toBe("wrapped-og");
  });

  it("renders a conclusion hero, subtitle, rhythm releases, and newcomer counts", () => {
    const svg = renderCard(
      fixtureBigRepo,
      { theme: "aurora", layout: "wrapped", year: 2026, titleMode: "both" },
      FIXTURE_NOW,
    );
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("was facebook/react");
    expect(svg).toMatch(/Stars grew .+× this year/);
    expect(svg).toContain("ACTIVITY RHYTHM");
    expect(svg).toContain("first-time");
    expect(svg).toContain("returning");
    expect(svg).not.toContain("TOP CONTRIBUTORS");
    expect(svg).not.toContain("stars at year-end");
    expect(rasterise(svg).width).toBe(CARD_WIDTH_WRAPPED);
  });

  it("keeps comfortable OG density when ordinary content already fits 630", () => {
    const opts = { theme: "aurora" as const, layout: "wrapped-og" as const, year: 2026, titleMode: "both" as const };
    const natural = estimateWrappedContentBottom(fixtureBigRepo, opts, FIXTURE_NOW, true, false);
    expect(natural).toBeLessThanOrEqual(CARD_HEIGHT_WRAPPED_OG - 16);
    const svg = renderCard(fixtureBigRepo, opts, FIXTURE_NOW);
    expect(svg).toContain(`width="${CARD_WIDTH_WRAPPED_OG}"`);
    expect(svg).toContain(`height="${CARD_HEIGHT_WRAPPED_OG}"`);
    expect(svg).toContain("was facebook/react");
    expect(svg).toContain('font-size="42"'); // comfortable hero, not compact 30
    expect(rasterise(svg).height).toBe(CARD_HEIGHT_WRAPPED_OG);
  });

  it("uses compact OG density only when content would genuinely overflow 630", () => {
    // Subtitle + community headline + milestone chip + rhythm + contributors + footnote.
    const overflowing: RepoData = {
      ...fixtureBigRepo,
      wrapped: {
        ...fixtureBigRepo.wrapped!,
        starsGainedComplete: false,
        starsAtYearStart: 200_000,
        firstReleaseThisYear: false,
        starMilestone: 1000,
        releasesCount: 1,
        newcomersCount: 80,
        returningCount: 20,
        newcomersPercent: 80,
        contributorSplitReliable: true,
      },
    };
    const opts = { theme: "aurora" as const, layout: "wrapped-og" as const, year: 2026, titleMode: "both" as const };
    const natural = estimateWrappedContentBottom(overflowing, opts, FIXTURE_NOW, true, false);
    const compactH = estimateWrappedContentBottom(overflowing, opts, FIXTURE_NOW, true, true);
    expect(natural).toBeGreaterThan(CARD_HEIGHT_WRAPPED_OG - 16);
    expect(compactH).toBeLessThan(CARD_HEIGHT_WRAPPED_OG - 16);
    const svg = renderCard(overflowing, opts, FIXTURE_NOW);
    expect(svg).toContain(`height="${CARD_HEIGHT_WRAPPED_OG}"`);
    expect(svg).toContain('font-size="30"'); // compact hero
    expect(svg).toContain("readme-badge-cards · project year story");
    expect(rasterise(svg).height).toBe(CARD_HEIGHT_WRAPPED_OG);
  });

  it("omits contributor block when split is missing or unreliable (never 0/0)", () => {
    const missing = renderWrappedCard(
      { ...fixtureQuietRepo, wrapped: { year: 2026 } },
      { theme: "minimal", year: 2026 },
      FIXTURE_NOW,
    );
    expect(missing).not.toContain("first-time");
    expect(missing).not.toContain("0 first-time");

    const unreliable = renderWrappedCard(
      {
        ...fixtureRepo,
        wrapped: {
          year: 2026,
          contributorSplitReliable: false,
          newcomersCount: 0,
          returningCount: 0,
          newcomersPercent: 0,
        },
      },
      { layout: "wrapped", year: 2026 },
      FIXTURE_NOW,
    );
    expect(unreliable).not.toContain("first-time");
  });

  it("still renders when most year stats are missing", () => {
    const svg = renderWrappedCard({ ...fixtureQuietRepo, wrapped: { year: 2026 } }, { theme: "minimal", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("A year in the project");
    rasterise(svg);
  });

  it("marks partial star history in tiles/footnote", () => {
    const svg = renderCard(fixtureWrappedPartial, { layout: "wrapped", theme: "dark", year: 2026 }, FIXTURE_NOW);
    expect(svg).toMatch(/partial history|Stars gained\*|Shipped |Crossed |first-time|A year/);
    rasterise(svg);
  });

  it("buckets activity and release marks", () => {
    const weeks = Array.from({ length: 52 }, (_, i) => ({ week: 1_700_000_000 + i * 604_800, total: i }));
    expect(bucketActivity(weeks, 26)).toHaveLength(26);
    expect(releaseBucketMarks(weeks, [weeks[10]!.week], 26).length).toBeGreaterThan(0);
  });

  it("keeps release marks below the ACTIVITY RHYTHM title (no overlap)", () => {
    const svg = renderCard(fixtureRepo, { theme: "aurora", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
    const title = [...svg.matchAll(/<text\b[^>]*>/g)].map((m) => m[0]).find((b) => b.includes('data-testid="rhythm-title"'));
    expect(title).toBeTruthy();
    const titleY = Number(/y="([\d.]+)"/.exec(title!)![1]);
    const marks = [...svg.matchAll(/<circle data-testid="release-mark"[^>]*>/g)].map((m) => m[0]);
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      const cy = Number(/cy="([\d.]+)"/.exec(mark)![1]);
      const r = Number(/r="([\d.]+)"/.exec(mark)![1]);
      // Top of the dot must be below the title baseline (plus a hair of descent).
      expect(cy - r).toBeGreaterThan(titleY + 1);
    }
  });
});
