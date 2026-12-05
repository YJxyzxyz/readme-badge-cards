import type { ActivityWeek, Contributor, StarWeek, WrappedYearData } from "./types.js";

const WEEK_SECS = 604_800;
const DAY_SECS = 86_400;

/** UTC year bounds as unix seconds `[start, endExclusive)`. */
export function yearUnixRange(year: number): { start: number; endExclusive: number } {
  const start = Date.UTC(year, 0, 1) / 1000;
  const endExclusive = Date.UTC(year + 1, 0, 1) / 1000;
  return { start, endExclusive };
}

/**
 * Assign a Sunday-based week to exactly one calendar year: the UTC year of that Sunday.
 * Boundary weeks (e.g. Dec 28 → Jan 3) count only in the Sunday's year — never both.
 */
export function yearOfWeek(weekUnix: number): number {
  return new Date(weekUnix * 1000).getUTCFullYear();
}

/** True when this Sunday-week is assigned to `year` (exclusive membership). */
export function weekBelongsToYear(weekUnix: number, year: number): boolean {
  return Number.isFinite(weekUnix) && yearOfWeek(weekUnix) === year;
}

/** @deprecated use weekBelongsToYear — kept name for call-site clarity in filters. */
export function weekOverlapsYear(weekUnix: number, year: number): boolean {
  return weekBelongsToYear(weekUnix, year);
}

/** Filter Sunday-based weeks belonging to `year`, oldest → newest preserved. */
export function filterWeeksForYear<T extends { week: number }>(weeks: T[], year: number): T[] {
  return weeks.filter((w) => weekBelongsToYear(w.week, year));
}

/** First Sunday on or after 1 Jan of `year` (UTC) — the first week that belongs to that year. */
export function firstSundayOfYear(year: number): number {
  const jan1 = Date.UTC(year, 0, 1);
  const dow = new Date(jan1).getUTCDay(); // 0 = Sunday
  const addDays = dow === 0 ? 0 : 7 - dow;
  return jan1 / 1000 + addDays * DAY_SECS;
}

/**
 * Sum star gains for weeks belonging to `year`.
 * `complete` is true only when history includes the first Sunday of that year
 * (oldest week on or before that Sunday) — so Jan 1 being a Sunday cannot
 * falsely pass when history only reaches Jan 8.
 */
export function summariseStarsForYear(
  history: StarWeek[],
  year: number,
  currentStars: number,
): Pick<WrappedYearData, "starsGained" | "starsGainedComplete" | "starsAtYearStart"> {
  const inYear = filterWeeksForYear(history, year);
  if (!inYear.length) return {};

  const gained = inYear.reduce((sum, w) => sum + Math.max(0, w.total), 0);
  const oldest = Math.min(...history.map((w) => w.week));
  const first = firstSundayOfYear(year);
  const complete = oldest <= first;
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
  const end = new Date((weekUnix + 6 * DAY_SECS) * 1000);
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

export interface ContributorYearRow {
  login: string;
  avatarUrl?: string;
  weeks: { w: number; c: number }[];
}

export interface ContributorYearBreakdown {
  /** Contributors with commits in `year`, ranked by those commits. */
  ranked: Contributor[];
  newcomers: number;
  returning: number;
  /** Share of year-active contributors who are newcomers, 0–100. */
  newcomersPercent: number;
}

/**
 * From `stats/contributors` weekly rows, rank by commits in `year` and
 * split newcomers (no commits before `year`) vs returning.
 */
export function analyseContributorsForYear(
  rows: ContributorYearRow[],
  year: number,
  limit: number,
): ContributorYearBreakdown {
  const scored = rows
    .map((row) => {
      let inYear = 0;
      let before = 0;
      for (const wk of row.weeks) {
        const c = Math.max(0, wk.c);
        if (!c) continue;
        if (weekBelongsToYear(wk.w, year)) inYear += c;
        else if (yearOfWeek(wk.w) < year) before += c;
      }
      return {
        login: row.login,
        avatarUrl: row.avatarUrl,
        contributions: inYear,
        isNewcomer: inYear > 0 && before === 0,
      };
    })
    .filter((c) => c.contributions > 0);

  const newcomers = scored.filter((c) => c.isNewcomer).length;
  const returning = scored.length - newcomers;
  const ranked = [...scored]
    .sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login))
    .slice(0, Math.max(1, limit))
    .map(({ login, avatarUrl, contributions }) => ({ login, avatarUrl, contributions }));

  return {
    ranked,
    newcomers,
    returning,
    newcomersPercent: scored.length ? Math.round((newcomers / scored.length) * 100) : 0,
  };
}

/** @deprecated prefer analyseContributorsForYear */
export function rankContributorsForYear(
  rows: ContributorYearRow[],
  year: number,
  limit: number,
): Contributor[] {
  return analyseContributorsForYear(rows, year, limit).ranked;
}

/** Clamp a calendar year into a sane public range. */
export function clampYear(year: number, nowYear = new Date().getUTCFullYear()): number {
  const y = Math.round(year);
  return Math.min(nowYear + 1, Math.max(2008, y));
}

/** Snap a unix timestamp to the Sunday (UTC) that starts its GitHub week. */
export function sundayOf(unixSeconds: number): number {
  const d = new Date(unixSeconds * 1000);
  const dow = d.getUTCDay();
  return Math.floor(unixSeconds / DAY_SECS) * DAY_SECS - dow * DAY_SECS;
}

/** Round star thresholds used for milestones. */
export const STAR_MILESTONES = [100, 500, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000] as const;

/** Highest milestone crossed during the year (start exclusive → end inclusive). */
export function crossedStarMilestone(startStars: number | undefined, endStars: number): number | undefined {
  if (startStars === undefined || !Number.isFinite(startStars) || !Number.isFinite(endStars)) return undefined;
  let hit: number | undefined;
  for (const m of STAR_MILESTONES) {
    if (startStars < m && endStars >= m) hit = m;
  }
  return hit;
}
