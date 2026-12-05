import { describe, expect, it } from "vitest";
import { pickWrappedHeadline } from "../src/core/headline.js";
import type { WrappedYearData } from "../src/core/types.js";

const base: WrappedYearData = { year: 2026 };

describe("pickWrappedHeadline", () => {
  it("prioritizes star multiplier when ≥2× and complete", () => {
    const h = pickWrappedHeadline(
      { ...base, starsGained: 500, starsGainedComplete: true, starsAtYearStart: 250 },
      750,
    );
    expect(h.kind).toBe("stars_multiplier");
    expect(h.text).toBe("Stars grew 3× this year");
  });

  it("uses first release when no multiplier", () => {
    const h = pickWrappedHeadline(
      { ...base, starsGained: 10, starsGainedComplete: true, starsAtYearStart: 100, firstReleaseThisYear: true, releasesCount: 1 },
      110,
    );
    expect(h.kind).toBe("first_release");
  });

  it("uses community influx only when split is reliable", () => {
    const good = pickWrappedHeadline(
      {
        ...base,
        contributorSplitReliable: true,
        newcomersCount: 6,
        returningCount: 2,
        newcomersPercent: 75,
        commitWeeks: [{ week: 1, total: 50 }],
        releasesCount: 3,
        starsGained: 80,
      },
      500,
    );
    expect(good.kind).toBe("community_influx");

    const unreliable = pickWrappedHeadline(
      {
        ...base,
        contributorSplitReliable: false,
        newcomersCount: 6,
        returningCount: 2,
        newcomersPercent: 75,
        commitWeeks: [{ week: 1, total: 50 }],
        releasesCount: 3,
        starsGained: 80,
        starMilestone: undefined,
      },
      500,
    );
    expect(unreliable.kind).not.toBe("community_influx");
  });

  it("uses crossed-stars and shipped-releases mid-tier before fallback", () => {
    const crossed = pickWrappedHeadline(
      {
        ...base,
        starsGained: 200,
        starsGainedComplete: true,
        starsAtYearStart: 900,
        starMilestone: 1000,
        releasesCount: 1,
        commitWeeks: Array.from({ length: 20 }, (_, i) => ({ week: i, total: 10 })),
      },
      1100,
    );
    expect(crossed.kind).toBe("crossed_stars");
    expect(crossed.text).toBe("Crossed 1k stars this year");

    const shipped = pickWrappedHeadline(
      {
        ...base,
        starsGained: 200,
        starsGainedComplete: true,
        starsAtYearStart: 900,
        releasesCount: 5,
        commitWeeks: Array.from({ length: 20 }, (_, i) => ({ week: i, total: 10 })),
      },
      1100,
    );
    expect(shipped.kind).toBe("shipped_releases");
    expect(shipped.text).toBe("Shipped 5 releases this year");
  });

  it("uses quiet maintenance when activity is low", () => {
    const h = pickWrappedHeadline(
      {
        ...base,
        starsGained: 5,
        starsGainedComplete: true,
        starsAtYearStart: 100,
        releasesCount: 0,
        commitWeeks: [{ week: 1, total: 2 }],
        newcomersCount: 0,
        returningCount: 1,
        contributorSplitReliable: true,
      },
      105,
    );
    expect(h.kind).toBe("quiet_maintenance");
  });

  it("falls back to a fixed neutral sentence", () => {
    const h = pickWrappedHeadline(
      {
        ...base,
        starsGained: 200,
        starsGainedComplete: true,
        starsAtYearStart: 800,
        releasesCount: 1,
        commitWeeks: Array.from({ length: 20 }, (_, i) => ({ week: i, total: 10 })),
        newcomersCount: 2,
        returningCount: 10,
        newcomersPercent: 17,
        contributorSplitReliable: true,
      },
      1000,
    );
    expect(h.kind).toBe("fallback");
    expect(h.text).toBe("A year in the project");
  });
});
