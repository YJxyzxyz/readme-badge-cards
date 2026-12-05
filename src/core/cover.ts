import type { StarWeek } from "./types.js";
import { formatUtcDate } from "./format.js";

/** One published GitHub Release (non-draft), oldest → newest after sorting. */
export interface CoverRelease {
  tag: string;
  /** ISO date `YYYY-MM-DD` (UTC calendar day of published_at/created_at). */
  date: string;
}

export type CoverStructure = "volume" | "split" | "severed" | "maiden";

export interface CoverArc {
  structure: CoverStructure;
  /** Absolute-date sentence (never relative “N days ago”). */
  sentence: string;
  /** Stars already present before the first history week (current − window sum). */
  baselineStars: number;
  /** Cumulative stars at each history week, ending at `currentStars`. */
  cumulative: number[];
  currentStars: number;
  releases: CoverRelease[];
  history: StarWeek[];
  /** True when star history is shorter than we hoped / empty. */
  historyPartial: boolean;
  /** Largest inter-release gap in days, when ≥ 2 releases. */
  maxGapDays?: number;
  /** Days from last release to `now` (UTC calendar). */
  daysSinceLastRelease?: number;
  lastRelease?: CoverRelease;
}

const DAY_MS = 86_400_000;

/** UTC calendar day `YYYY-MM-DD` from an ISO timestamp. */
export function isoDay(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 0;
  return Math.round((db - da) / DAY_MS);
}

/** Absolute English date like `Nov 30, 2026` (UTC). */
export function formatCoverDate(isoDayStr: string): string {
  const formatted = formatUtcDate(`${isoDayStr}T00:00:00.000Z`);
  return formatted ?? isoDayStr;
}

export function buildCumulative(history: StarWeek[], currentStars: number): { baseline: number; cumulative: number[] } {
  const windowSum = history.reduce((s, w) => s + Math.max(0, w.total), 0);
  let baseline = currentStars - windowSum;
  if (baseline < 0) baseline = 0;
  const cumulative: number[] = [];
  let running = baseline;
  for (const w of history) {
    running += Math.max(0, w.total);
    cumulative.push(running);
  }
  if (cumulative.length && cumulative[cumulative.length - 1] !== currentStars) {
    // Snap last point to the live total so the deck ends at the true count.
    cumulative[cumulative.length - 1] = currentStars;
  }
  return { baseline, cumulative };
}

export function findMaxReleaseGap(releases: CoverRelease[]): { days: number; from?: CoverRelease; to?: CoverRelease } {
  if (releases.length < 2) return { days: 0 };
  let best = { days: 0, from: releases[0], to: releases[1] };
  for (let i = 1; i < releases.length; i++) {
    const days = daysBetween(releases[i - 1]!.date, releases[i]!.date);
    if (days > best.days) best = { days, from: releases[i - 1], to: releases[i] };
  }
  return best;
}

/**
 * Place fixed-width release blocks on a calendar axis.
 * Same-day releases fan out locally; packing never shifts later releases across a quiet gap.
 */
export function placeReleaseXs(
  dates: string[],
  x0: number,
  x1: number,
  t0: number,
  t1: number,
  blockW: number,
): number[] {
  if (!dates.length) return [];
  const span = Math.max(1, t1 - t0);
  const xs = dates.map((d) => {
    const t = Date.parse(`${d}T00:00:00Z`) / 1000;
    return x0 + ((t - t0) / span) * (x1 - x0);
  });

  // Fan out same-day groups only (local), without cascading into later quiet gaps.
  let i = 0;
  while (i < dates.length) {
    let j = i + 1;
    while (j < dates.length && dates[j] === dates[i]) j++;
    const count = j - i;
    if (count > 1) {
      const base = xs[i]!;
      for (let k = 0; k < count; k++) xs[i + k] = base + k * (blockW + 1);
      // If the fan-out would invade the next distinct day, compress toward the base instead of pushing it.
      if (j < dates.length) {
        const nextLimit = xs[j]! - blockW - 1;
        const last = xs[j - 1]!;
        if (last > nextLimit) {
          const room = Math.max(0, nextLimit - base);
          const step = count > 1 ? room / (count - 1) : 0;
          for (let k = 0; k < count; k++) xs[i + k] = base + k * step;
        }
      }
    }
    i = j;
  }
  return xs;
}

function utcToday(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Pick the cover structure from evidence.
 * Prefer quiet-after-last-release (split), then a long mid-history gap (severed),
 * then a short/new arc (maiden), else continuous shipping volume.
 */
export function classifyCoverStructure(
  releases: CoverRelease[],
  history: StarWeek[],
  currentStars: number,
  now: Date,
  opts: { historyIncomplete?: boolean } = {},
): CoverStructure {
  const today = utcToday(now);
  const last = releases[releases.length - 1];
  const trailing = last ? daysBetween(last.date, today) : 0;
  const gap = findMaxReleaseGap(releases);

  // Severed wins when the longest hole is inside the release chain (not only trailing silence).
  if (gap.days >= 365 && releases.length >= 6 && gap.days >= trailing) {
    return "severed";
  }

  // Split: long silence after the last release is the dominant story.
  if (last && trailing >= 365 && releases.length >= 3) {
    return "split";
  }

  // Maiden: young project — never because star history was truncated/empty.
  const first = releases[0];
  const releaseAgeDays = first ? daysBetween(first.date, today) : undefined;
  const historyTrustworthy = !opts.historyIncomplete && history.length >= 8;
  const historyAgeDays = historyTrustworthy ? history.length * 7 : undefined;
  const ageDays = releaseAgeDays ?? historyAgeDays;

  if (currentStars < 500) {
    if (ageDays !== undefined && ageDays < 500) return "maiden";
    if (ageDays === undefined && !opts.historyIncomplete) return "maiden";
  }
  if (releases.length > 0 && releases.length <= 3 && ageDays !== undefined && ageDays < 400) {
    return "maiden";
  }
  if (releases.length <= 2 && historyTrustworthy && history.length < 26 && currentStars < 2_000) {
    return "maiden";
  }

  return "volume";
}

export function buildCoverSentence(
  structure: CoverStructure,
  releases: CoverRelease[],
  currentStars: number,
  history: StarWeek[],
  now: Date,
): string {
  const last = releases[releases.length - 1];
  const gap = findMaxReleaseGap(releases);

  if (structure === "split" && last) {
    return `Quiet since ${last.tag} on ${formatCoverDate(last.date)}.`;
  }
  if (structure === "severed" && gap.from && gap.to && gap.days > 0) {
    return `Cut by silence: ${gap.days} days with no release between ${gap.from.tag} (${formatCoverDate(gap.from.date)}) and ${gap.to.tag} (${formatCoverDate(gap.to.date)}).`;
  }
  if (structure === "maiden") {
    if (last) return `Maiden voyage: latest release ${last.tag} on ${formatCoverDate(last.date)}.`;
    return `Maiden voyage: ${currentStars.toLocaleString("en-US")} stars and climbing.`;
  }
  // volume / still shipping
  if (last) {
    return `Still shipping: ${last.tag} landed ${formatCoverDate(last.date)}.`;
  }
  if (history.length) {
    return `Still growing: ${currentStars.toLocaleString("en-US")} stars on the deck.`;
  }
  return `Project cover for a repository with ${currentStars.toLocaleString("en-US")} stars.`;
}

/** Build the cover arc model from raw repo evidence. */
export function buildCoverArc(input: {
  history: StarWeek[];
  releases: CoverRelease[];
  currentStars: number;
  now?: Date;
  /** True when star history was truncated, timed out, or otherwise incomplete. */
  historyIncomplete?: boolean;
}): CoverArc {
  const now = input.now ?? new Date();
  const releases = [...input.releases].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.tag.localeCompare(b.tag)));
  const { baseline, cumulative } = buildCumulative(input.history, input.currentStars);
  const historyIncomplete = Boolean(input.historyIncomplete) || input.history.length < 2;
  const structure = classifyCoverStructure(releases, input.history, input.currentStars, now, {
    historyIncomplete,
  });
  const gap = findMaxReleaseGap(releases);
  const last = releases[releases.length - 1];
  const daysSinceLastRelease = last ? daysBetween(last.date, utcToday(now)) : undefined;
  let sentence = buildCoverSentence(structure, releases, input.currentStars, input.history, now);
  if (historyIncomplete && input.history.length < 52) {
    sentence = `${sentence} Star history incomplete.`;
  }

  return {
    structure,
    sentence,
    baselineStars: baseline,
    cumulative,
    currentStars: input.currentStars,
    releases,
    history: input.history,
    historyPartial: historyIncomplete || input.history.length < 52,
    maxGapDays: gap.days || undefined,
    daysSinceLastRelease,
    lastRelease: last,
  };
}
