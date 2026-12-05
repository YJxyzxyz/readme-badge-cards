import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import {
  CARD_HEIGHT_WRAPPED_OG,
  CARD_WIDTH_WRAPPED,
  CARD_WIDTH_WRAPPED_OG,
  bucketActivity,
  releaseBucketMarks,
  renderCard,
  renderWrappedCard,
} from "../src/core/index.js";
import { fixtureBigRepo, fixtureQuietRepo, fixtureRepo, fixtureWrappedPartial, FIXTURE_NOW } from "../scripts/fixtures.js";
import { parseOptions } from "../src/params.js";

const rasterise = (svg: string) => new Resvg(svg).render();

describe("layout=wrapped", () => {
  it("parses wrapped, wrapped-og, and year", () => {
    expect(parseOptions(new URLSearchParams("layout=wrapped&year=2025")).layout).toBe("wrapped");
    expect(parseOptions(new URLSearchParams("layout=wrapped-og")).layout).toBe("wrapped-og");
    expect(parseOptions(new URLSearchParams("year=2025")).year).toBe(2025);
  });

  it("rejects bad year", () => {
    expect(() => parseOptions(new URLSearchParams("year=nope"))).toThrow(/year/);
  });

  it("renders a conclusion hero, subtitle, rhythm releases, and newcomer counts", () => {
    const svg = renderCard(
      fixtureBigRepo,
      { theme: "aurora", layout: "wrapped", year: 2026, titleMode: "both" },
      FIXTURE_NOW,
    );
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("2026");
    expect(svg).toContain("was facebook/react");
    expect(svg).toMatch(/Stars grew .+× this year/);
    expect(svg).toContain("ACTIVITY RHYTHM");
    expect(svg).toContain("first-time");
    expect(svg).toContain("returning");
    expect(svg).not.toContain("TOP CONTRIBUTORS");
    expect(svg).not.toContain("stars at year-end");
    expect(svg).toContain(`width="${CARD_WIDTH_WRAPPED}"`);
    const img = rasterise(svg);
    expect(img.width).toBe(CARD_WIDTH_WRAPPED);
  });

  it("renders wrapped-og at 1200×630", () => {
    const svg = renderCard(fixtureRepo, { theme: "dark", layout: "wrapped-og", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain(`width="${CARD_WIDTH_WRAPPED_OG}"`);
    expect(svg).toContain(`height="${CARD_HEIGHT_WRAPPED_OG}"`);
    const img = rasterise(svg);
    expect(img.width).toBe(CARD_WIDTH_WRAPPED_OG);
    expect(img.height).toBe(CARD_HEIGHT_WRAPPED_OG);
  });

  it("still renders when most year stats are missing", () => {
    const svg = renderWrappedCard({ ...fixtureQuietRepo, wrapped: { year: 2026 } }, { theme: "minimal", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("A year in the project");
    expect(svg).not.toContain("stars at year-end");
    rasterise(svg);
  });

  it("marks partial star history in tiles/footnote", () => {
    const svg = renderCard(fixtureWrappedPartial, { layout: "wrapped", theme: "dark", year: 2026 }, FIXTURE_NOW);
    expect(svg).toMatch(/partial history|Stars gained\*/);
    rasterise(svg);
  });

  it("buckets activity and release marks", () => {
    const weeks = Array.from({ length: 52 }, (_, i) => ({ week: 1_700_000_000 + i * 604_800, total: i }));
    expect(bucketActivity(weeks, 26)).toHaveLength(26);
    const marks = releaseBucketMarks(weeks, [weeks[10]!.week, weeks[40]!.week], 26);
    expect(marks.length).toBeGreaterThan(0);
  });
});
