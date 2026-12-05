import { describe, expect, it } from "vitest";
import {
  clampYear,
  filterWeeksForYear,
  pickBusiestWeek,
  rankContributorsForYear,
  summariseStarsForYear,
  weekLabel,
  weekOverlapsYear,
  yearUnixRange,
} from "../src/core/year.js";

describe("year helpers", () => {
  it("computes UTC year bounds", () => {
    const { start, endExclusive } = yearUnixRange(2026);
    expect(new Date(start * 1000).toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(new Date(endExclusive * 1000).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("detects week overlap across year boundary", () => {
    const last2025 = Date.UTC(2025, 11, 28) / 1000; // Sunday Dec 28 2025
    expect(weekOverlapsYear(last2025, 2025)).toBe(true);
    expect(weekOverlapsYear(last2025, 2026)).toBe(true);
    expect(weekOverlapsYear(Date.UTC(2026, 5, 7) / 1000, 2026)).toBe(true);
    expect(weekOverlapsYear(Date.UTC(2026, 5, 7) / 1000, 2025)).toBe(false);
  });

  it("summarises star gains and completeness", () => {
    const start = Date.UTC(2026, 0, 4) / 1000; // first Sunday of 2026-ish
    const weeks = Array.from({ length: 10 }, (_, i) => ({ week: start + i * 604_800, total: 10 }));
    const full = summariseStarsForYear(weeks, 2026, 500);
    expect(full.starsGained).toBe(100);
    expect(full.starsGainedComplete).toBe(true);
    expect(full.starsAtYearStart).toBe(400);

    const partial = summariseStarsForYear(weeks.slice(-3), 2026, 500);
    expect(partial.starsGained).toBe(30);
    expect(partial.starsGainedComplete).toBe(false);
    expect(partial.starsAtYearStart).toBeUndefined();
  });

  it("labels weeks and picks the busiest", () => {
    const w = Date.UTC(2026, 2, 8) / 1000; // Sun Mar 8
    expect(weekLabel(w)).toMatch(/^Mar /);
    const busy = pickBusiestWeek(
      [
        { week: w, total: 3 },
        { week: w + 604_800, total: 12 },
        { week: w + 2 * 604_800, total: 5 },
      ],
      2026,
    );
    expect(busy?.commits).toBe(12);
  });

  it("ranks contributors for a year", () => {
    const jan = Date.UTC(2026, 0, 4) / 1000;
    const ranked = rankContributorsForYear(
      [
        { login: "a", weeks: [{ w: jan, c: 5 }, { w: jan + 604_800, c: 5 }] },
        { login: "b", weeks: [{ w: jan, c: 20 }] },
        { login: "c", weeks: [{ w: Date.UTC(2025, 0, 5) / 1000, c: 100 }] },
      ],
      2026,
      2,
    );
    expect(ranked.map((c) => c.login)).toEqual(["b", "a"]);
    expect(ranked[0]!.contributions).toBe(20);
  });

  it("clamps year", () => {
    expect(clampYear(1999, 2026)).toBe(2008);
    expect(clampYear(3000, 2026)).toBe(2027);
    expect(filterWeeksForYear([{ week: Date.UTC(2026, 5, 1) / 1000 }], 2026)).toHaveLength(1);
  });
});
