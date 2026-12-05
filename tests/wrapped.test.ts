import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { CARD_WIDTH_WRAPPED, bucketActivity, renderCard, renderWrappedCard } from "../src/core/index.js";
import { fixtureQuietRepo, fixtureRepo, fixtureWrappedPartial, FIXTURE_NOW } from "../scripts/fixtures.js";
import { parseOptions } from "../src/params.js";

const rasterise = (svg: string) => new Resvg(svg).render();

describe("layout=wrapped", () => {
  it("parses wrapped layout and year", () => {
    const o = parseOptions(new URLSearchParams("layout=wrapped&year=2025"));
    expect(o.layout).toBe("wrapped");
    expect(o.year).toBe(2025);
  });

  it("rejects bad year", () => {
    expect(() => parseOptions(new URLSearchParams("year=nope"))).toThrow(/year/);
  });

  it("renders a distinctive year card", () => {
    const svg = renderCard(fixtureRepo, { theme: "aurora", layout: "wrapped", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("2026");
    expect(svg).toContain("YJxyzxyz/readme-badge-cards");
    expect(svg).toContain("stars gained in 2026");
    expect(svg).toContain("ACTIVITY RHYTHM");
    expect(svg).toContain("Issues opened");
    expect(svg).toContain("PRs opened");
    expect(svg).toContain("Releases");
    expect(svg).toContain("TOP CONTRIBUTORS");
    expect(svg).toContain(`width="${CARD_WIDTH_WRAPPED}"`);
    const img = rasterise(svg);
    expect(img.width).toBe(CARD_WIDTH_WRAPPED);
    expect(img.height).toBeGreaterThan(280);
  });

  it("still renders when most year stats are missing", () => {
    const svg = renderWrappedCard(fixtureQuietRepo, { theme: "minimal", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain("REPO WRAPPED");
    expect(svg).toContain("growth unavailable");
    expect(svg).toContain("Stars now");
    rasterise(svg);
  });

  it("marks partial star history", () => {
    const svg = renderCard(fixtureWrappedPartial, { layout: "wrapped", theme: "dark", year: 2026 }, FIXTURE_NOW);
    expect(svg).toContain("partial history");
    rasterise(svg);
  });

  it("buckets activity for the rhythm chart", () => {
    const weeks = Array.from({ length: 52 }, (_, i) => ({ week: i, total: i }));
    expect(bucketActivity(weeks, 26)).toHaveLength(26);
    expect(bucketActivity(weeks.slice(0, 10), 26)).toHaveLength(10);
  });
});
