/**
 * v0.7 sketch — one real 3D terrain mesh per repo cover (pure, dependency-free).
 *
 * World axes (right-handed, same as three.js):
 *   x → time (0 … WORLD_X, calendar-proportional),
 *   z → depth (deck runs from z = -DECK_DEPTH at the back to z = 0 at the front, camera sits at +z),
 *   y → height from star mass (and sinks below 0 for quiet fields / canyons).
 *
 * The README SVG / OG PNG are rendered from this mesh with a fixed perspective camera,
 * per-face Lambert lighting and painter's-algorithm depth sorting (`cover-3d-render.ts`).
 * The landing / share 3D scene feeds the SAME faces into three.js, so the README frame is
 * exactly one camera of that scene.
 */
import { findMaxReleaseGap, placeReleaseXs, type CoverArc, type CoverStructure } from "./cover.js";
import { BASELINE_BAND, buildStrata, type Stratum } from "./cover-strata.js";

export type Vec3 = [number, number, number];

export const WORLD_X = 100;
export const DECK_DEPTH = 18;
/** Column band on the deck (z range), so columns stand ON the deck, not in front of it. */
export const COL_Z: [number, number] = [-12, -6];

export type FaceRole =
  | "baseline" // pre-window star mass stratum (volume)
  | "deck" // star-mass terrain
  | "column" // release column
  | "column-lit" // current year / look-at column
  | "field" // quiet field after the last release (split)
  | "chasm" // canyon floor (severed)
  | "ridge"; // maiden ridge

/** Animation / grouping part — three.js animates per part, static frame ignores it. */
export type MeshPart = "plateau" | "columns" | "field" | "left" | "right" | "chasm" | "ridge";

export interface MeshFace {
  pts: Vec3[];
  normal: Vec3;
  role: FaceRole;
  part: MeshPart;
  /** Solid id for release columns (scene animates each column from its own base). */
  solid?: number;
  /** Annual / baseline sediment key (front and side walls). */
  stratum?: "baseline" | number;
  /** Releases in that year (0 for baseline); drives light/dark tone. */
  releases?: number;
  /** 0..1 stepped rank of this year's release count (shipping years only). */
  tone?: number;
  /** Year shipped nothing — paint with the quiet-grey fill. */
  quiet?: boolean;
}

export type TickKind = "quarter" | "year" | "layer-seam" | "year-seam";

export interface YearAnchor {
  year: number;
  releases: number;
  /** Front-bottom centre of the *visible* part of this segment (partial years included). */
  at: Vec3;
  x0: number;
  x1: number;
}
export interface CoverTick {
  a: Vec3;
  b: Vec3;
  kind: TickKind;
}

export interface CoverCamera {
  eye: Vec3;
  target: Vec3;
  up: Vec3;
  fovDeg: number;
}

/** One fixed camera shared by README still, OG still and the 3D scene's rest pose. */
export const COVER_CAMERA: CoverCamera = {
  eye: [70, 46, 96],
  target: [50, 0, -9],
  up: [0, 1, 0],
  fovDeg: 30,
};

/** Light direction (towards the light): upper-left-front. */
export const COVER_LIGHT: Vec3 = normalize([-0.45, 1, 0.55]);

export interface CoverMesh {
  structure: CoverStructure;
  faces: MeshFace[];
  /** World-space anchors for evidence labels (projected onto the static frame). */
  anchors: Partial<Record<
    "lookAt" | "baseline" | "cut" | "shipped" | "field" | "gapFrom" | "gapTo" | "chasm" | "ridge",
    Vec3
  >>;
  /** Year-label anchors: centre of each visible year segment's front-bottom edge. */
  years: YearAnchor[];
  /** World x of turning points (split cutoff / severed gap edges) — for tests + scene animation. */
  turning: { cutX?: number; gapLeftX?: number; gapRightX?: number };
  /** Lowest y in the mesh (front-bottom edge). */
  floorY: number;
  /** Deck-top quarter/year ticks and front-face seams, in world space. */
  ticks: CoverTick[];
  /** The sediment stack used to build the walls (for tests / NOTES). */
  strata: import("./cover-strata.js").Stratum[];
}

// ── vector helpers ────────────────────────────────────────────────────────────
export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function normalize(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
/** Newell normal of a planar polygon (counter-clockwise when seen from outside → outward). */
export function polygonNormal(pts: Vec3[]): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return normalize([nx, ny, nz]);
}
export function centroid(pts: Vec3[]): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (const p of pts) {
    c[0] += p[0];
    c[1] += p[1];
    c[2] += p[2];
  }
  return [c[0] / pts.length, c[1] / pts.length, c[2] / pts.length];
}

function face(pts: Vec3[], outward: Vec3, role: FaceRole, part: MeshPart): MeshFace | null {
  let n = polygonNormal(pts);
  if (!Number.isFinite(n[0]) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) return null;
  if (dot(n, outward) < 0) {
    pts = [...pts].reverse();
    n = [-n[0], -n[1], -n[2]];
  }
  return { pts, normal: n, role, part };
}

/**
 * A prism over [xa, xb] with a (possibly sloped) top ha → hb, from yBase up, across z0 … z1.
 * `caps` controls whether the left/right end faces are emitted (internal joins are skipped).
 */
export function prism(
  xa: number,
  xb: number,
  ha: number,
  hb: number,
  yBase: number,
  z0: number,
  z1: number,
  role: FaceRole,
  part: MeshPart,
  caps: { left?: boolean; right?: boolean; back?: boolean } = { left: true, right: true, back: true },
): MeshFace[] {
  if (Math.abs(xb - xa) <= 1e-6) return [];
  const out: (MeshFace | null)[] = [
    // top (sloped)
    face([[xa, ha, z1], [xb, hb, z1], [xb, hb, z0], [xa, ha, z0]], [0, 1, 0], role, part),
    // front (towards camera, +z)
    face([[xa, yBase, z1], [xb, yBase, z1], [xb, hb, z1], [xa, ha, z1]], [0, 0, 1], role, part),
  ];
  if (caps.back !== false) out.push(face([[xa, yBase, z0], [xa, ha, z0], [xb, hb, z0], [xb, yBase, z0]], [0, 0, -1], role, part));
  if (caps.left) out.push(face([[xa, yBase, z0], [xa, yBase, z1], [xa, ha, z1], [xa, ha, z0]], [-1, 0, 0], role, part));
  if (caps.right) out.push(face([[xb, yBase, z0], [xb, hb, z0], [xb, hb, z1], [xb, yBase, z1]], [1, 0, 0], role, part));
  return out.filter((f): f is MeshFace => f !== null);
}

/** Axis-aligned box (release column). */
let solidSeq = 0;
export function box(xa: number, xb: number, y0: number, y1: number, z0: number, z1: number, role: FaceRole, part: MeshPart): MeshFace[] {
  const solid = ++solidSeq;
  return prism(xa, xb, y1, y1, y0, z0, z1, role, part).map((f) => ({ ...f, solid }));
}

/**
 * Emit a terrain chain along sample points [x, h]: per-segment top quads, one merged front
 * profile polygon and one merged back polygon (coplanar → no seams), caps only at the ends.
 */
function terrain(
  samples: [number, number][],
  yBase: number,
  z0: number,
  z1: number,
  role: FaceRole,
  part: MeshPart,
  opts: { top?: boolean; front?: boolean; back?: boolean; left?: boolean; right?: boolean } = {},
): MeshFace[] {
  const s = samples.filter((p, i) => i === 0 || p[0] - samples[i - 1]![0] > 1e-6);
  if (s.length < 2) return [];
  const faces: (MeshFace | null)[] = [];
  if (opts.top !== false) {
    for (let i = 0; i < s.length - 1; i++) {
      const [xa, ha] = s[i]!;
      const [xb, hb] = s[i + 1]!;
      faces.push(face([[xa, ha, z1], [xb, hb, z1], [xb, hb, z0], [xa, ha, z0]], [0, 1, 0], role, part));
    }
  }
  const xFirst = s[0]![0];
  const xLast = s[s.length - 1]![0];
  const profile = (z: number): Vec3[] => [
    [xFirst, yBase, z],
    [xLast, yBase, z],
    ...[...s].reverse().map(([x, h]) => [x, h, z] as Vec3),
  ];
  if (opts.front !== false) faces.push(face(profile(z1), [0, 0, 1], role, part));
  if (opts.back !== false) faces.push(face(profile(z0), [0, 0, -1], role, part));
  const [, h0] = s[0]!;
  const [, hn] = s[s.length - 1]!;
  if (opts.left !== false) faces.push(face([[xFirst, yBase, z0], [xFirst, yBase, z1], [xFirst, h0, z1], [xFirst, h0, z0]], [-1, 0, 0], role, part));
  if (opts.right !== false) faces.push(face([[xLast, yBase, z0], [xLast, hn, z0], [xLast, hn, z1], [xLast, yBase, z1]], [1, 0, 0], role, part));
  return faces.filter((f): f is MeshFace => f !== null);
}

const dayT = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;

function cumAtFactory(arc: CoverArc) {
  const hist = arc.history;
  const cum = arc.cumulative;
  return (t: number): number => {
    let val = arc.baselineStars;
    for (let i = 0; i < hist.length; i++) {
      if (hist[i]!.week <= t) val = cum[i]!;
      else break;
    }
    return val;
  };
}


export function sampleHeight(samples: [number, number][], x: number, fallback = 0): number {
  if (!samples.length) return fallback;
  if (x <= samples[0]![0]) return samples[0]![1];
  for (let i = 0; i < samples.length - 1; i++) {
    const [xa, ha] = samples[i]!;
    const [xb, hb] = samples[i + 1]!;
    if (x >= xa && x <= xb) return ha + ((x - xa) / Math.max(1e-6, xb - xa)) * (hb - ha);
  }
  return samples[samples.length - 1]![1];
}

function downsample<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr;
  const step = arr.length / max;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.floor(i * step)]!);
  out.push(arr[arr.length - 1]!);
  return out;
}

/** Split deck along z into strips matching the column band so painter sorting stays stable. */
const Z_STRIPS: [number, number][] = [
  [-DECK_DEPTH, COL_Z[0]],
  [COL_Z[0], COL_Z[1]],
  [COL_Z[1], 0],
];
function stripTerrain(
  samples: [number, number][],
  yBase: number,
  role: FaceRole,
  part: MeshPart,
  opts: { top?: boolean; front?: boolean; back?: boolean; left?: boolean; right?: boolean } = {},
): MeshFace[] {
  const faces: MeshFace[] = [];
  Z_STRIPS.forEach(([z0, z1], si) => {
    // Internal strip joins: only the front-most strip has a front profile, only the back-most a back one.
    faces.push(
      ...terrain(samples, yBase, z0, z1, role, part, {
        top: opts.top,
        front: opts.front === false ? false : si === Z_STRIPS.length - 1,
        back: opts.back === false ? false : si === 0,
        left: opts.left,
        right: opts.right,
      }),
    );
  });
  return faces;
}

/** z divisions used to shade side caps darker toward the back (per-quad lighting). */
export const SIDE_Z_DIVS: number[] = [-DECK_DEPTH, -13.5, -9, -4.5, 0];

function stamp(f: MeshFace | null, s: Stratum): MeshFace | null {
  return f ? { ...f, stratum: s.key, releases: s.releases, tone: s.tone, quiet: s.quiet } : null;
}

function zCaps(x: number, y0: number, y1: number, side: "left" | "right", role: FaceRole, part: MeshPart, zDivs: number[]): MeshFace[] {
  const outward: Vec3 = side === "left" ? [-1, 0, 0] : [1, 0, 0];
  const out: MeshFace[] = [];
  for (let i = 0; i < zDivs.length - 1; i++) {
    const za = zDivs[i]!;
    const zb = zDivs[i + 1]!;
    const pts: Vec3[] =
      side === "left"
        ? [[x, y0, za], [x, y0, zb], [x, y1, zb], [x, y1, za]]
        : [[x, y0, za], [x, y1, za], [x, y1, zb], [x, y0, zb]];
    const f = face(pts, outward, role, part);
    if (f) out.push(f);
  }
  return out;
}

/** Clip year segments to a mass [xMin, xMax]; first/last overlapping years pad to the mass ends so there are no gaps. */
export function clipYearSpans(
  years: Stratum[],
  xAt: (t: number) => number,
  xMin: number,
  xMax: number,
): { s: Stratum; x0: number; x1: number }[] {
  const raw = years
    .map((s) => ({ s, x0: xAt(s.tStart), x1: xAt(s.tEnd) }))
    .filter((r) => r.x1 > xMin + 1e-4 && r.x0 < xMax - 1e-4)
    .map((r) => ({ ...r, x0: Math.max(xMin, r.x0), x1: Math.min(xMax, r.x1) }))
    .filter((r) => r.x1 - r.x0 > 1e-4);
  if (!raw.length) return raw;
  raw[0]!.x0 = xMin;
  raw[raw.length - 1]!.x1 = xMax;
  return raw;
}


/**
 * One label anchor per visible year segment, at the horizontal centre of that
 * segment's front-bottom edge (partial years are centred on the visible part).
 */
export function yearAnchors(
  strata: Stratum[],
  xAt: (t: number) => number,
  xMin: number,
  xMax: number,
  yBottom: number,
  z = 0,
): YearAnchor[] {
  return clipYearSpans(
    strata.filter((s) => s.key !== "baseline"),
    xAt,
    xMin,
    xMax,
  ).map(({ s, x0, x1 }) => ({
    year: s.year ?? Number(s.key),
    releases: s.releases,
    x0,
    x1,
    at: [(x0 + x1) / 2, yBottom, z],
  }));
}

/**
 * Front / back / end-cap walls as full-height vertical year segments, plus a
 * thin full-width baseline foot. No wedding-cake steps: every year band runs
 * from the deck top down to the baseline, solid-filled, with no gaps.
 * End caps are split along SIDE_Z_DIVS so the side is a real depth gradient.
 */
export function emitYearWalls(opts: {
  strata: Stratum[];
  xMin: number;
  xMax: number;
  z0: number;
  z1: number;
  xAt: (t: number) => number;
  deckAt: (x: number) => number;
  yBase: number;
  baseTop: number;
  part: MeshPart;
  roleFor: (s: Stratum) => FaceRole;
  front?: boolean;
  back?: boolean;
  left?: boolean;
  right?: boolean;
  zDivs?: number[];
  sampleXs?: number[];
  /** When false, skip the thin baseline foot (e.g. a sunk quiet field). */
  baseline?: boolean;
}): MeshFace[] {
  const zDivs = opts.zDivs ?? SIDE_Z_DIVS;
  const faces: MeshFace[] = [];
  const years = opts.strata.filter((s) => s.key !== "baseline");
  const baseline = opts.strata.find((s) => s.key === "baseline");
  const spans = clipYearSpans(years, opts.xAt, opts.xMin, opts.xMax);
  const sampleXs = [...(opts.sampleXs ?? [])].sort((a, b) => a - b);

  const xsFor = (x0: number, x1: number): number[] => {
    const xs = [x0];
    for (const x of sampleXs) {
      if (x > x0 + 0.04 && x < x1 - 0.04) xs.push(x);
    }
    xs.push(x1);
    return xs;
  };

  const emitSloped = (x0: number, x1: number, yBottom: number, s: Stratum, z: number, outward: Vec3, front: boolean, role: FaceRole) => {
    const xs = xsFor(x0, x1);
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i]!;
      const xb = xs[i + 1]!;
      const ha = Math.max(yBottom + 0.04, opts.deckAt(xa));
      const hb = Math.max(yBottom + 0.04, opts.deckAt(xb));
      const pts: Vec3[] = front
        ? [[xa, yBottom, z], [xb, yBottom, z], [xb, hb, z], [xa, ha, z]]
        : [[xa, yBottom, z], [xa, ha, z], [xb, hb, z], [xb, yBottom, z]];
      const f = stamp(face(pts, outward, role, opts.part), s);
      if (f) faces.push(f);
    }
  };

  const emitFlat = (x0: number, x1: number, y0: number, y1: number, s: Stratum, z: number, outward: Vec3, front: boolean, role: FaceRole) => {
    const pts: Vec3[] = front
      ? [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
      : [[x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z]];
    const f = stamp(face(pts, outward, role, opts.part), s);
    if (f) faces.push(f);
  };

  // Thin baseline foot, full width of this mass (flat top).
  if (opts.baseline !== false && baseline && opts.baseTop - opts.yBase > 0.05) {
    const s = baseline;
    const role: FaceRole = "baseline";
    if (opts.front !== false) emitFlat(opts.xMin, opts.xMax, opts.yBase, opts.baseTop, s, opts.z1, [0, 0, 1], true, role);
    if (opts.back !== false) emitFlat(opts.xMin, opts.xMax, opts.yBase, opts.baseTop, s, opts.z0, [0, 0, -1], false, role);
    if (opts.left) faces.push(...zCaps(opts.xMin, opts.yBase, opts.baseTop, "left", role, opts.part, zDivs).map((f) => stamp(f, s)!).filter(Boolean));
    if (opts.right) faces.push(...zCaps(opts.xMax, opts.yBase, opts.baseTop, "right", role, opts.part, zDivs).map((f) => stamp(f, s)!).filter(Boolean));
  }

  for (const { s, x0, x1 } of spans) {
    const role = opts.roleFor(s);
    if (opts.front !== false) emitSloped(x0, x1, opts.baseTop, s, opts.z1, [0, 0, 1], true, role);
    if (opts.back !== false) emitSloped(x0, x1, opts.baseTop, s, opts.z0, [0, 0, -1], false, role);
  }

  if (spans.length) {
    if (opts.left) {
      const first = spans[0]!;
      const y1 = Math.max(opts.baseTop + 0.04, opts.deckAt(opts.xMin));
      faces.push(
        ...zCaps(opts.xMin, opts.baseTop, y1, "left", opts.roleFor(first.s), opts.part, zDivs)
          .map((f) => stamp(f, first.s)!)
          .filter(Boolean),
      );
    }
    if (opts.right) {
      const last = spans[spans.length - 1]!;
      const y1 = Math.max(opts.baseTop + 0.04, opts.deckAt(opts.xMax));
      faces.push(
        ...zCaps(opts.xMax, opts.baseTop, y1, "right", opts.roleFor(last.s), opts.part, zDivs)
          .map((f) => stamp(f, last.s)!)
          .filter(Boolean),
      );
    }
  }
  return faces;
}

/** Plain unsegmented walls (incomplete history: no invented years). */
export function emitPlainWalls(opts: {
  xMin: number;
  xMax: number;
  z0: number;
  z1: number;
  deckAt: (x: number) => number;
  yBase: number;
  part: MeshPart;
  role: FaceRole;
  front?: boolean;
  back?: boolean;
  left?: boolean;
  right?: boolean;
  zDivs?: number[];
  sampleXs?: number[];
}): MeshFace[] {
  const zDivs = opts.zDivs ?? SIDE_Z_DIVS;
  const faces: MeshFace[] = [];
  const xs = [opts.xMin, ...(opts.sampleXs ?? []).filter((x) => x > opts.xMin + 0.04 && x < opts.xMax - 0.04), opts.xMax];
  const emit = (z: number, outward: Vec3, front: boolean) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i]!;
      const xb = xs[i + 1]!;
      const ha = opts.deckAt(xa);
      const hb = opts.deckAt(xb);
      const pts: Vec3[] = front
        ? [[xa, opts.yBase, z], [xb, opts.yBase, z], [xb, hb, z], [xa, ha, z]]
        : [[xa, opts.yBase, z], [xa, ha, z], [xb, hb, z], [xb, opts.yBase, z]];
      const f = face(pts, outward, opts.role, opts.part);
      if (f) faces.push(f);
    }
  };
  if (opts.front !== false) emit(opts.z1, [0, 0, 1], true);
  if (opts.back !== false) emit(opts.z0, [0, 0, -1], false);
  if (opts.left) faces.push(...zCaps(opts.xMin, opts.yBase, opts.deckAt(opts.xMin), "left", opts.role, opts.part, zDivs));
  if (opts.right) faces.push(...zCaps(opts.xMax, opts.yBase, opts.deckAt(opts.xMax), "right", opts.role, opts.part, zDivs));
  return faces;
}

export function deckTicks(t0: number, t1: number, xAt: (t: number) => number, yAt: (x: number) => number, z0 = -DECK_DEPTH, z1 = 0): CoverTick[] {
  const ticks: CoverTick[] = [];
  const y0 = new Date(t0 * 1000).getUTCFullYear();
  const y1 = new Date(t1 * 1000).getUTCFullYear();
  for (let y = y0; y <= y1; y++) {
    for (const month of [0, 3, 6, 9]) {
      const t = Date.UTC(y, month, 1) / 1000;
      if (t < t0 - 86400 || t > t1 + 86400) continue;
      if (t < t0 || t > t1) continue;
      const x = xAt(t);
      const yy = yAt(x);
      ticks.push({ a: [x, yy, z1], b: [x, yy, z0], kind: month === 0 ? "year" : "quarter" });
    }
  }
  return ticks;
}

export function wallSeams(
  strata: Stratum[],
  xAt: (t: number) => number,
  xMin: number,
  xMax: number,
  deckAt: (x: number) => number,
  yBottom: number,
  z = 0,
): CoverTick[] {
  const ticks: CoverTick[] = [];
  const years = strata.filter((s) => s.key !== "baseline");
  const spans = clipYearSpans(years, xAt, xMin, xMax);
  // Vertical seams at interior year joints (aligned with Jan 1 year ticks). Skip the mass ends.
  for (const sp of spans.slice(1)) {
    const x = sp.x0;
    if (x <= xMin + 1e-4 || x >= xMax - 1e-4) continue;
    const y1 = Math.max(yBottom, deckAt(x));
    ticks.push({ a: [x, yBottom, z], b: [x, y1, z], kind: "year-seam" });
  }
  return ticks;
}

// ── per-structure meshes ──────────────────────────────────────────────────────

function volumeMesh(arc: CoverArc, now: Date): CoverMesh {
  const hist = arc.history;
  const yBase = -3;
  const t0 = hist.length ? hist[0]!.week : dayT(arc.firstRelease?.date ?? now.toISOString().slice(0, 10));
  const t1 = hist.length ? hist[hist.length - 1]!.week : now.getTime() / 1000;
  const xAt = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * WORLD_X;
  const cMax = Math.max(arc.currentStars, ...arc.cumulative, 1);
  const trustworthy = hist.length >= 2;
  const strata = buildStrata({
    baselineStars: arc.baselineStars,
    history: arc.history,
    releases: arc.releases,
    t0,
    t1,
    yBase,
    historyTrustworthy: trustworthy,
  });
  const baseTop = yBase + BASELINE_BAND;
  // Star growth lives only on the deck-top rise, above a thin baseline foot.
  const bodyMin = 6;
  const growthH = 16;
  const grown = Math.max(1e-6, cMax - arc.baselineStars);
  const hOf = (c: number) => baseTop + bodyMin + (Math.max(0, c - arc.baselineStars) / grown) * growthH;
  const cumAt = cumAtFactory(arc);

  const faces: MeshFace[] = [];
  let samples: [number, number][];
  if (trustworthy) {
    samples = downsample(hist.map((w, i) => [xAt(w.week), hOf(arc.cumulative[i]!)] as [number, number]), 90);
  } else {
    samples = [[0, baseTop + bodyMin], [WORLD_X, baseTop + bodyMin]]; // flat: no invented growth
  }
  // Tops only — front and end caps are the year-segment walls.
  faces.push(...stripTerrain(samples, yBase, "deck", "plateau", { front: false, back: false, left: false, right: false }));
  const deckAt = (x: number) => sampleHeight(samples, x, baseTop + bodyMin);
  const sampleXs = samples.map((p) => p[0]);

  if (trustworthy) {
    faces.push(
      ...emitYearWalls({
        strata,
        xMin: 0,
        xMax: WORLD_X,
        z0: -DECK_DEPTH,
        z1: 0,
        xAt,
        deckAt,
        yBase,
        baseTop,
        part: "plateau",
        roleFor: () => "deck",
        left: true,
        right: true,
        sampleXs,
      }),
    );
  } else {
    faces.push(
      ...emitPlainWalls({
        xMin: 0,
        xMax: WORLD_X,
        z0: -DECK_DEPTH,
        z1: 0,
        deckAt,
        yBase,
        part: "plateau",
        role: "deck",
        left: true,
        right: true,
        sampleXs,
      }),
    );
  }
  void cumAt;

  // Monthly release columns standing on the deck; current year lit.
  const byMonth = new Map<string, number>();
  for (const r of arc.releases) byMonth.set(r.date.slice(0, 7), (byMonth.get(r.date.slice(0, 7)) ?? 0) + 1);
  const start = new Date(t0 * 1000);
  const end = new Date(t1 * 1000);
  const months: { y: number; m: number; n: number }[] = [];
  for (let y = start.getUTCFullYear(), m = start.getUTCMonth() + 1; y < end.getUTCFullYear() || (y === end.getUTCFullYear() && m <= end.getUTCMonth() + 1); ) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    months.push({ y, m, n: byMonth.get(key) ?? 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  const maxM = Math.max(1, ...months.map((x) => x.n));
  const currentYear = end.getUTCFullYear();
  let lookAt: Vec3 | undefined;
  const lastKey = arc.lastRelease?.date.slice(0, 7);
  for (const mo of months) {
    if (mo.n <= 0) continue;
    const ta = Date.UTC(mo.y, mo.m - 1, 1) / 1000;
    const tb = Date.UTC(mo.y, mo.m, 1) / 1000;
    const xa = Math.max(0, xAt(ta)) + 0.12;
    const xb = Math.min(WORLD_X, xAt(tb)) - 0.12;
    if (xb <= xa) continue;
    const xm = (xa + xb) / 2;
    const h0 = deckAt(xm);
    const h = 1.2 + (mo.n / maxM) * 7;
    const lit = mo.y === currentYear;
    faces.push(...box(xa, xb, h0 - 0.2, h0 + h, COL_Z[0], COL_Z[1], lit ? "column-lit" : "column", "columns"));
    if (`${mo.y}-${String(mo.m).padStart(2, "0")}` === lastKey) lookAt = [xm, h0 + h, (COL_Z[0] + COL_Z[1]) / 2];
  }
  if (!lookAt && arc.lastRelease) {
    const x = Math.min(WORLD_X, Math.max(0, xAt(dayT(arc.lastRelease.date))));
    lookAt = [x, deckAt(x), (COL_Z[0] + COL_Z[1]) / 2];
  }
  return {
    structure: "volume",
    faces,
    anchors: { lookAt, baseline: [1.5, (yBase + baseTop) / 2, 0] },  // mid-height of the thin foot
    years: trustworthy ? yearAnchors(strata, xAt, 0, WORLD_X, yBase) : [],
    turning: {},
    floorY: yBase,
    ticks: trustworthy
      ? [...deckTicks(t0, t1, xAt, (x) => deckAt(x)), ...wallSeams(strata, xAt, 0, WORLD_X, deckAt, baseTop)]
      : [...deckTicks(t0, t1, xAt, (x) => deckAt(x))],
    strata,
  };
}

function splitMesh(arc: CoverArc, now: Date): CoverMesh {
  const hist = arc.history;
  const last = arc.lastRelease;
  const first = arc.firstRelease ?? last;
  const yBase = -7;
  const fieldTop = -4.5;
  const nowT = now.getTime() / 1000;
  const t0 = Math.min(hist.length ? hist[0]!.week : Infinity, first ? dayT(first.date) : Infinity, nowT - 86400 * 365);
  const t1 = Math.max(hist.length ? hist[hist.length - 1]!.week : 0, nowT);
  const xAt = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * WORLD_X;
  const lastT = last ? dayT(last.date) : t1;
  const cutX = xAt(lastT);
  const cumAt = cumAtFactory(arc);
  const c0 = cumAt(t0);
  const c1 = Math.max(c0 + 1, cumAt(lastT));
  const hOf = (c: number) => 4 + ((c - c0) / (c1 - c0)) * 10;
  const trustworthy = hist.length >= 2;
  const allStrata = buildStrata({
    baselineStars: arc.baselineStars || c0,
    history: arc.history,
    releases: arc.releases,
    t0,
    t1,
    yBase,
    historyTrustworthy: trustworthy,
  });
  const baseTop = yBase + BASELINE_BAND;
  const lastYear = new Date(lastT * 1000).getUTCFullYear();
  // Plateau keeps the baseline + years that begin at or before the last release; later years go to the field.
  const plateauStrata = allStrata.filter((st) => st.key === "baseline" || (st.year ?? 0) <= lastYear);
  const fieldStrata = allStrata.filter((st) => st.key !== "baseline" && (st.year ?? 0) > lastYear);

  const pts: [number, number][] = [[0, hOf(c0)]];
  for (let i = 0; i < hist.length; i++) {
    const w = hist[i]!;
    if (w.week <= t0 || w.week >= lastT) continue;
    pts.push([xAt(w.week), hOf(arc.cumulative[i]!)]);
  }
  pts.push([cutX, hOf(c1)]);
  const samples = downsample(pts, 70);
  const faces: MeshFace[] = [];
  // Plateau top only; the cliff (right cap) and front are sediment walls.
  faces.push(...stripTerrain(samples, yBase, "deck", "plateau", { front: false, back: false, left: false, right: false }));
  // Quiet field top, sunk; walls come from the thin post-cutoff layers.
  const fieldFloor = yBase - 1.5;
  const fieldSamples: [number, number][] = [[cutX, fieldTop], [WORLD_X, fieldTop - 1.5]];
  faces.push(...stripTerrain(fieldSamples, fieldFloor, "field", "field", { front: false, back: false, left: false, right: false }));

  const deckAt = (x: number) => {
    for (let i = 0; i < samples.length - 1; i++) {
      const [xa, ha] = samples[i]!;
      const [xb, hb] = samples[i + 1]!;
      if (x >= xa && x <= xb) return ha + ((x - xa) / Math.max(1e-6, xb - xa)) * (hb - ha);
    }
    return samples[samples.length - 1]![1];
  };
  let lookAt: Vec3 | undefined;
  const w = 0.7;
  arc.releases.forEach((r) => {
    const x = Math.min(cutX - w, Math.max(0, xAt(dayT(r.date))));
    const isLast = last && r.tag === last.tag && r.date === last.date;
    const h0 = deckAt(x + w / 2);
    const h = isLast ? 7 : 4.5;
    faces.push(...box(x, x + w, h0 - 0.2, h0 + h, COL_Z[0], COL_Z[1], isLast ? "column-lit" : "column", "columns"));
    if (isLast) lookAt = [x + w / 2, h0 + h, (COL_Z[0] + COL_Z[1]) / 2];
  });
  const fieldAt = (x: number) => fieldTop + ((x - cutX) / Math.max(1e-6, WORLD_X - cutX)) * -1.5;
  const sampleXs = [...samples.map((p) => p[0]), cutX, WORLD_X];
  faces.push(
    ...emitYearWalls({
      strata: plateauStrata,
      xMin: 0,
      xMax: cutX,
      z0: -DECK_DEPTH,
      z1: 0,
      xAt,
      deckAt,
      yBase,
      baseTop,
      part: "plateau",
      roleFor: () => "deck",
      left: true,
      right: true, // the cliff — last shipping year on this wall
      sampleXs,
    }),
    ...emitYearWalls({
      strata: fieldStrata,
      xMin: cutX,
      xMax: WORLD_X,
      z0: -DECK_DEPTH,
      z1: 0,
      xAt,
      deckAt: fieldAt,
      yBase: fieldFloor,
      baseTop: fieldFloor, // field fills its whole front; no baseline foot
      part: "field",
      roleFor: () => "field",
      left: false, // hidden against the cliff
      right: true,
      sampleXs,
      baseline: false,
    }),
  );
  return {
    structure: "split",
    faces,
    anchors: {
      lookAt,
      cut: [cutX, hOf(c1), -DECK_DEPTH / 2],
      shipped: [cutX / 2, (yBase + hOf(c0)) / 2, 0],
      field: [(cutX + WORLD_X) / 2, fieldTop - 0.75, -DECK_DEPTH / 2],
    },
    years: [
      ...yearAnchors(plateauStrata, xAt, 0, cutX, yBase),
      ...yearAnchors(fieldStrata, xAt, cutX, WORLD_X, fieldFloor),
    ],
    turning: { cutX },
    floorY: yBase - 1.5,
    ticks: [
      ...deckTicks(t0, lastT, xAt, (x) => deckAt(x)),
      ...deckTicks(lastT, t1, xAt, fieldAt),
      ...wallSeams(plateauStrata, xAt, 0, cutX, deckAt, baseTop),
      ...wallSeams(fieldStrata, xAt, cutX, WORLD_X, fieldAt, fieldFloor),
    ],
    strata: allStrata,
  };
}

function severedMesh(arc: CoverArc): CoverMesh {
  const releases = arc.releases;
  const gap = findMaxReleaseGap(releases);
  const tFirst = dayT(releases[0]!.date);
  const tLast = dayT(releases[releases.length - 1]!.date);
  const BLOCK = 1.1;
  // placeReleaseXs works in pixel-ish units — use a ×10 space and scale back.
  const xs = placeReleaseXs(releases.map((r) => r.date), 0, WORLD_X * 10, tFirst, tLast, BLOCK * 10).map((x) => x / 10);
  const xAt = (t: number) => ((t - tFirst) / Math.max(1, tLast - tFirst)) * WORLD_X;
  const iA = releases.findIndex((r) => r.tag === gap.from?.tag && r.date === gap.from?.date);
  const iB = releases.findIndex((r) => r.tag === gap.to?.tag && r.date === gap.to?.date);
  const gapLeftX = (xs[Math.max(0, iA)] ?? 0) + BLOCK + 0.8;
  const gapRightX = (xs[Math.max(0, iB)] ?? WORLD_X) - 0.8;
  const bedTop = 3;
  const yBase = -9; // tall canyon walls on both sides of the cut
  const chasmY = -19;

  const byYear = new Map<number, number>();
  for (const w of arc.history) {
    const y = new Date(w.week * 1000).getUTCFullYear();
    byYear.set(y, (byYear.get(y) ?? 0) + w.total);
  }
  const peak = Math.max(1, ...byYear.values());
  const colH = (d: string) => {
    const v = byYear.get(Number(d.slice(0, 4)));
    return v === undefined ? 5 : 2.5 + (v / peak) * 9;
  };

  const faces: MeshFace[] = [];
  const t0 = tFirst;
  const t1 = tLast;
  const trustworthy = arc.history.length >= 2;
  const strata = buildStrata({
    baselineStars: arc.baselineStars,
    history: arc.history,
    releases: arc.releases,
    t0,
    t1,
    yBase,
    historyTrustworthy: trustworthy,
  });
  const baseTop = yBase + BASELINE_BAND;
  const leftTop: [number, number][] = [[-2, bedTop], [gapLeftX, bedTop]];
  const rightTop: [number, number][] = [[gapRightX, bedTop], [WORLD_X + 2, bedTop]];
  faces.push(...stripTerrain(leftTop, yBase, "deck", "left", { front: false, back: false, left: false, right: false }));
  faces.push(...stripTerrain(rightTop, yBase, "deck", "right", { front: false, back: false, left: false, right: false }));
  const deckFlat = () => bedTop;
  const roleFor = () => "deck" as const;
  // Same year segments on both masses, clipped to each side so nothing spans the gap.
  // Canyon walls take the colour of the year that meets the cut.
  faces.push(
    ...emitYearWalls({
      strata,
      xMin: -2,
      xMax: gapLeftX,
      z0: -DECK_DEPTH,
      z1: 0,
      xAt,
      deckAt: deckFlat,
      yBase,
      baseTop,
      part: "left",
      roleFor,
      left: true,
      right: true, // left canyon wall
    }),
    ...emitYearWalls({
      strata,
      xMin: gapRightX,
      xMax: WORLD_X + 2,
      z0: -DECK_DEPTH,
      z1: 0,
      xAt,
      deckAt: deckFlat,
      yBase,
      baseTop,
      part: "right",
      roleFor,
      left: true, // right canyon wall
      right: true,
    }),
  );
  // The cut: a real chasm — no ground between the two sides, only a deep dark floor.
  faces.push(...box(gapLeftX, gapRightX, chasmY - 0.5, chasmY, -DECK_DEPTH, 0, "chasm", "chasm"));

  let lookAt: Vec3 | undefined;
  let gapFrom: Vec3 | undefined;
  let gapTo: Vec3 | undefined;
  releases.forEach((r, i) => {
    const x = xs[i]!;
    const h = colH(r.date);
    const isLast = i === releases.length - 1;
    const part: MeshPart = i <= iA ? "left" : "right";
    faces.push(...box(x, x + BLOCK, bedTop - 0.2, bedTop + h, COL_Z[0], COL_Z[1], isLast ? "column-lit" : "column", part));
    if (isLast) lookAt = [x + BLOCK / 2, bedTop + h, (COL_Z[0] + COL_Z[1]) / 2];
    if (i === iA) gapFrom = [gapLeftX, bedTop, 0];
    if (i === iB) gapTo = [gapRightX, bedTop, 0];
  });
  return {
    structure: "severed",
    faces,
    anchors: { lookAt, gapFrom, gapTo, cut: [(gapLeftX + gapRightX) / 2, bedTop, -DECK_DEPTH / 2], chasm: [(gapLeftX + gapRightX) / 2, chasmY, -DECK_DEPTH / 2] },
    years: [
      ...yearAnchors(strata, xAt, -2, gapLeftX, yBase),
      ...yearAnchors(strata, xAt, gapRightX, WORLD_X + 2, yBase),
    ],
    turning: { gapLeftX, gapRightX },
    floorY: chasmY - 0.5,
    ticks: [
      ...deckTicks(tFirst, tLast, xAt, () => bedTop).filter((t) => t.a[0] <= gapLeftX || t.a[0] >= gapRightX),
      ...wallSeams(strata, xAt, -2, gapLeftX, () => bedTop, baseTop),
      ...wallSeams(strata, xAt, gapRightX, WORLD_X + 2, () => bedTop, baseTop),
    ],
    strata,
  };
}

function maidenMesh(arc: CoverArc, now: Date): CoverMesh {
  const hist = arc.history;
  const nowT = now.getTime() / 1000;
  const t0 = hist.length ? hist[0]!.week : nowT - 86400 * 90;
  const t1 = Math.max(nowT, t0 + 86400);
  const xAt = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * WORLD_X * 0.55;
  const c0 = arc.cumulative[0] ?? 0;
  const c1 = Math.max(c0 + 1, arc.currentStars);
  const samples: [number, number][] =
    hist.length >= 2
      ? downsample(hist.map((w, i) => [xAt(w.week), 0.8 + ((arc.cumulative[i]! - c0) / (c1 - c0)) * 6] as [number, number]), 40)
      : [[0, 0.8], [WORLD_X * 0.55, 3]];
  const faces = terrain(samples, -2, COL_Z[0], COL_Z[1], "ridge", "ridge");
  const tip = samples[samples.length - 1]!;
  return {
    structure: "maiden",
    faces,
    anchors: { ridge: [tip[0], tip[1], (COL_Z[0] + COL_Z[1]) / 2], lookAt: arc.lastRelease ? [tip[0], tip[1], (COL_Z[0] + COL_Z[1]) / 2] : undefined },
    years: [],
    turning: {},
    floorY: -2,
    ticks: [],
    strata: [],
  };
}

/** Build the 3D cover mesh from the same arc the 2D cover uses (structure is never re-decided here). */
export function buildCoverMesh(arc: CoverArc, now: Date = new Date()): CoverMesh {
  solidSeq = 0;
  switch (arc.structure) {
    case "split":
      return splitMesh(arc, now);
    case "severed": {
      const gap = findMaxReleaseGap(arc.releases);
      if (arc.releases.length >= 2 && gap.from && gap.to) return severedMesh(arc);
      return { ...volumeMesh(arc, now), structure: "severed" };
    }
    case "maiden":
      return maidenMesh(arc, now);
    case "volume":
    default:
      return volumeMesh(arc, now);
  }
}

// ── camera / projection / lighting / painter ─────────────────────────────────

export interface CameraBasis {
  eye: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  zAxis: Vec3;
  focal: number;
}

/** Same convention as three.js `PerspectiveCamera.lookAt` (camera looks down its −z). */
export function cameraBasis(cam: CoverCamera = COVER_CAMERA): CameraBasis {
  const zAxis = normalize(sub(cam.eye, cam.target));
  const xAxis = normalize(cross(cam.up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  return { eye: cam.eye, xAxis, yAxis, zAxis, focal: 1 / Math.tan(((cam.fovDeg / 2) * Math.PI) / 180) };
}

/** Perspective projection → normalized screen (x right, y DOWN) + view depth (distance along view axis). */
export function projectPoint(p: Vec3, b: CameraBasis): { x: number; y: number; depth: number } {
  const d = sub(p, b.eye);
  const cx = dot(d, b.xAxis);
  const cy = dot(d, b.yAxis);
  const cz = dot(d, b.zAxis); // negative in front of the camera
  const w = Math.max(1e-6, -cz);
  return { x: (cx / w) * b.focal, y: -(cy / w) * b.focal, depth: w };
}

/** Lambert shading factor for a face normal. */
export function shadeFactor(normal: Vec3, light: Vec3 = COVER_LIGHT, ambient = 0.38): number {
  return ambient + (1 - ambient) * Math.max(0, dot(normal, light));
}

export interface ProjectedFace {
  face: MeshFace;
  pts2: { x: number; y: number }[];
  depth: number;
  shade: number;
}

/**
 * Lambert, plus (for walls, not tops or columns) a depth term that darkens toward
 * the back (smaller z) and the bottom (smaller y). Used by the still and the scene.
 */
export function wallDepthShade(c: Vec3, normal: Vec3, light: Vec3 = COVER_LIGHT): number {
  const lambert = shadeFactor(normal, light);
  if (normal[1] > 0.6) return lambert; // deck top: keep even lighting so ticks stay readable
  // Front face: keep year colours comparable (a y-gradient would crush tight count steps).
  if (normal[2] > 0.6) return lambert;
  const zNorm = (c[2] - -DECK_DEPTH) / DECK_DEPTH;
  const yNorm = (c[1] - -19) / (32 - -19);
  const zK = 0.68 + 0.32 * Math.max(0, Math.min(1, zNorm));
  const yK = 0.82 + 0.18 * Math.max(0, Math.min(1, yNorm));
  return lambert * zK * yK;
}

/** Back-face cull, project, shade, and sort back-to-front (painter's algorithm). */
export function projectMesh(mesh: CoverMesh, cam: CoverCamera = COVER_CAMERA, light: Vec3 = COVER_LIGHT): ProjectedFace[] {
  const b = cameraBasis(cam);
  const out: ProjectedFace[] = [];
  for (const f of mesh.faces) {
    const c = centroid(f.pts);
    if (dot(f.normal, sub(cam.eye, c)) <= 0) continue; // back face
    const pr = f.pts.map((p) => projectPoint(p, b));
    // Sort key: mean view depth of the vertices (farther first).
    const depth = pr.reduce((s, p) => s + p.depth, 0) / pr.length;
    const isColumn = f.role === "column" || f.role === "column-lit" || f.role === "chasm";
    const shade = isColumn ? shadeFactor(f.normal, light) : wallDepthShade(c, f.normal, light);
    out.push({ face: f, pts2: pr.map(({ x, y }) => ({ x, y })), depth, shade });
  }
  out.sort((a, b2) => b2.depth - a.depth);
  return out;
}

/** Canonical world box every cover is framed by — one camera AND one zoom for all repos. */
export const CANONICAL_BOX: { min: Vec3; max: Vec3 } = { min: [0, -19, -DECK_DEPTH], max: [WORLD_X, 32, 0] };

/**
 * Screen transform for the still: uniform scale from the canonical world box (same zoom for every
 * repo, so a short maiden ridge stays short), horizontally centred on that box, and vertically
 * seated so the mesh's lowest point sits on the plot floor. Shrinks only if a mesh would poke out.
 */
export function fitTransform(
  faces: ProjectedFace[],
  rect: { x0: number; y0: number; x1: number; y1: number },
  cam: CoverCamera = COVER_CAMERA,
): { scale: number; tx: number; ty: number } {
  const b = cameraBasis(cam);
  const { min, max } = CANONICAL_BOX;
  let cMinX = Infinity;
  let cMaxX = -Infinity;
  let cMinY = Infinity;
  let cMaxY = -Infinity;
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]])
      for (const z of [min[2], max[2]]) {
        const p = projectPoint([x, y, z], b);
        cMinX = Math.min(cMinX, p.x);
        cMaxX = Math.max(cMaxX, p.x);
        cMinY = Math.min(cMinY, p.y);
        cMaxY = Math.max(cMaxY, p.y);
      }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const f of faces)
    for (const p of f.pts2) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  if (!Number.isFinite(minX)) return { scale: 1, tx: rect.x0, ty: rect.y0 };
  const w = rect.x1 - rect.x0;
  const h = rect.y1 - rect.y0;
  // Width from the canonical box (same zoom for every repo); height only clamps so nothing overflows.
  void cMinY;
  void cMaxY;
  const scale = Math.min(w / Math.max(1e-6, cMaxX - cMinX), h / Math.max(1e-6, maxY - minY));
  const tx = rect.x0 + (w - (cMaxX - cMinX) * scale) / 2 - cMinX * scale;
  const ty = rect.y1 - maxY * scale;
  return { scale, tx, ty };
}
