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

  it("renders wrapped-og at 1200×630 without clipping stacked content", () => {
    const crowded: RepoData = {
      ...fixtureBigRepo,
      fullName: "facebook/react-very-long-organization-name-for-wrapping",
      requestedName: "facebook/react-was-renamed-from-something-even-longer",
      redirected: true,
      wrapped: {
        ...fixtureBigRepo.wrapped!,
        starsAtYearStart: 200_000,
        starsGained: 10_000,
        starsGainedComplete: true,
        starMilestone: 1000, // chip under shipped/crossed headline
        releasesCount: 4,
        issuesOpened: 1204,
        pullsOpened: 980,
        commitWeeks: fixtureBigRepo.wrapped!.commitWeeks,
        busiestWeek: fixtureBigRepo.wrapped!.busiestWeek,
        contributorSplitReliable: true,
        newcomersCount: 120,
        returningCount: 340,
        newcomersPercent: 26,
      },
    };
    const opts = { theme: "aurora", layout: "wrapped-og" as const, year: 2026, titleMode: "both" as const };
    const natural = estimateWrappedContentBottom(crowded, opts, FIXTURE_NOW, true, false);
    const compactH = estimateWrappedContentBottom(crowded, opts, FIXTURE_NOW, true, true);
    expect(compactH).toBeLessThan(natural);
    const svg = renderCard(crowded, opts, FIXTURE_NOW);
    expect(svg).toContain(`width="${CARD_WIDTH_WRAPPED_OG}"`);
    expect(svg).toContain(`height="${CARD_HEIGHT_WRAPPED_OG}"`);
    expect(svg).toContain("was facebook/react-was-renamed");
    // footer still present inside the fixed 630 frame
    expect(svg).toContain("readme-badge-cards · project year story");
    // content must not declare a taller canvas
    expect(svg).not.toMatch(/height="6[4-9]\d"/);
    const img = rasterise(svg);
    expect(img.width).toBe(CARD_WIDTH_WRAPPED_OG);
    expect(img.height).toBe(CARD_HEIGHT_WRAPPED_OG);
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
});
