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
    expect(h.text).toBe("The year of the first release");
  });

  it("uses community influx next", () => {
    const h = pickWrappedHeadline(
      { ...base, newcomersCount: 6, returningCount: 2, newcomersPercent: 75, commitWeeks: [{ week: 1, total: 50 }], releasesCount: 3, starsGained: 80 },
      500,
    );
    expect(h.kind).toBe("community_influx");
    expect(h.text).toBe("A year the community showed up");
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
      },
      105,
    );
    expect(h.kind).toBe("quiet_maintenance");
    expect(h.text).toBe("A quiet maintenance year");
  });

  it("falls back to a fixed neutral sentence", () => {
    const h = pickWrappedHeadline(
      {
        ...base,
        starsGained: 200,
        starsGainedComplete: true,
        starsAtYearStart: 800,
        releasesCount: 4,
        commitWeeks: Array.from({ length: 20 }, (_, i) => ({ week: i, total: 10 })),
        newcomersCount: 2,
        returningCount: 10,
        newcomersPercent: 17,
      },
      1000,
    );
    expect(h.kind).toBe("fallback");
    expect(h.text).toBe("A year in the project");
  });
});
