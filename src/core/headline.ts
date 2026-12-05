import { formatNumber } from "./format.js";
import type { WrappedYearData } from "./types.js";

/**
 * Fixed, prioritized year-conclusion patterns (highest first).
 * Never free-form — pick the first pattern the data supports.
 *
 * 1. Star-growth multiplier (complete history, ≥2×)
 * 2. First release ever shipped this year
 * 3. Community influx (newcomers ≥50% and ≥2 newcomers)
 * 4. Quiet maintenance year
 * 5. Neutral fallback
 */
export type HeadlineKind =
  | "stars_multiplier"
  | "first_release"
  | "community_influx"
  | "quiet_maintenance"
  | "fallback";

export interface Headline {
  kind: HeadlineKind;
  /** Primary hero line. */
  text: string;
  /** Optional supporting detail under the hero. */
  detail?: string;
}

function isQuiet(w: WrappedYearData): boolean {
  // Only call a year "quiet" when we actually have activity signal — missing data is not quiet.
  if (!w.commitWeeks) return false;
  const commits = w.commitWeeks.reduce((s, x) => s + x.total, 0);
  const releases = w.releasesCount ?? 0;
  const gained = w.starsGained ?? 0;
  return commits < 40 && releases <= 1 && gained < 50;
}

/**
 * Pick a fixed-pattern year conclusion for the Wrapped hero.
 * `endStars` is the current repo star total (for multiplier / detail).
 */
export function pickWrappedHeadline(w: WrappedYearData | undefined, endStars: number): Headline {
  if (!w) {
    return { kind: "fallback", text: "A year in the project", detail: `${formatNumber(endStars)} stars now` };
  }

  // 1. Star-growth multiplier
  if (
    w.starsGainedComplete &&
    w.starsAtYearStart !== undefined &&
    w.starsAtYearStart > 0 &&
    w.starsGained !== undefined
  ) {
    const mult = endStars / w.starsAtYearStart;
    if (mult >= 2) {
      const rounded = mult >= 10 ? Math.round(mult) : Math.round(mult * 10) / 10;
      return {
        kind: "stars_multiplier",
        text: `Stars grew ${rounded}× this year`,
        detail: `${formatNumber(w.starsAtYearStart)} → ${formatNumber(endStars)}`,
      };
    }
  }

  // 2. First release
  if (w.firstReleaseThisYear) {
    return {
      kind: "first_release",
      text: "The year of the first release",
      detail: w.releasesCount && w.releasesCount > 1 ? `${w.releasesCount} releases shipped` : undefined,
    };
  }

  // 3. Community influx
  const newcomers = w.newcomersCount ?? 0;
  const yearActive = newcomers + (w.returningCount ?? 0);
  if (newcomers >= 2 && yearActive > 0 && newcomers / yearActive >= 0.5) {
    return {
      kind: "community_influx",
      text: "A year the community showed up",
      detail: `${newcomers} first-time · ${w.newcomersPercent ?? 0}% of contributors`,
    };
  }

  // 4. Quiet maintenance
  if (isQuiet(w)) {
    return {
      kind: "quiet_maintenance",
      text: "A quiet maintenance year",
      detail: endStars > 0 ? `${formatNumber(endStars)} stars now` : undefined,
    };
  }

  // 5. Neutral fallback
  return {
    kind: "fallback",
    text: "A year in the project",
    detail:
      w.starsGained !== undefined
        ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " · partial history" : ""}`
        : `${formatNumber(endStars)} stars now`,
  };
}
