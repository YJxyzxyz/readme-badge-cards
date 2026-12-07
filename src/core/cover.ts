import type { StarWeek } from "./types.js";
import { formatUtcDate } from "./format.js";

/** One published GitHub Release (non-draft), oldest → newest after sorting. */
export interface CoverRelease {
  tag: string;
  /** ISO date `YYYY-MM-DD` (UTC calendar day of published_at/created_at). */
  date: string;
}

export type CoverStructure = "volume" | "split" | "severed" | "maiden";

/**
 * Hard boundaries (v0.6):
 *
 * - **severed**: ≥6 releases AND longest *internal* gap ≥365d AND that gap ≥ trailing silence.
 *   The cut is inside the chain (both sides have releases).
 * - **split** (transition: used to ship → went quiet): trailing silence ≥365d after last release,
 *   AND prior-shipping evidence (see `hasPriorShipping`). Present quiet alone is not enough.
 * - **maiden**: young project by release/history age — never because star history was truncated.
 * - **volume**: still shipping / continuous deck — default when no other structure wins.
 *
 * Incomplete/truncated/empty history never invents a transition and never forces maiden;
 * classification stays release-led when possible.
 */
export interface CoverClassifyResult {
  structure: CoverStructure;
  /** Short machine-readable / human-readable why this structure won. */
  reason: string;
  /** True when split carries a verified used-to-ship → quiet transition. */
  transition: boolean;
}

export interface CoverArc {
  structure: CoverStructure;
  /** Absolute-date sentence (never relative “N days ago”). */
  sentence: string;
  /** Classification explanation (also useful in tests / NOTES). */
  reason: string;
  /** Split transition with prior-shipping evidence. */
  transition: boolean;
  /** Stars already present before the first history week (current − window sum). */
  baselineStars: number;
  /** Cumulative stars at each history week, ending at `currentStars`. */
  cumulative: number[];
  currentStars: number;
  releases: CoverRelease[];
  history: StarWeek[];
  /** True when star history is shorter than we hoped / empty / incomplete. */
  historyPartial: boolean;
  /** Largest inter-release gap in days, when ≥ 2 releases. */
  maxGapDays?: number;
  /** Days from last release to `now` (UTC calendar). */
  daysSinceLastRelease?: number;
  lastRelease?: CoverRelease;
  /** First release in the chain (lineage start). */
  firstRelease?: CoverRelease;
  /** The release the reader should look at now (usually last; for severed, last after the cut). */
  lookAt?: CoverRelease;
  /** Severed / split turning-point edges when known. */
  turningFrom?: CoverRelease;
  turningTo?: CoverRelease;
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
 * Prior-shipping evidence for a split transition.
 * Quiet after one dump is not a transition — need a real shipping span before the silence.
 */
export function hasPriorShipping(releases: CoverRelease[]): boolean {
  if (releases.length < 3) return false;
  const first = releases[0]!;
  const last = releases[releases.length - 1]!;
  const shippingSpan = daysBetween(first.date, last.date);
  // At least two earlier releases and ≥180 days of shipping life before (and including) the last.
  return shippingSpan >= 180;
}

/**
 * Pick the cover structure from evidence (hard boundaries above).
 * Returns an explainable reason so tests and NOTES stay aligned with the code.
 */
export function classifyCoverStructureDetailed(
  releases: CoverRelease[],
  history: StarWeek[],
  currentStars: number,
  now: Date,
  opts: { historyIncomplete?: boolean } = {},
): CoverClassifyResult {
  const today = utcToday(now);
  const last = releases[releases.length - 1];
  const trailing = last ? daysBetween(last.date, today) : 0;
  const gap = findMaxReleaseGap(releases);
  const prior = hasPriorShipping(releases);

  // Severed wins when the longest hole is inside the release chain (not only trailing silence).
  if (gap.days >= 365 && releases.length >= 6 && gap.days >= trailing) {
    return {
      structure: "severed",
      reason: `internal gap ${gap.days}d ≥365 between ${gap.from?.tag ?? "?"} and ${gap.to?.tag ?? "?"} (≥ trailing ${trailing}d; ${releases.length} releases)`,
      transition: false,
    };
  }

  // Split transition: long trailing silence AND prior shipping evidence.
  // Incomplete history must not invent a transition — but release-led prior shipping is enough.
  if (last && trailing >= 365 && prior) {
    return {
      structure: "split",
      reason: `trailing silence ${trailing}d after ${last.tag} with prior shipping (${releases.length} releases, span ≥180d)`,
      transition: true,
    };
  }

  // Quiet-looking present without prior shipping → not a transition.
  if (last && trailing >= 365 && !prior) {
    // Fall through to maiden/volume with an explicit non-transition path.
  }

  // Maiden: young project — never because star history was truncated/empty.
  const first = releases[0];
  const releaseAgeDays = first ? daysBetween(first.date, today) : undefined;
  const historyTrustworthy = !opts.historyIncomplete && history.length >= 8;
  const historyAgeDays = historyTrustworthy ? history.length * 7 : undefined;
  const ageDays = releaseAgeDays ?? historyAgeDays;

  if (currentStars < 500) {
    if (ageDays !== undefined && ageDays < 500) {
      return {
        structure: "maiden",
        reason: `young/low-stars (stars=${currentStars}, age≈${ageDays}d)`,
        transition: false,
      };
    }
    if (ageDays === undefined && !opts.historyIncomplete) {
      return {
        structure: "maiden",
        reason: `low stars (${currentStars}) without trustworthy age evidence`,
        transition: false,
      };
    }
  }
  if (releases.length > 0 && releases.length <= 3 && ageDays !== undefined && ageDays < 400) {
    return {
      structure: "maiden",
      reason: `few releases (${releases.length}) and age≈${ageDays}d <400`,
      transition: false,
    };
  }
  if (releases.length <= 2 && historyTrustworthy && history.length < 26 && currentStars < 2_000) {
    return {
      structure: "maiden",
      reason: `short trustworthy history (${history.length}w) and ≤2 releases`,
      transition: false,
    };
  }

  // Trailing quiet without prior shipping: still volume (or thin volume), not a fake transition.
  if (last && trailing >= 365 && !prior) {
    return {
      structure: "volume",
      reason: `trailing quiet ${trailing}d but no prior-shipping evidence — not a split transition`,
      transition: false,
    };
  }

  return {
    structure: "volume",
    reason: last
      ? `still shipping (trailing ${trailing}d after ${last.tag}; no severed/split/maiden rule matched)`
      : `continuous deck without release turning points`,
    transition: false,
  };
}

/** Back-compat wrapper used by existing tests. */
export function classifyCoverStructure(
  releases: CoverRelease[],
  history: StarWeek[],
  currentStars: number,
  now: Date,
  opts: { historyIncomplete?: boolean } = {},
): CoverStructure {
  return classifyCoverStructureDetailed(releases, history, currentStars, now, opts).structure;
}

export function buildCoverSentence(
  structure: CoverStructure,
  releases: CoverRelease[],
  currentStars: number,
  history: StarWeek[],
  now: Date,
  opts: { transition?: boolean } = {},
): string {
  const last = releases[releases.length - 1];
  const first = releases[0];
  const gap = findMaxReleaseGap(releases);

  if (structure === "split" && last) {
    // Transition copy: used to ship, then quiet — absolute dates only.
    if (opts.transition && first && first.tag !== last.tag) {
      return `Used to ship, then quiet since ${last.tag} on ${formatCoverDate(last.date)}.`;
    }
    return `Quiet since ${last.tag} on ${formatCoverDate(last.date)}.`;
  }
  if (structure === "severed" && gap.from && gap.to && gap.days > 0) {
    return `Cut by silence: ${gap.days} days with no release between ${gap.from.tag} (${formatCoverDate(gap.from.date)}) and ${gap.to.tag} (${formatCoverDate(gap.to.date)}).`;
  }
  if (structure === "maiden") {
    if (last) return `Maiden voyage: latest release ${last.tag} on ${formatCoverDate(last.date)}.`;
    return `Maiden voyage: ${currentStars.toLocaleString("en-US")} stars and climbing.`;
  }
  // volume / still shipping — never invent a turning point, and never say
  // "still shipping" when the last release is already a year in the past.
  // This path is the non-transition leftover (no prior-shipping evidence).
  if (last && daysBetween(last.date, utcToday(now)) >= 365) {
    const head = `Last release ${last.tag} on ${formatCoverDate(last.date)}`;
    const n = releases.length;
    if (n < 3) {
      return `${head}; only ${n} ${n === 1 ? "release" : "releases"}, too few to call it a transition.`;
    }
    const span = first ? daysBetween(first.date, last.date) : undefined;
    if (span !== undefined && span < 180) {
      return `${head}; releases spanned only ${span} days, too short to call it a transition.`;
    }
    return `${head}; no release since.`;
  }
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
  const classified = classifyCoverStructureDetailed(releases, input.history, input.currentStars, now, {
    historyIncomplete,
  });
  const gap = findMaxReleaseGap(releases);
  const last = releases[releases.length - 1];
  const first = releases[0];
  const daysSinceLastRelease = last ? daysBetween(last.date, utcToday(now)) : undefined;
  let sentence = buildCoverSentence(classified.structure, releases, input.currentStars, input.history, now, {
    transition: classified.transition,
  });
  if (historyIncomplete && input.history.length < 52) {
    sentence = `${sentence} Star history incomplete.`;
  }

  let turningFrom: CoverRelease | undefined;
  let turningTo: CoverRelease | undefined;
  if (classified.structure === "severed" && gap.from && gap.to) {
    turningFrom = gap.from;
    turningTo = gap.to;
  } else if (classified.structure === "split" && last) {
    turningFrom = last;
  }

  return {
    structure: classified.structure,
    sentence,
    reason: classified.reason,
    transition: classified.transition,
    baselineStars: baseline,
    cumulative,
    currentStars: input.currentStars,
    releases,
    history: input.history,
    historyPartial: historyIncomplete || input.history.length < 52,
    maxGapDays: gap.days || undefined,
    daysSinceLastRelease,
    lastRelease: last,
    firstRelease: first,
    lookAt: last,
    turningFrom,
    turningTo,
  };
}
