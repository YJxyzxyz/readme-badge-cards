/**
 * Year-segment mapping for the 3D cover slab front.
 *
 * The front face is split vertically by calendar year: each segment is a
 * full-height band from the deck top down to the thin baseline. Thickness no
 * longer encodes stars — star growth lives only on the deck-top rise. Segment
 * colour encodes that year's release count on a stepped scale (see faceFill).
 * Years with 0 releases are marked quiet. Incomplete / empty history yields
 * only the baseline, with no invented years.
 */
import type { CoverArc, CoverRelease } from "./cover.js";
import type { StarWeek } from "./types.js";

/** Thin full-width foot under the year segments, in world units. Tall enough for the baseline label. */
export const BASELINE_BAND = 3.25;

export type StratumKey = "baseline" | number;

export interface Stratum {
  key: StratumKey;
  /** Calendar year; omitted for the baseline band. */
  year?: number;
  stars: number;
  releases: number;
  /**
   * For shipping years: rank of this year's release count among the unique
   * positive counts in the window, 0 = fewest, 1 = most. Quiet / baseline = 0.
   */
  tone: number;
  /** True when this year shipped nothing (colour: quiet grey). */
  quiet: boolean;
  /** Unix seconds for the left / right edges of this segment. */
  tStart: number;
  tEnd: number;
  /** Vertical span of the thin baseline band (years ignore these for height). */
  y0: number;
  y1: number;
}

export function starsGainedByYear(history: StarWeek[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const w of history) {
    const y = new Date(w.week * 1000).getUTCFullYear();
    m.set(y, (m.get(y) ?? 0) + Math.max(0, w.total));
  }
  return m;
}

export function releasesByYear(releases: CoverRelease[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of releases) {
    const y = Number(r.date.slice(0, 4));
    if (Number.isFinite(y)) m.set(y, (m.get(y) ?? 0) + 1);
  }
  return m;
}

export function calendarYears(t0: number, t1: number): number[] {
  const y0 = new Date(t0 * 1000).getUTCFullYear();
  const y1 = new Date(t1 * 1000).getUTCFullYear();
  const out: number[] = [];
  for (let y = y0; y <= y1; y++) out.push(y);
  return out;
}

/** Map a positive release count onto 0..1 using unique-count ranks, so close counts still get a full step. */
export function releaseTone(releases: number, counts: number[]): number {
  if (releases <= 0) return 0;
  const uniq = [...new Set(counts.filter((n) => n > 0))].sort((a, b) => a - b);
  if (uniq.length <= 1) return 1;
  const i = uniq.indexOf(releases);
  return Math.max(0, i) / (uniq.length - 1);
}

/**
 * Build the baseline foot plus one full-height year segment per calendar year
 * in [t0, t1]. When history is untrustworthy, only the baseline is returned.
 */
export function buildStrata(input: {
  baselineStars: number;
  history: StarWeek[];
  releases: CoverRelease[];
  t0: number;
  t1: number;
  yBase: number;
  /** When false (truncated / empty / timeout), only the baseline band is emitted. */
  historyTrustworthy: boolean;
  baselineBand?: number;
}): Stratum[] {
  const band = input.baselineBand ?? BASELINE_BAND;
  const y0 = input.yBase;
  const y1 = input.yBase + band;
  const baselineStars = Math.max(0, input.baselineStars);
  const baseline: Stratum = {
    key: "baseline",
    stars: baselineStars,
    releases: 0,
    tone: 0,
    quiet: false,
    tStart: input.t0,
    tEnd: input.t1,
    y0,
    y1,
  };

  if (!input.historyTrustworthy) return [baseline];

  const rel = releasesByYear(input.releases);
  const gained = starsGainedByYear(input.history);
  const years = calendarYears(input.t0, input.t1);
  const counts = years.map((y) => rel.get(y) ?? 0);

  const layers: Stratum[] = [baseline];
  years.forEach((year, i) => {
    const tStart = i === 0 ? input.t0 : Math.max(input.t0, Date.UTC(year, 0, 1) / 1000);
    const tEnd = i === years.length - 1 ? input.t1 : Math.min(input.t1, Date.UTC(year + 1, 0, 1) / 1000);
    const releases = counts[i]!;
    layers.push({
      key: year,
      year,
      stars: Math.max(0, gained.get(year) ?? 0),
      releases,
      tone: releaseTone(releases, counts),
      quiet: releases <= 0,
      tStart,
      tEnd: Math.max(tStart, tEnd),
      y0,
      y1,
    });
  });
  return layers;
}

export function strataFromArc(arc: CoverArc, t0: number, t1: number, yBase: number): Stratum[] {
  const historyTrustworthy = arc.history.length >= 2 && arc.history.every((w) => Number.isFinite(w.total));
  return buildStrata({
    baselineStars: arc.baselineStars,
    history: arc.history,
    releases: arc.releases,
    t0,
    t1,
    yBase,
    historyTrustworthy,
  });
}
