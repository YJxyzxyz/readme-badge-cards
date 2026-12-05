import { describe, expect, it } from "vitest";
import {
  analyseContributorsForYear,
  isNewcomerContributor,
  clampYear,
  crossedStarMilestone,
  filterWeeksForYear,
  firstSundayOfYear,
  pickBusiestWeek,
  summariseStarsForYear,
  weekBelongsToYear,
  weekLabel,
  yearOfWeek,
  yearUnixRange,
} from "../src/core/year.js";

describe("year helpers", () => {
  it("computes UTC year bounds", () => {
    const { start, endExclusive } = yearUnixRange(2026);
    expect(new Date(start * 1000).toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(new Date(endExclusive * 1000).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("assigns boundary weeks to exactly one year (Sunday's year)", () => {
    const dec28_2025 = Date.UTC(2025, 11, 28) / 1000; // Sun Dec 28 2025 → Jan 3 2026
    expect(yearOfWeek(dec28_2025)).toBe(2025);
    expect(weekBelongsToYear(dec28_2025, 2025)).toBe(true);
    expect(weekBelongsToYear(dec28_2025, 2026)).toBe(false);
    expect(filterWeeksForYear([{ week: dec28_2025, total: 9 }], 2025)).toHaveLength(1);
    expect(filterWeeksForYear([{ week: dec28_2025, total: 9 }], 2026)).toHaveLength(0);
  });

  it("marks complete only when history covers the first Sunday of the year", () => {
    // 2023-01-01 was a Sunday
    expect(new Date(Date.UTC(2023, 0, 1)).getUTCDay()).toBe(0);
    expect(firstSundayOfYear(2023)).toBe(Date.UTC(2023, 0, 1) / 1000);

    const jan1 = firstSundayOfYear(2023);
    const jan8 = jan1 + 604_800;
    const full = Array.from({ length: 8 }, (_, i) => ({ week: jan1 + i * 604_800, total: 5 }));
    expect(summariseStarsForYear(full, 2023, 100).starsGainedComplete).toBe(true);

    const missingJan1 = Array.from({ length: 7 }, (_, i) => ({ week: jan8 + i * 604_800, total: 5 }));
    const partial = summariseStarsForYear(missingJan1, 2023, 100);
    expect(partial.starsGained).toBe(35);
    expect(partial.starsGainedComplete).toBe(false);
    expect(partial.starsAtYearStart).toBeUndefined();
  });

  it("summarises star gains for exclusive year weeks", () => {
    const start = firstSundayOfYear(2026);
    const weeks = Array.from({ length: 10 }, (_, i) => ({ week: start + i * 604_800, total: 10 }));
    const full = summariseStarsForYear(weeks, 2026, 500);
    expect(full.starsGained).toBe(100);
    expect(full.starsGainedComplete).toBe(true);
    expect(full.starsAtYearStart).toBe(400);
  });

  it("labels weeks and picks the busiest", () => {
    const w = Date.UTC(2026, 2, 8) / 1000;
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

  it("splits newcomers vs returning using lifetime total (not truncated weeks alone)", () => {
    const jan = firstSundayOfYear(2026);
    const prev = Date.UTC(2025, 11, 28) / 1000;
    const breakdown = analyseContributorsForYear(
      [
        { login: "new", total: 5, weeks: [{ w: jan, c: 5 }] },
        { login: "old", total: 12, weeks: [{ w: prev, c: 10 }, { w: jan, c: 2 }] },
        { login: "gone", total: 100, weeks: [{ w: prev, c: 100 }] },
      ],
      2026,
      5,
    );
    expect(breakdown.reliable).toBe(true);
    expect(breakdown.newcomers).toBe(1);
    expect(breakdown.returning).toBe(1);
    expect(breakdown.newcomersPercent).toBe(50);
    expect(breakdown.ranked.map((c) => c.login)).toEqual(["new", "old"]);
  });

  it("marks split unreliable when total shows prior work but weeks are truncated", () => {
    const jan = firstSundayOfYear(2026);
    const breakdown = analyseContributorsForYear(
      [
        // Looks like a newcomer from weeks alone, but lifetime total proves otherwise
        { login: "veteran", total: 500, weeks: [{ w: jan, c: 5 }] },
        { login: "new", total: 3, weeks: [{ w: jan, c: 3 }] },
      ],
      2026,
      5,
    );
    // veteran is returning (total >> in-year); new is newcomer — still reliable
    expect(breakdown.reliable).toBe(true);
    expect(breakdown.newcomers).toBe(1);
    expect(breakdown.returning).toBe(1);

    const unknown = analyseContributorsForYear(
      [{ login: "mystery", weeks: [{ w: jan, c: 5 }] }], // no total
      2026,
      5,
    );
    expect(unknown.reliable).toBe(false);
  });

  it("classifies newcomers from total vs in-year commits", () => {
    expect(isNewcomerContributor(10, 10)).toBe(true);
    expect(isNewcomerContributor(10, 12)).toBe(true);
    expect(isNewcomerContributor(10, 50)).toBe(false);
    expect(isNewcomerContributor(10, undefined)).toBe("unknown");
  });

  it("detects crossed star milestones", () => {
    expect(crossedStarMilestone(800, 1200)).toBe(1000);
    expect(crossedStarMilestone(1200, 1500)).toBeUndefined();
    expect(clampYear(1999, 2026)).toBe(2008);
  });
});
