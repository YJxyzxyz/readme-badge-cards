/**
 * Annual sediment mapping for the 3D cover slab.
 *
 * Thickness of each layer is proportional to stars gained that year (baseline is
 * the bottom layer, proportional to pre-window stars). Tone (light/dark) is
 * proportional to the number of releases that year — not mere alternation — and
 * a seam is always drawn so two adjacent years with the same count still read as
 * two layers. Years with no star samples are not invented: incomplete / empty
 * history yields only the baseline layer.
 *
 * A year that falls in the window but gained 0 stars (e.g. a quiet-field year)
 * keeps a minimum visible band so it still reads as a thin layer.
 */
import type { CoverArc, CoverRelease } from "./cover.js";
import type { StarWeek } from "./types.js";

export const MIN_QUIET_BAND = 0.22;

export type StratumKey = "baseline" | number;

export interface Stratum {
  key: StratumKey;
  /** Calendar year; omitted for the baseline layer. */
  year?: number;
  stars: number;
  releases: number;
  /** 0 = darkest (0 releases), 1 = lightest (most releases in any window year). Baseline is 0. */
  tone: number;
  /** Unix seconds when this layer starts being deposited (baseline = t0). */
  tStart: number;
  /** Bottom / top of this layer in the *full* stack (right-hand end). */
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

/**
 * Build the stacked layers for a slab whose full-stack height at the right end
 * runs from `yBase` to `yTop`. Thickness ∝ stars; zero-star years in-range get
 * `MIN_QUIET_BAND` and the rest of the height is scaled to still end at `yTop`.
 */
export function buildStrata(input: {
  baselineStars: number;
  history: StarWeek[];
  releases: CoverRelease[];
  t0: number;
  t1: number;
  yBase: number;
  yTop: number;
  /** When false (truncated / empty / timeout), only the baseline layer is emitted. */
  historyTrustworthy: boolean;
}): Stratum[] {
  const span = Math.max(1e-6, input.yTop - input.yBase);
  const tStartBaseline = input.t0;
  const rel = releasesByYear(input.releases);
  const maxRel = Math.max(1, ...rel.values(), 0);

  if (!input.historyTrustworthy) {
    return [
      {
        key: "baseline",
        stars: Math.max(0, input.baselineStars),
        releases: 0,
        tone: 0,
        tStart: tStartBaseline,
        y0: input.yBase,
        y1: input.yTop,
      },
    ];
  }

  const gained = starsGainedByYear(input.history);
  const years = calendarYears(input.t0, input.t1);
  const yearStars = years.map((y) => Math.max(0, gained.get(y) ?? 0));
  const baselineStars = Math.max(0, input.baselineStars);
  const starSum = baselineStars + yearStars.reduce((s, n) => s + n, 0);
  const quiet = yearStars.map((n) => n <= 0).filter(Boolean).length;
  const reserved = quiet * MIN_QUIET_BAND;
  const scalable = Math.max(1e-6, span - reserved);
  const scale = starSum > 0 ? scalable / starSum : 0;

  const layers: Stratum[] = [];
  let y = input.yBase;
  const push = (s: Omit<Stratum, "y0" | "y1">, thick: number) => {
    const y0 = y;
    const y1 = y + Math.max(0, thick);
    y = y1;
    layers.push({ ...s, y0, y1 });
  };

  push(
    { key: "baseline", stars: baselineStars, releases: 0, tone: 0, tStart: tStartBaseline },
    starSum > 0 ? baselineStars * scale : span,
  );

  years.forEach((year, i) => {
    const stars = yearStars[i]!;
    const releases = rel.get(year) ?? 0;
    const thick = stars > 0 ? stars * scale : MIN_QUIET_BAND;
    const tStart = Math.max(input.t0, Date.UTC(year, 0, 1) / 1000);
    push(
      { key: year, year, stars, releases, tone: releases / maxRel, tStart },
      thick,
    );
  });

  // Snap the last top to yTop so rounding doesn't leave a hairline gap.
  if (layers.length) layers[layers.length - 1]!.y1 = input.yTop;
  return layers;
}

/** Re-fit an existing stack into a new vertical range, keeping proportions and tones. */
export function refitStrata(layers: Stratum[], yBase: number, yTop: number): Stratum[] {
  if (!layers.length) return [];
  const src0 = layers[0]!.y0;
  const src1 = layers[layers.length - 1]!.y1;
  const span = Math.max(1e-6, src1 - src0);
  const dst = Math.max(1e-6, yTop - yBase);
  return layers.map((s) => ({
    ...s,
    y0: yBase + ((s.y0 - src0) / span) * dst,
    y1: yBase + ((s.y1 - src0) / span) * dst,
  }));
}

export function strataFromArc(
  arc: CoverArc,
  t0: number,
  t1: number,
  yBase: number,
  yTop: number,
): Stratum[] {
  const historyTrustworthy = arc.history.length >= 2 && arc.history.every((w) => Number.isFinite(w.total));
  return buildStrata({
    baselineStars: arc.baselineStars,
    history: arc.history,
    releases: arc.releases,
    t0,
    t1,
    yBase,
    yTop,
    historyTrustworthy,
  });
}
