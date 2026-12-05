import type { ActivityWeek, Contributor, StarWeek, WrappedYearData } from "./types.js";

const WEEK_SECS = 604_800;

/** UTC year bounds as unix seconds `[start, endExclusive)`. */
export function yearUnixRange(year: number): { start: number; endExclusive: number } {
  const start = Date.UTC(year, 0, 1) / 1000;
  const endExclusive = Date.UTC(year + 1, 0, 1) / 1000;
  return { start, endExclusive };
}

/** True when a Sunday-based week overlaps calendar year `year`. */
export function weekOverlapsYear(weekUnix: number, year: number): boolean {
  const { start, endExclusive } = yearUnixRange(year);
  const weekEnd = weekUnix + WEEK_SECS;
  return weekUnix < endExclusive && weekEnd > start;
}

/** Filter Sunday-based weeks that overlap `year`, oldest → newest preserved. */
export function filterWeeksForYear<T extends { week: number }>(weeks: T[], year: number): T[] {
  return weeks.filter((w) => Number.isFinite(w.week) && weekOverlapsYear(w.week, year));
}

/**
 * Sum star gains for weeks overlapping `year`.
 * `complete` is true when history reaches back to (or before) the first week of January.
 */
export function summariseStarsForYear(
  history: StarWeek[],
  year: number,
  currentStars: number,
): Pick<WrappedYearData, "starsGained" | "starsGainedComplete" | "starsAtYearStart"> {
  const inYear = filterWeeksForYear(history, year);
  if (!inYear.length) return {};

  const gained = inYear.reduce((sum, w) => sum + Math.max(0, w.total), 0);
  const { start } = yearUnixRange(year);
  // Complete if the oldest available week is on/before the first Sunday on or after Jan 1,
  // or any week starts at/before Jan 1 (covers the year start).
  const oldest = Math.min(...history.map((w) => w.week));
  const complete = oldest <= start + WEEK_SECS;
  const result: Pick<WrappedYearData, "starsGained" | "starsGainedComplete" | "starsAtYearStart"> = {
    starsGained: gained,
    starsGainedComplete: complete,
  };
  if (complete && Number.isFinite(currentStars) && currentStars >= gained) {
    result.starsAtYearStart = currentStars - gained;
  }
  return result;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Short label for a Sunday-based week, e.g. `Mar 10–16`. */
export function weekLabel(weekUnix: number): string {
  const start = new Date(weekUnix * 1000);
  const end = new Date((weekUnix + 6 * 86_400) * 1000);
  const sm = MONTHS[start.getUTCMonth()]!;
  const em = MONTHS[end.getUTCMonth()]!;
  const sd = start.getUTCDate();
  const ed = end.getUTCDate();
  if (sm === em) return `${sm} ${sd}–${ed}`;
  return `${sm} ${sd} – ${em} ${ed}`;
}

/** Pick the busiest commit week inside `year`. */
export function pickBusiestWeek(
  weeks: ActivityWeek[],
  year: number,
): WrappedYearData["busiestWeek"] | undefined {
  const inYear = filterWeeksForYear(weeks, year);
  if (!inYear.length) return undefined;
  let best = inYear[0]!;
  for (const w of inYear) {
    if (w.total > best.total) best = w;
  }
  if (best.total <= 0) return undefined;
  return { week: best.week, commits: best.total, label: weekLabel(best.week) };
}

/**
 * From `stats/contributors` weekly rows, rank by commits whose week overlaps `year`.
 * `weeks` entries are unix Sundays matching GitHub's shape.
 */
export function rankContributorsForYear(
  rows: { login: string; avatarUrl?: string; weeks: { w: number; c: number }[] }[],
  year: number,
  limit: number,
): Contributor[] {
  const scored = rows
    .map((row) => {
      const commits = row.weeks.reduce(
        (sum, wk) => sum + (weekOverlapsYear(wk.w, year) ? Math.max(0, wk.c) : 0),
        0,
      );
      return { login: row.login, avatarUrl: row.avatarUrl, contributions: commits };
    })
    .filter((c) => c.contributions > 0)
    .sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login));
  return scored.slice(0, Math.max(1, limit));
}

/** Clamp a calendar year into a sane public range. */
export function clampYear(year: number, nowYear = new Date().getUTCFullYear()): number {
  const y = Math.round(year);
  return Math.min(nowYear + 1, Math.max(2008, y));
}
