import { formatNumber } from "./format.js";
import type { WrappedYearData } from "./types.js";

/**
 * Fixed, prioritized year-conclusion patterns (highest first).
 *
 * 1. Star-growth multiplier (≥2×, complete)
 * 2. First release ever this year
 * 3. Community influx (reliable newcomer majority)
 * 4. Crossed N stars (milestone this year)
 * 5. Shipped N releases (N ≥ 2)
 * 6. Quiet maintenance
 * 7. Neutral fallback
 */
export type HeadlineKind =
  | "stars_multiplier"
  | "first_release"
  | "community_influx"
  | "crossed_stars"
  | "shipped_releases"
  | "quiet_maintenance"
  | "fallback";

export interface Headline {
  kind: HeadlineKind;
  text: string;
  detail?: string;
}

function isQuiet(w: WrappedYearData): boolean {
  if (!w.commitWeeks) return false;
  const commits = w.commitWeeks.reduce((s, x) => s + x.total, 0);
  const releases = w.releasesCount ?? 0;
  const gained = w.starsGained ?? 0;
  return commits < 40 && releases <= 1 && gained < 50;
}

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

  // 3. Community influx — only when newcomer split is reliable
  const newcomers = w.newcomersCount ?? 0;
  const yearActive = newcomers + (w.returningCount ?? 0);
  if (
    w.contributorSplitReliable === true &&
    w.newcomersCount !== undefined &&
    newcomers >= 2 &&
    yearActive > 0 &&
    newcomers / yearActive >= 0.5
  ) {
    return {
      kind: "community_influx",
      text: "A year the community showed up",
      detail: `${newcomers} first-time · ${w.newcomersPercent ?? 0}% of contributors`,
    };
  }

  // 4. Crossed N stars
  if (w.starMilestone) {
    const label = w.starMilestone >= 1000 ? formatNumber(w.starMilestone) : String(w.starMilestone);
    return {
      kind: "crossed_stars",
      text: `Crossed ${label} stars this year`,
      detail:
        w.starsGained !== undefined
          ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " · partial history" : ""}`
          : `${formatNumber(endStars)} stars now`,
    };
  }

  // 5. Shipped N releases (ordinary good shipping year)
  if (w.releasesCount !== undefined && w.releasesCount >= 2) {
    return {
      kind: "shipped_releases",
      text: `Shipped ${w.releasesCount} releases this year`,
      detail:
        w.starsGained !== undefined
          ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " · partial history" : ""}`
          : undefined,
    };
  }

  // 6. Quiet maintenance
  if (isQuiet(w)) {
    return {
      kind: "quiet_maintenance",
      text: "A quiet maintenance year",
      detail: endStars > 0 ? `${formatNumber(endStars)} stars now` : undefined,
    };
  }

  // 7. Neutral fallback
  return {
    kind: "fallback",
    text: "A year in the project",
    detail:
      w.starsGained !== undefined
        ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " · partial history" : ""}`
        : `${formatNumber(endStars)} stars now`,
  };
}
