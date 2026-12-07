/**
 * v0.7 sketch — README / OG still of the 3D cover scene.
 *
 * Pipeline: arc → `buildCoverMesh` (world-space terrain + release solids)
 *   → fixed perspective camera (`COVER_CAMERA`) → back-face cull → Lambert shade per face
 *   → painter's sort (far → near) → SVG polygons. Evidence labels are projected from
 *   world-space anchors and kept in reserved rows so depth never hides them.
 * No 3D library: cheap enough for the hosted API budget.
 */
import { escapeXml, estimateWidth } from "./format.js";
import { resolveTheme } from "./themes.js";
import type { RenderOptions, RepoData, Theme } from "./types.js";
import { DEFAULT_RENDER_OPTIONS } from "./types.js";
import { findMaxReleaseGap, formatCoverDate, type CoverArc, type CoverStructure } from "./cover.js";
import {
  CARD_HEIGHT_COVER,
  CARD_HEIGHT_COVER_OG,
  CARD_WIDTH_COVER,
  CARD_WIDTH_COVER_OG,
  coverArcFromRepoData,
  coverBottomBands,
  sentenceBlock,
  shell,
  shortHash,
  staggerAnnotationYs,
  structureLabel,
  annotationBox,
  type AxisAnnotation,
} from "./cover-render.js";
import {
  buildCoverMesh,
  cameraBasis,
  COVER_CAMERA,
  fitTransform,
  projectMesh,
  projectPoint,
  WORLD_X,
  type CoverMesh,
  type CoverTick,
  type FaceRole,
  type MeshFace,
  type Vec3,
} from "./cover-mesh.js";

export interface Palette3d {
  bg: string;
  title: string;
  muted: string;
  label: string;
  cap: string;
  roles: Record<FaceRole, string>;
}

export function palette3d(structure: CoverStructure, theme: Theme): Palette3d {
  if (structure === "split")
    return {
      bg: "#140d0a",
      title: "#fdba74",
      muted: "#a8a29e",
      label: "#fed7aa",
      cap: "#fb923c",
      roles: { deck: "#ea580c", baseline: "#9a3412", column: "#fdba74", "column-lit": "#fff7ed", field: "#57534e", chasm: "#0c0a09", ridge: "#ea580c" },
    };
  if (structure === "severed")
    return {
      bg: "#071510",
      title: "#a7f3d0",
      muted: "#6ee7b7",
      label: "#a7f3d0",
      cap: "#d1fae5",
      roles: { deck: "#047857", baseline: "#065f46", column: "#34d399", "column-lit": "#ecfdf5", field: "#064e3b", chasm: "#010604", ridge: "#10b981" },
    };
  if (structure === "maiden")
    return {
      bg: theme.background[0] ?? "#0b1220",
      title: theme.title,
      muted: theme.muted,
      label: theme.title,
      cap: theme.accent,
      roles: { deck: theme.accent, baseline: theme.accent, column: theme.accent, "column-lit": theme.title, field: theme.barTrack, chasm: "#000000", ridge: theme.accent },
    };
  return {
    bg: "#0b1220",
    title: "#e2e8f0",
    muted: "#94a3b8",
    label: "#cbd5e1",
    cap: "#f0abfc",
    roles: { deck: "#2563eb", baseline: "#1e3a8a", column: "#38bdf8", "column-lit": "#a5f3fc", field: "#1e293b", chasm: "#020617", ridge: "#2563eb" },
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shadeHex(hex: string, k: number): string {
  const [r, g, b] = hexToRgb(hex);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${[c(r), c(g), c(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function lerpHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
  return `#${[c(ar + (br - ar) * k), c(ag + (bg - ag) * k), c(ab + (bb - ab) * k)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Same family as clsx's quiet field — used for any year with 0 releases. */
export const QUIET_GREY = "#57534e";

/** Rec. 709 luma, 0..255. */
export function luma(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Minimum luma gap between adjacent stepped shipping colours (tested). */
export const MIN_LUMA_STEP = 22;

/**
 * Stepped shipping fill: `tone` is a 0..1 rank among unique positive release
 * counts. The dark and light ends are far enough apart that adjacent ranks
 * differ by at least MIN_LUMA_STEP.
 */
export function shippingFill(deckHex: string, tone: number): string {
  const t = Math.max(0, Math.min(1, tone));
  // Lift the dark end so the fewest-release year still reads against the
  // near-black card background (marked's leftmost shipping band was disappearing).
  const dark = lerpHex(shadeHex(deckHex, 0.73), "#ffffff", 0.16);
  const light = lerpHex(shadeHex(deckHex, 1.2), "#ffffff", 0.76);
  return lerpHex(dark, light, t);
}

/** Padding on each side of a year label inside its projected segment, in px. */
export const YEAR_LABEL_PAD = 4;
export const YEAR_LABEL_SIZE = 11;

/**
 * Year-axis label text.
 *
 * Prefer "YYYY · N" (N is that year's release count, and may be 0). If that is
 * wider than the projected segment width minus YEAR_LABEL_PAD on each side,
 * fall back to "YYYY". If the year alone still does not fit, skip the label
 * (return null).
 */
export function chooseYearLabel(year: number, releases: number, segmentWidthPx: number, fontSize = YEAR_LABEL_SIZE): string | null {
  const budget = segmentWidthPx - YEAR_LABEL_PAD * 2;
  const full = `${year} · ${releases}`;
  if (estimateWidth(full, fontSize) <= budget) return full;
  const yearOnly = String(year);
  if (estimateWidth(yearOnly, fontSize) <= budget) return yearOnly;
  return null;
}

export function yearSegmentWidthPx(
  yt: { at: [number, number, number]; x0: number; x1: number },
  toScreen: (p: [number, number, number]) => { x: number; y: number },
): number {
  const y = yt.at[1];
  const z = yt.at[2];
  return Math.abs(toScreen([yt.x1, y, z]).x - toScreen([yt.x0, y, z]).x);
}


/**
 * Shared still / scene colour: role palette, then release-count tone for year
 * segments, then the (already depth-aware) shade factor.
 */
export function faceFill(
  face: { role: FaceRole; stratum?: "baseline" | number; tone?: number; releases?: number; quiet?: boolean },
  pal: Palette3d,
  shade: number,
): string {
  let base = pal.roles[face.role];
  if (face.stratum !== undefined && face.stratum !== "baseline") {
    if (face.quiet || face.releases === 0) {
      // Quiet years share one grey (clsx field colour) so 2025/2026 merge with the field.
      base = face.role === "field" ? pal.roles.field : QUIET_GREY;
    } else if (face.tone !== undefined) {
      // Shipping years use the structure's deck palette (not the field grey).
      base = shippingFill(pal.roles.deck, face.tone);
    }
  }
  const k = face.role === "column-lit" ? 0.78 + 0.22 * shade : face.role === "chasm" ? 1 : shade;
  return shadeHex(base, k);
}

function boxesOverlap(a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

const MONO = "ui-monospace, Menlo, monospace";

export interface Still3d {
  svgBody: string;
  /** Screen-space positions of evidence anchors (for tests / overlap checks). */
  screen: Record<string, { x: number; y: number }>;
  plot: { x0: number; y0: number; x1: number; y1: number };
  labelRowY: number;
  faceCount: number;
}

/** Render the mesh as shaded polygons inside `plot`, returning a projector for anchors. */
export function drawMesh(mesh: CoverMesh, pal: Palette3d, plot: { x0: number; y0: number; x1: number; y1: number }) {
  const faces = projectMesh(mesh);
  const fit = fitTransform(faces, plot);
  const basis = cameraBasis(COVER_CAMERA);
  const toScreen = (p: Vec3) => {
    const pr = projectPoint(p, basis);
    return { x: pr.x * fit.scale + fit.tx, y: pr.y * fit.scale + fit.ty };
  };
  let polys = "";
  for (const f of faces) {
    const fill = faceFill(f.face, pal, f.shade);
    const d = f.pts2.map((p) => `${(p.x * fit.scale + fit.tx).toFixed(1)},${(p.y * fit.scale + fit.ty).toFixed(1)}`).join(" ");
    const extra =
      f.face.stratum !== undefined
        ? ` data-rbc-stratum="${f.face.stratum}" data-rbc-releases="${f.face.releases ?? 0}"`
        : "";
    polys += `    <polygon data-rbc-face="${f.face.role}"${extra} points="${d}" fill="${fill}" stroke="${fill}" stroke-width="0.55" stroke-linejoin="round"/>\n`;
  }
  for (const t of mesh.ticks) {
    const a = toScreen(t.a);
    const b = toScreen(t.b);
    const { color, width, opacity } = tickStyle(t, pal);
    polys += `    <line data-rbc-tick="${t.kind}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"/>\n`;
  }
  return { polys, toScreen, faceCount: faces.length };
}

export function tickStyle(t: CoverTick, pal: Palette3d): { color: string; width: number; opacity: number } {
  if (t.kind === "quarter") return { color: pal.title, width: 0.7, opacity: 0.28 };
  if (t.kind === "year") return { color: pal.title, width: 1.15, opacity: 0.5 };
  // Front-face seams — always drawn, even when adjacent tones match.
  return { color: "#020617", width: t.kind === "year-seam" ? 0.9 : 0.8, opacity: 0.45 };
}

function text(x: number, y: number, s: string, fill: string, size: number, anchor: "start" | "middle" | "end", attrs = ""): string {
  return `  <text${attrs ? ` ${attrs}` : ""} x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${fill}" font-family="${MONO}" font-size="${size}" text-anchor="${anchor}">${escapeXml(s)}</text>\n`;
}

function leader(x1: number, y1: number, x2: number, y2: number, stroke: string, attrs = ""): string {
  return `  <line${attrs ? ` ${attrs}` : ""} x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85"/>\n`;
}

/** Anchor a top-row label over screen x, clamped on-card. */
function rowLabel(ax: number, x0: number, x1: number, s: string, size: number): { x: number; anchor: "start" | "middle" | "end" } {
  const w = estimateWidth(s, size);
  if (ax + w / 2 > x1) return { x: Math.max(x0, Math.min(x1, ax + 10)), anchor: "end" };
  if (ax - w / 2 < x0) return { x: Math.max(x0, ax - 10), anchor: "start" };
  return { x: ax, anchor: "middle" };
}


/** Shared plot box for the still and for rest-pose scene / test projections. */
export function cover3dPlot(width: number, height: number, structure: string, hasSeveredGap: boolean) {
  const og = width >= 1100;
  const bands = coverBottomBands(width, height, { axisLabels: true });
  const labelRowY = og ? 132 : 108;
  const severed = structure === "severed" && hasSeveredGap;
  return {
    og,
    bands,
    padX: bands.padX,
    labelRowY,
    plot: {
      x0: bands.padX,
      x1: width - bands.padX,
      y0: labelRowY + (og ? 22 : 16),
      y1: severed ? bands.plotBottom - (og ? 44 : 36) : bands.plotBottom,
    },
  };
}

export function renderCover3dFromArc(arc: CoverArc, fullName: string, width: number, height: number, theme: Theme, id: string, now: Date): string {
  const pal = palette3d(arc.structure, theme);
  const severed = arc.structure === "severed" && Boolean(findMaxReleaseGap(arc.releases).from);
  const { og, bands, padX, labelRowY, plot } = cover3dPlot(width, height, arc.structure, severed);
  const titleSize = og ? 36 : 26;
  const labelSize = og ? 13 : 11;
  const mesh = buildCoverMesh(arc, now);
  const { polys, toScreen, faceCount } = drawMesh(mesh, pal, plot);
  let ev = "";
  let axis = "";

  const a = mesh.anchors;
  const occupied: { x0: number; x1: number; y0: number; y1: number }[] = [];
  if (arc.structure === "volume" || arc.structure === "maiden") {
    if (a.lookAt && arc.lastRelease) {
      // NOW lives in the reserved label row ABOVE all geometry, with a look-at leader down to the lit column.
      const s = toScreen(a.lookAt);
      const label = `NOW · ${arc.lastRelease.tag} · ${formatCoverDate(arc.lastRelease.date)}`;
      const r = rowLabel(s.x, padX, width - padX, label, labelSize);
      ev += leader(s.x, labelRowY + 5, s.x, s.y - 3, pal.cap, 'data-rbc-lineage="1" data-rbc-lookat="1"');
      ev += text(r.x, labelRowY, label, pal.cap, labelSize, r.anchor, 'data-rbc-role="axis" data-rbc-label="look-at" data-rbc-lookat="1"');
    }
    if (arc.structure === "volume" && a.baseline && arc.history.length >= 2 && arc.baselineStars > 0) {
      const s = toScreen(a.baseline);
      const since = formatCoverDate(new Date(arc.history[0]!.week * 1000).toISOString().slice(0, 10));
      ev += text(s.x + 6, s.y + 4, `BASELINE · ${arc.baselineStars.toLocaleString("en-US")}★ before ${since}`, "#e0e7ff", og ? 12 : 10, "start", 'data-rbc-label="baseline"');
    }
    if (arc.historyPartial && arc.history.length < 2) {
      // On the deck's front face — never in the label row where it could collide with NOW.
      const s = toScreen([WORLD_X / 2, mesh.floorY + 2, 0]);
      ev += text(s.x, s.y, "STAR HISTORY INCOMPLETE · deck drawn flat", "#cbd5e1", labelSize, "middle", 'data-rbc-label="incomplete"');
    }
  } else if (arc.structure === "split") {
    const last = arc.lastRelease!;
    if (a.lookAt) {
      const s = toScreen(a.lookAt);
      const label = `LAST RELEASE · ${last.tag} · ${formatCoverDate(last.date)}`;
      const r = rowLabel(s.x, padX, width - padX, label, labelSize + 1);
      ev += leader(s.x, labelRowY + 5, s.x, s.y - 3, pal.cap, 'data-rbc-lineage="1" data-rbc-lookat="1"');
      ev += text(r.x, labelRowY, label, pal.cap, labelSize + 1, r.anchor, 'data-rbc-lookat="1" data-rbc-label="turning-point"');
    }
    if (a.shipped) {
      const s = toScreen(a.shipped);
      const first = arc.firstRelease;
      const note = first && first.tag !== last.tag ? `SHIPPED · ${first.tag} → ${last.tag}` : "SHIPPED";
      ev += text(s.x, s.y + 4, note, "#fff7ed", og ? 13 : 11, "middle", 'data-rbc-label="shipped"');
    }
    if (a.field) {
      const s = toScreen(a.field);
      const quiet = arc.daysSinceLastRelease !== undefined ? `${arc.daysSinceLastRelease} DAYS · NO RELEASE` : "NO RELEASE";
      // The quiet lives in the empty air above the sunken field.
      const qy = s.y - (og ? 70 : 52);
      ev += text(s.x, qy, "QUIET FIELD", pal.muted, og ? 16 : 14, "middle", 'data-rbc-label="quiet-field" letter-spacing="3"');
      ev += text(s.x, qy + (og ? 24 : 20), quiet, pal.label, og ? 13 : 12, "middle", 'data-rbc-label="quiet-days"');
    }
  } else if (severed) {
    const gap = findMaxReleaseGap(arc.releases);
    const last = arc.releases[arc.releases.length - 1]!;
    let cutBox: ReturnType<typeof annotationBox> | undefined;
    if (a.cut) {
      const s = toScreen(a.cut);
      const c = toScreen(a.chasm ?? a.cut);
      const label = `${gap.days}-DAY CUT`;
      ev += leader(s.x, labelRowY + 5, s.x, c.y - 4, pal.muted, 'data-rbc-label="cut-leader"');
      ev += text(s.x, labelRowY, label, pal.title, labelSize + 2, "middle", 'data-rbc-label="cut" letter-spacing="2"');
      // letter-spacing widens the label — pad the estimate.
      cutBox = annotationBox({ x: s.x, y: labelRowY, text: `${label}    `, anchor: "middle", fontSize: labelSize + 2 }, 10);
      ev += text(c.x, c.y - 8, "NO RELEASE", pal.muted, labelSize, "middle", 'data-rbc-label="no-release"');
    }
    const from = toScreen(a.gapFrom!);
    const to = toScreen(a.gapTo!);
    const look = toScreen(a.lookAt!);
    const rowY = plot.y1 + (og ? 22 : 18);
    // Both sides of the cut: absolute dates in the axis rows (staggered, above the caption band).
    const anns: AxisAnnotation[] = [
      { x: from.x, y: rowY, text: `${gap.from!.tag} · ${formatCoverDate(gap.from!.date)}`, anchor: "end", fontSize: 11 },
      { x: to.x, y: rowY, text: `${gap.to!.tag} · ${formatCoverDate(gap.to!.date)}`, anchor: "start", fontSize: 11 },
    ];
    const dateMax = bands.axisBaseline ? bands.axisBaseline - (YEAR_LABEL_SIZE + 8) : bands.captionTop - 4;
    const ys = staggerAnnotationYs(anns, { minBaseline: rowY, maxBaseline: Math.max(rowY, dateMax), lineGap: og ? 20 : 17 });
    const keys = ["gap-from", "gap-to"];
    anns.forEach((ann, i) => {
      const target = i === 0 ? from : to;
      ev += leader(target.x, target.y + 2, target.x, ys[i]! - 11, pal.muted);
      ev += text(ann.x, ys[i]!, ann.text, pal.muted, 11, ann.anchor, `data-rbc-role="axis" data-rbc-label="${keys[i]}"`);
      occupied.push(annotationBox({ ...ann, y: ys[i]! }, 6));
    });
    if (a.chasm) {
      const c = toScreen(a.chasm);
      occupied.push(annotationBox({ x: c.x, y: c.y - 8, text: "NO RELEASE", anchor: "middle", fontSize: labelSize }, 6));
    }
    // Which line to look at now: the last release, in the top label row (like NOW on volume).
    const lastLabel = `NOW · last ${last.tag} · ${formatCoverDate(last.date)}`;
    const r = rowLabel(look.x, padX, width - padX, lastLabel, labelSize);
    // If it would collide with the cut label, drop it one row (still above the geometry's lit column).
    let nowY = labelRowY;
    if (cutBox && boxesOverlap(annotationBox({ x: r.x, y: nowY, text: lastLabel, anchor: r.anchor, fontSize: labelSize }), cutBox)) {
      nowY = labelRowY + (og ? 22 : 18);
    }
    ev += leader(look.x, nowY + 5, look.x, look.y - 3, pal.cap, 'data-rbc-lineage="1" data-rbc-lookat="1"');
    ev += text(r.x, nowY, lastLabel, pal.cap, labelSize, r.anchor, 'data-rbc-role="axis" data-rbc-label="last-release" data-rbc-lookat="1"');
  }

  // Year labels at the centre of each visible segment, in the axis band (never the caption).
  // Severed uses this same lower row; cut-edge dates stay on the row above it.
  if (bands.axisBaseline) {
    for (const yt of mesh.years) {
      const label = chooseYearLabel(yt.year, yt.releases, yearSegmentWidthPx(yt, toScreen), YEAR_LABEL_SIZE);
      if (!label) continue;
      const s = toScreen(yt.at);
      if (s.x < padX || s.x > width - padX) continue;
      const box = annotationBox({ x: s.x, y: bands.axisBaseline, text: label, anchor: "middle", fontSize: YEAR_LABEL_SIZE }, 4);
      if (box.y1 > bands.captionTop - 1) continue;
      if (occupied.some((o) => boxesOverlap(box, o))) continue;
      axis += text(s.x, bands.axisBaseline, label, pal.muted, YEAR_LABEL_SIZE, "middle", `data-rbc-role="axis" data-rbc-year="${yt.year}"`);
    }
  }

  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="${MONO}" font-size="12" letter-spacing="2">${structureLabel(arc.structure)}${arc.structure === "split" && arc.transition ? " · TRANSITION" : ""}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <g class="rbc-3d" data-rbc-mesh="${mesh.structure}" data-rbc-faces="${faceCount}">
${polys}  </g>
${axis}${ev}${sentenceBlock(arc.sentence, padX, bands.captionBaseline, (width - padX * 2) * 0.86, pal.title, og ? 17 : arc.structure === "severed" ? 14 : 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id).replace(
    'data-rbc-cover="1"',
    'data-rbc-cover="1" data-rbc-3d="1"',
  );
}

/** Render the 3D cover still (README `cover` or OG `cover-og`) from repo data. */
export function renderCover3dCard(data: RepoData, options: Partial<RenderOptions> = {}, now: Date = new Date()): string {
  const opts: RenderOptions = { ...DEFAULT_RENDER_OPTIONS, ...options, hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide, show: options.show ?? DEFAULT_RENDER_OPTIONS.show, colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors };
  const theme = resolveTheme(opts.theme, opts.colors);
  const og = opts.layout === "cover-og";
  const width = og ? CARD_WIDTH_COVER_OG : CARD_WIDTH_COVER;
  const height = og ? CARD_HEIGHT_COVER_OG : CARD_HEIGHT_COVER;
  const id = `rbc-cover3d-${shortHash(`${data.fullName}|${opts.layout}|${theme.name}`)}`;
  return renderCover3dFromArc(coverArcFromRepoData(data, now), data.fullName, width, height, theme, id, now);
}

/** Labels attached to 3D anchors — the still projects them, the scene keeps them as CSS2D overlays. */
export interface CoverSceneLabel {
  id: string;
  text: string;
  at: [number, number, number];
  color: string;
  role: string;
  lookAt?: boolean;
  /** CSS letter-spacing in px (still / scene). */
  letterSpacing?: number;
}

export function coverSceneLabels(arc: CoverArc, mesh: CoverMesh, pal: Palette3d): CoverSceneLabel[] {
  const out: CoverSceneLabel[] = [];
  const a = mesh.anchors;
  // Same rest-pose projection as the README still, so skip/fallback matches (including severed).
  {
    const hasGap = Boolean(findMaxReleaseGap(arc.releases).from);
    const { plot } = cover3dPlot(CARD_WIDTH_COVER, CARD_HEIGHT_COVER, arc.structure, hasGap);
    const { toScreen } = drawMesh(mesh, pal, plot);
    for (const yt of mesh.years) {
      const label = chooseYearLabel(yt.year, yt.releases, yearSegmentWidthPx(yt, toScreen), YEAR_LABEL_SIZE);
      if (!label) continue;
      out.push({ id: `year-${yt.year}`, text: label, at: yt.at, color: pal.muted, role: "axis" });
    }
  }
  if ((arc.structure === "volume" || arc.structure === "maiden") && a.lookAt && arc.lastRelease) {
    out.push({
      id: "look-at",
      text: `NOW · ${arc.lastRelease.tag} · ${formatCoverDate(arc.lastRelease.date)}`,
      at: a.lookAt,
      color: pal.cap,
      role: "look-at",
      lookAt: true,
    });
  }
  if (arc.structure === "volume" && a.baseline && arc.history.length >= 2 && arc.baselineStars > 0) {
    const since = formatCoverDate(new Date(arc.history[0]!.week * 1000).toISOString().slice(0, 10));
    out.push({
      id: "baseline",
      text: `BASELINE · ${arc.baselineStars.toLocaleString("en-US")}★ before ${since}`,
      at: a.baseline,
      color: "#e0e7ff",
      role: "baseline",
    });
  }
  if (arc.historyPartial && arc.history.length < 2) {
    out.push({
      id: "incomplete",
      text: "STAR HISTORY INCOMPLETE · deck drawn flat",
      at: [WORLD_X / 2, mesh.floorY + 2, 0],
      color: "#cbd5e1",
      role: "incomplete",
    });
  }
  if (arc.structure === "split" && arc.lastRelease) {
    const last = arc.lastRelease;
    if (a.lookAt) {
      out.push({
        id: "turning-point",
        text: `LAST RELEASE · ${last.tag} · ${formatCoverDate(last.date)}`,
        at: a.lookAt,
        color: pal.cap,
        role: "turning-point",
        lookAt: true,
      });
    }
    if (a.shipped) {
      const first = arc.firstRelease;
      const note = first && first.tag !== last.tag ? `SHIPPED · ${first.tag} → ${last.tag}` : "SHIPPED";
      out.push({ id: "shipped", text: note, at: a.shipped, color: "#fff7ed", role: "shipped" });
    }
    if (a.field) {
      const quiet = arc.daysSinceLastRelease !== undefined ? `${arc.daysSinceLastRelease} DAYS · NO RELEASE` : "NO RELEASE";
      out.push({ id: "quiet-field", text: "QUIET FIELD", at: a.field, color: pal.muted, role: "quiet-field", letterSpacing: 3 });
      out.push({ id: "quiet-days", text: quiet, at: [a.field[0], a.field[1] - 2, a.field[2]], color: pal.label, role: "quiet-days" });
    }
  }
  if (arc.structure === "severed") {
    const gap = findMaxReleaseGap(arc.releases);
    const last = arc.releases[arc.releases.length - 1];
    if (a.cut && gap.days) {
      out.push({ id: "cut", text: `${gap.days}-DAY CUT`, at: a.cut, color: pal.title, role: "cut", letterSpacing: 2 });
    }
    if (a.chasm) out.push({ id: "no-release", text: "NO RELEASE", at: a.chasm, color: pal.muted, role: "no-release" });
    if (a.gapFrom && gap.from) {
      out.push({ id: "gap-from", text: `${gap.from.tag} · ${formatCoverDate(gap.from.date)}`, at: a.gapFrom, color: pal.muted, role: "gap-from" });
    }
    if (a.gapTo && gap.to) {
      out.push({ id: "gap-to", text: `${gap.to.tag} · ${formatCoverDate(gap.to.date)}`, at: a.gapTo, color: pal.muted, role: "gap-to" });
    }
    if (a.lookAt && last) {
      out.push({
        id: "last-release",
        text: `NOW · last ${last.tag} · ${formatCoverDate(last.date)}`,
        at: a.lookAt,
        color: pal.cap,
        role: "last-release",
        lookAt: true,
      });
    }
  }
  return out;
}
