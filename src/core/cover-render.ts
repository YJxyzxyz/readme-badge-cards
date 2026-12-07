import { escapeXml, estimateWidth, wrapText } from "./format.js";
import { resolveTheme } from "./themes.js";
import type { RenderOptions, RepoData, Theme } from "./types.js";
import { DEFAULT_RENDER_OPTIONS } from "./types.js";
import {
  buildCoverArc,
  daysBetween,
  findMaxReleaseGap,
  formatCoverDate,
  placeReleaseXs,
  type CoverArc,
  type CoverRelease,
  type CoverStructure,
} from "./cover.js";

export const CARD_WIDTH_COVER = 840;
export const CARD_HEIGHT_COVER = 440;
export const CARD_WIDTH_COVER_OG = 1200;
export const CARD_HEIGHT_COVER_OG = 630;

export function isCoverLayout(layout: string): boolean {
  return layout === "cover" || layout === "cover-og";
}

/**
 * Shared bottom layout for every cover structure.
 * Caption (verifiable sentence) lives in its own band below any axis/year/tick labels,
 * so the sentence never shares a baseline with years — at 840, OG 1200, or other sizes.
 */
export function coverBottomBands(
  width: number,
  height: number,
  opts: { axisLabels?: boolean } = {},
): {
  padX: number;
  captionTop: number;
  captionBaseline: number;
  axisBaseline: number | null;
  /** Floor of the plot / deck / chain — always above the axis + caption bands. */
  plotBottom: number;
  captionBandH: number;
  axisBandH: number;
} {
  const og = width >= 1100 || height >= 600;
  const padX = og ? 70 : Math.max(24, Math.round(width * 0.057));
  // Dedicated caption band (up to ~3 bold lines) — kept clear of axis/year ticks.
  const captionBandH = Math.max(56, Math.round(height * (og ? 0.12 : 0.145)));
  const axisBandH = opts.axisLabels ? Math.max(22, Math.round(height * 0.06)) : 0;
  const captionTop = height - captionBandH;
  const plotBottom = captionTop - axisBandH - (opts.axisLabels ? 4 : 8);
  const captionBaseline = captionTop + Math.max(18, Math.round(captionBandH * 0.36));
  const axisBaseline = opts.axisLabels ? plotBottom + Math.max(14, Math.round(axisBandH * 0.65)) : null;
  return { padX, captionTop, captionBaseline, axisBaseline, plotBottom, captionBandH, axisBandH };
}

export interface AxisAnnotation {
  x: number;
  y: number;
  text: string;
  anchor: "start" | "middle" | "end";
  fontSize: number;
}

/** Axis-aligned box for a text annotation, using the same width estimate as wrapping. */
export function annotationBox(ann: AxisAnnotation, pad = 6): { x0: number; x1: number; y0: number; y1: number } {
  const w = estimateWidth(ann.text, ann.fontSize) + pad * 2;
  const left = ann.anchor === "end" ? ann.x - w : ann.anchor === "middle" ? ann.x - w / 2 : ann.x;
  return { x0: left, x1: left + w, y0: ann.y - ann.fontSize, y1: ann.y + 3 };
}

function boxesOverlap(a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }, gap = 2): boolean {
  return a.x0 < b.x1 + gap && a.x1 + gap > b.x0 && a.y0 < b.y1 + gap && a.y1 + gap > b.y0;
}

/**
 * Vertically stagger overlapping axis labels so they do not collide,
 * staying between minBaseline and maxBaseline (max stays above the caption band).
 */
export function staggerAnnotationYs(
  anns: AxisAnnotation[],
  bounds: { minBaseline: number; maxBaseline: number; lineGap?: number },
): number[] {
  const lineGap = bounds.lineGap ?? 20;
  const ys = anns.map((a) => Math.min(bounds.maxBaseline, Math.max(bounds.minBaseline, a.y)));
  const boxAt = (i: number) => annotationBox({ ...anns[i]!, y: ys[i]! });
  const hitsEarlier = (i: number) => {
    const box = boxAt(i);
    for (let j = 0; j < i; j++) if (boxesOverlap(box, boxAt(j))) return true;
    return false;
  };

  for (let i = 0; i < anns.length; i++) {
    let steps = 0;
    while (hitsEarlier(i) && steps < 6) {
      const down = ys[i]! + lineGap;
      if (down <= bounds.maxBaseline) ys[i] = down;
      else if (ys[i]! - lineGap >= bounds.minBaseline) ys[i] = ys[i]! - lineGap;
      else break;
      steps += 1;
    }
  }
  return ys;
}


export function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function catmull(points: [number, number][], step = 0): string {
  if (points.length < 2) return "";
  const st = step || Math.max(1, Math.floor(points.length / 90));
  const pts: [number, number][] = [];
  for (let i = 0; i < points.length; i += st) pts.push(points[i]!);
  if (pts[pts.length - 1] !== points[points.length - 1]) pts.push(points[points.length - 1]!);
  if (pts.length === 2) return `M ${pts[0]![0].toFixed(2)},${pts[0]![1].toFixed(2)} L ${pts[1]![0].toFixed(2)},${pts[1]![1].toFixed(2)}`;
  const d = [`M ${pts[0]![0].toFixed(2)},${pts[0]![1].toFixed(2)}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1]!;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d.push(`C ${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`);
  }
  return d.join(" ");
}

export function shell(width: number, height: number, bg: string, body: string, id: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Project cover" data-rbc-cover="1" id="${id}">
${bg}
${body}
</svg>`;
}

export function structureLabel(s: CoverStructure): string {
  switch (s) {
    case "volume":
      return "PROJECT COVER · VOLUME";
    case "split":
      return "PROJECT COVER · SPLIT";
    case "severed":
      return "PROJECT COVER · SEVERED CHAIN";
    case "maiden":
      return "PROJECT COVER · MAIDEN VOYAGE";
  }
}


export function sentenceBlock(text: string, x: number, y: number, width: number, fill: string, fontSize = 15): string {
  // Measure as bold + keep a small width margin — system UI @ 600 runs wider than the estimate.
  const lines = wrapText(text, Math.max(120, Math.floor(width * 0.92)), fontSize, 3, true);
  return lines
    .map((line, i) => `  <text data-rbc-role="caption" x="${x}" y="${y + i * (fontSize + 5)}" fill="${fill}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${fontSize}" font-weight="600">${escapeXml(line)}</text>`)
    .join("\n");
}

export function paletteFor(structure: CoverStructure, theme: Theme): {
  bg: string;
  title: string;
  muted: string;
  mass: string;
  stroke: string;
  accent: string;
  bright: string;
  cap: string;
  field: string;
  cut: string;
} {
  // Prefer structure-distinct palettes so two repos never look like one poster recolored.
  if (structure === "split") {
    return {
      bg: "#140d0a",
      title: "#fdba74",
      muted: "#a8a29e",
      mass: "#ea580c",
      stroke: "#fdba74",
      accent: "#f97316",
      bright: "#fed7aa",
      cap: "#fb923c",
      field: "#1c1410",
      cut: "#f97316",
    };
  }
  if (structure === "severed") {
    return {
      bg: "#071510",
      title: "#a7f3d0",
      muted: "#6ee7b7",
      mass: "#10b981",
      stroke: "#34d399",
      accent: "#34d399",
      bright: "#6ee7b7",
      cap: "#a7f3d0",
      field: "#04110c",
      cut: "#34d399",
    };
  }
  if (structure === "maiden") {
    return {
      bg: theme.background[0] ?? "#0b1220",
      title: theme.title,
      muted: theme.muted,
      mass: theme.accent,
      stroke: theme.accent,
      accent: theme.accent,
      bright: theme.accent,
      cap: theme.title,
      field: theme.barTrack,
      cut: theme.border,
    };
  }
  return {
    bg: "#0b1220",
    title: "#e2e8f0",
    muted: "#94a3b8",
    mass: "#1d4ed8",
    stroke: "#93c5fd",
    accent: "#38bdf8",
    bright: "#67e8f9",
    cap: "#f0abfc",
    field: "#020617",
    cut: "#64748b",
  };
}

function renderVolume(arc: CoverArc, fullName: string, width: number, height: number, theme: Theme, id: string): string {
  const pal = paletteFor("volume", theme);
  const bands = coverBottomBands(width, height, { axisLabels: true });
  const padX = bands.padX;
  const x0 = padX;
  const x1 = width - padX;
  const yTop = height >= 600 ? 220 : Math.round(height * 0.34);
  const yFloor = bands.plotBottom;
  const hist = arc.history;
  const cum = arc.cumulative;
  if (!hist.length || !cum.length) {
    return shell(
      width,
      height,
      `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`,
      `  <text x="${padX}" y="48" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("volume")}</text>
  <text x="${padX}" y="96" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="28" font-weight="700">${escapeXml(fullName)}</text>
  <text x="${padX}" y="160" fill="${pal.muted}" font-size="13">Not enough star history yet to draw the deck.</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}`,
      id,
    );
  }

  const t0 = hist[0]!.week;
  const t1 = hist[hist.length - 1]!.week;
  const cMax = Math.max(arc.currentStars, ...cum, 1);
  const xAt = (t: number) => x0 + ((t - t0) / Math.max(1, t1 - t0)) * (x1 - x0);
  const yCum = (c: number) => yFloor - (c / cMax) * (yFloor - yTop);

  const pts: [number, number][] = hist.map((w, i) => [xAt(w.week), yCum(cum[i] ?? cMax)]);
  const top = catmull(pts);
  const area = `${top} L ${x1.toFixed(2)},${yFloor.toFixed(2)} L ${x0.toFixed(2)},${yFloor.toFixed(2)} Z`;

  // Monthly release columns sitting ON the deck (history window only).
  const byMonth = new Map<string, number>();
  for (const r of arc.releases) {
    const key = r.date.slice(0, 7);
    byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
  }
  const months: { key: string; n: number }[] = [];
  const start = new Date(t0 * 1000);
  const end = new Date(t1 * 1000);
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth() + 1;
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth() + 1;
  while (y < endY || (y === endY && m <= endM)) {
    const key = `${y.toString().padStart(4, "0")}-${m.toString().padStart(2, "0")}`;
    months.push({ key, n: byMonth.get(key) ?? 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  const maxM = Math.max(1, ...months.map((x) => x.n));
  const colW = (x1 - x0) / Math.max(1, months.length);
  const colHMax = height === CARD_HEIGHT_COVER_OG ? 72 : 52;
  const currentYear = new Date(t1 * 1000).getUTCFullYear();

  const cumAt = (t: number) => {
    let val = cum[0] ?? arc.baselineStars;
    for (let i = 0; i < hist.length; i++) {
      if (hist[i]!.week <= t) val = cum[i]!;
      else break;
    }
    return val;
  };

  let cols = "";
  months.forEach((row, i) => {
    if (row.n <= 0) return;
    const cx = x0 + i * colW;
    const h = Math.max(8, (row.n / maxM) * colHMax);
    const [yy, mm] = row.key.split("-").map(Number) as [number, number];
    const mid = Date.UTC(yy, mm - 1, 15) / 1000;
    const deckY = yCum(cumAt(mid));
    const fill = yy === currentYear ? pal.bright : pal.accent;
    const op = yy === currentYear ? 0.95 : 0.7;
    cols += `    <rect x="${cx.toFixed(2)}" y="${(deckY - h).toFixed(2)}" width="${Math.max(2.2, colW - 1).toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" opacity="${op}"/>\n`;
  });

  let years = "";
  const y0 = new Date(t0 * 1000).getUTCFullYear();
  const y1 = new Date(t1 * 1000).getUTCFullYear();
  for (let yr = y0; yr <= y1; yr++) {
    const t = Date.UTC(yr, 0, 1) / 1000;
    if (t < t0 || t > t1) continue;
    years += `  <text data-rbc-role="axis" x="${xAt(t).toFixed(1)}" y="${(bands.axisBaseline ?? yFloor + 20).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle">${yr}</text>\n`;
  }

  let cap = "";
  let lookAt = "";
  if (arc.lastRelease) {
    const lt = Date.parse(`${arc.lastRelease.date}T00:00:00Z`) / 1000;
    const lx = Math.min(x1, Math.max(x0, xAt(lt)));
    const ly = yCum(arc.currentStars);
    cap = `  <rect data-rbc-lookat="1" x="${(lx - 5).toFixed(1)}" y="${(ly - 14).toFixed(1)}" width="10" height="14" fill="${pal.cap}"/>\n`;
    // Lineage cue: which release to look at now — not a turning-point invention.
    const label = `NOW · ${arc.lastRelease.tag} · ${formatCoverDate(arc.lastRelease.date)}`;
    // Prefer left of the marker when near the right edge so the tag stays on-card.
    const nearRight = lx > x0 + (x1 - x0) * 0.72;
    const labelX = nearRight ? Math.max(x0 + 4, lx - 12) : Math.min(x1 - 4, lx + 12);
    const anchor = nearRight ? "end" : "start";
    lookAt = `  <text data-rbc-role="axis" data-rbc-label="look-at" x="${labelX.toFixed(1)}" y="${Math.max(yTop + 14, ly - 18).toFixed(1)}" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="${anchor}">${escapeXml(label)}</text>\n`;
  }

  const titleSize = width >= 1100 ? 36 : 26;
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("volume")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <path class="rbc-deck rbc-deck-fill" d="${area}" fill="${pal.mass}" opacity="0.55"/>
  <path class="rbc-deck rbc-deck-stroke" d="${top}" fill="none" stroke="${pal.stroke}" stroke-width="3" stroke-linecap="round"/>
  <g class="rbc-cols" id="release-mass">
${cols}  </g>
${years}${cap}${lookAt}${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}

function renderSplit(arc: CoverArc, fullName: string, width: number, height: number, theme: Theme, id: string): string {
  const pal = paletteFor("split", theme);
  // Tick stubs under the deck count as axis labels — keep them out of the caption band.
  const bands = coverBottomBands(width, height, { axisLabels: true });
  const padX = bands.padX;
  const x0 = padX;
  const x1 = width - padX;
  const yTop = height >= 600 ? 180 : Math.round(height * 0.295);
  const yBot = bands.plotBottom;
  const hist = arc.history;
  const cum = arc.cumulative;
  const last = arc.lastRelease;

  if (!last) {
    return shell(
      width,
      height,
      `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`,
      `  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("split")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-size="28" font-weight="700">${escapeXml(fullName)}</text>
  <text x="${padX}" y="160" fill="${pal.muted}" font-size="13">No release history yet — cannot draw the quiet field.</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}`,
      id,
    );
  }
  // Axis from earliest evidence → now. Even without star history we still draw the cutoff + quiet field.
  const firstRelease = arc.releases[0] ?? last;
  const lastT = Date.parse(`${last.date}T00:00:00Z`) / 1000;
  const t0 = hist.length
    ? hist[0]!.week
    : Date.parse(`${firstRelease.date}T00:00:00Z`) / 1000;
  const t1 = hist.length
    ? hist[hist.length - 1]!.week
    : lastT + Math.max(7 * 86400, (arc.daysSinceLastRelease ?? 365) * 86400);
  const xAt = (t: number) => x0 + ((t - t0) / Math.max(1, t1 - t0)) * (x1 - x0);
  const splitX = xAt(Math.min(t1, Math.max(t0, lastT)));

  if (!hist.length) {
    const midX = (splitX + x1) / 2;
    const quietLabel = arc.daysSinceLastRelease !== undefined ? `${arc.daysSinceLastRelease} DAYS · NO RELEASE` : "NO RELEASE";
    const titleSize = width === CARD_WIDTH_COVER_OG ? 36 : 26;
    const leftW = Math.max(8, splitX - x0);
    const firstTag = firstRelease.tag !== last.tag ? firstRelease : undefined;
    const shippedNote = firstTag
      ? `SHIPPED · ${firstTag.tag} → ${last.tag}`
      : "SHIPPED";
    const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("split")}${arc.transition ? " · TRANSITION" : ""}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-mass" x="${x0.toFixed(1)}" y="${yTop}" width="${leftW.toFixed(1)}" height="${(yBot - yTop).toFixed(1)}" fill="${pal.mass}" opacity="0.55"/>
  <rect class="rbc-field" x="${splitX.toFixed(1)}" y="110" width="${(x1 - splitX).toFixed(1)}" height="${(yBot - 90).toFixed(1)}" fill="${pal.field}"/>
  <line class="rbc-cut" x1="${splitX.toFixed(1)}" y1="110" x2="${splitX.toFixed(1)}" y2="${yBot + 20}" stroke="${pal.cut}" stroke-width="3"/>
  <text data-rbc-label="shipped" x="${(x0 + splitX) / 2}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.bright}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle" letter-spacing="2">${escapeXml(shippedNote)}</text>
  <text data-rbc-label="quiet-field" x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="14" text-anchor="middle" letter-spacing="3">QUIET FIELD</text>
  <text x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2 + 24).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">${escapeXml(quietLabel)}</text>
  <text data-rbc-lookat="1" data-rbc-label="turning-point" x="${splitX.toFixed(1)}" y="102" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">LAST RELEASE · ${escapeXml(last.tag)} · ${escapeXml(formatCoverDate(last.date))}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
    return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
  }

  // Cumulative only until last release.
  const pts: [number, number][] = [];
  let c0 = cum[0] ?? arc.baselineStars;
  let c1 = c0;
  for (let i = 0; i < hist.length; i++) {
    if (hist[i]!.week > lastT) break;
    c1 = cum[i]!;
    pts.push([xAt(hist[i]!.week), 0]); // y filled below
  }
  if (!pts.length) {
    pts.push([x0, 0], [splitX, 0]);
    c1 = c0;
  }
  const yAt = (c: number) => yBot - ((c - c0) / Math.max(1e-6, c1 - c0)) * (yBot - yTop);
  const leftPts: [number, number][] = [];
  for (let i = 0; i < hist.length; i++) {
    if (hist[i]!.week > lastT) break;
    leftPts.push([xAt(hist[i]!.week), yAt(cum[i]!)]);
  }
  if (!leftPts.length) leftPts.push([x0, yBot], [splitX, yTop]);
  leftPts[leftPts.length - 1] = [splitX, yAt(c1)];
  const top = catmull(leftPts, Math.max(1, Math.floor(leftPts.length / 40)));
  const area = `${top} L ${splitX.toFixed(2)},${yBot.toFixed(2)} L ${x0.toFixed(2)},${yBot.toFixed(2)} Z`;

  let ticks = "";
  for (const r of arc.releases) {
    const rt = Date.parse(`${r.date}T00:00:00Z`) / 1000;
    if (rt < t0 || rt > lastT) continue;
    const tx = xAt(rt);
    const tickEnd = bands.axisBaseline ?? yBot + 14;
    const isLast = r.tag === last.tag && r.date === last.date;
    ticks += `  <line data-rbc-role="axis" data-rbc-lineage="1"${isLast ? ' data-rbc-lookat="1"' : ""} x1="${tx.toFixed(1)}" y1="${yBot}" x2="${tx.toFixed(1)}" y2="${tickEnd.toFixed(1)}" stroke="${isLast ? pal.cap : pal.bright}" stroke-width="${isLast ? 3 : 2}"/>\n`;
  }

  const midX = (splitX + x1) / 2;
  const leftMid = (x0 + splitX) / 2;
  const quietLabel = arc.daysSinceLastRelease !== undefined ? `${arc.daysSinceLastRelease} DAYS · NO RELEASE` : "NO RELEASE";
  const titleSize = width >= 1100 ? 36 : 26;
  const first = arc.firstRelease ?? firstRelease;
  const shippedNote =
    first && first.tag !== last.tag
      ? `SHIPPED · ${first.tag} → ${last.tag}`
      : "SHIPPED";
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("split")}${arc.transition ? " · TRANSITION" : ""}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-field" x="${splitX.toFixed(1)}" y="110" width="${(x1 - splitX).toFixed(1)}" height="${(yBot - 90).toFixed(1)}" fill="${pal.field}"/>
  <line class="rbc-cut" x1="${splitX.toFixed(1)}" y1="110" x2="${splitX.toFixed(1)}" y2="${yBot + 20}" stroke="${pal.cut}" stroke-width="3"/>
  <path class="rbc-mass" d="${area}" fill="${pal.mass}" opacity="0.85"/>
  <path class="rbc-mass-stroke" d="${top}" fill="none" stroke="${pal.stroke}" stroke-width="3"/>
${ticks}  <text data-rbc-label="shipped" x="${leftMid.toFixed(1)}" y="${(yTop + 18).toFixed(1)}" fill="${pal.bright}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle" letter-spacing="2">${escapeXml(shippedNote)}</text>
  <text data-rbc-label="quiet-field" x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="14" text-anchor="middle" letter-spacing="3">QUIET FIELD</text>
  <text x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2 + 24).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">${escapeXml(quietLabel)}</text>
  <text data-rbc-lookat="1" data-rbc-label="turning-point" x="${splitX.toFixed(1)}" y="102" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">LAST RELEASE · ${escapeXml(last.tag)} · ${escapeXml(formatCoverDate(last.date))}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}

function renderSevered(arc: CoverArc, fullName: string, width: number, height: number, theme: Theme, id: string): string {
  const pal = paletteFor("severed", theme);
  // Gap-edge date labels act as axis copy — keep them above the caption band.
  const bands = coverBottomBands(width, height, { axisLabels: true });
  const padX = bands.padX;
  const x0 = padX;
  const x1 = width - padX;
  const chainY = Math.min(height >= 600 ? 300 : 200, bands.plotBottom - 90);
  const BLOCK_W = 8;
  const releases = arc.releases;
  const gap = findMaxReleaseGap(releases);

  if (releases.length < 2 || !gap.from || !gap.to || gap.days < 1) {
    return renderVolume({ ...arc, structure: "volume" }, fullName, width, height, theme, id);
  }

  const tFirst = Date.parse(`${releases[0]!.date}T00:00:00Z`) / 1000;
  const tLast = Date.parse(`${releases[releases.length - 1]!.date}T00:00:00Z`) / 1000;
  const dates = releases.map((r) => r.date);
  const xs = placeReleaseXs(dates, x0, x1, tFirst, tLast, BLOCK_W);

  const iA = releases.findIndex((r) => r.tag === gap.from!.tag && r.date === gap.from!.date);
  const iB = releases.findIndex((r) => r.tag === gap.to!.tag && r.date === gap.to!.date);
  const gapLeft = (xs[Math.max(0, iA)] ?? x0) + BLOCK_W;
  const gapRight = xs[Math.max(0, iB)] ?? x1;
  const cutW = Math.max(8, gapRight - gapLeft);
  const cutMid = (gapLeft + gapRight) / 2;

  // Height encodes yearly new stars when known; pre-window years use a mid stub.
  const byYear = new Map<number, number>();
  for (const w of arc.history) {
    const year = new Date(w.week * 1000).getUTCFullYear();
    byYear.set(year, (byYear.get(year) ?? 0) + w.total);
  }
  const peakYear = Math.max(1, ...byYear.values(), 1);
  const blockH = (date: string) => {
    const year = Number(date.slice(0, 4));
    const v = byYear.get(year);
    if (v === undefined) return 56;
    return 28 + (v / peakYear) * 90;
  };

  let blocks = "";
  releases.forEach((r, i) => {
    const bh = blockH(r.date);
    const y = chainY - bh / 2;
    blocks += `  <rect x="${(xs[i] ?? x0).toFixed(1)}" y="${y.toFixed(1)}" width="${BLOCK_W}" height="${bh.toFixed(1)}" rx="1" fill="${pal.stroke}" opacity="0.9"/>\n`;
  });

  const titleSize = width >= 1100 ? 36 : 26;
  const last = releases[releases.length - 1]!;
  const axisFont = 11;
  const rowY = Math.min(chainY + 100, bands.axisBaseline ?? bands.plotBottom);
  const anns: AxisAnnotation[] = [
    { x: gapLeft, y: rowY, text: `${gap.from.tag} · ${formatCoverDate(gap.from.date)}`, anchor: "end", fontSize: axisFont },
    { x: gapRight, y: rowY, text: `${gap.to.tag} · ${formatCoverDate(gap.to.date)}`, anchor: "start", fontSize: axisFont },
    { x: x1, y: rowY, text: `last ${last.tag} · ${formatCoverDate(last.date)}`, anchor: "end", fontSize: axisFont },
  ];
  const [yFrom, yTo, yLast] = staggerAnnotationYs(anns, {
    minBaseline: chainY + 92,
    maxBaseline: bands.captionTop - 4,
    lineGap: 20,
  });
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("severed")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-gap" x="${gapLeft.toFixed(1)}" y="140" width="${cutW.toFixed(1)}" height="${(chainY).toFixed(1)}" fill="${pal.field}"/>
  <text class="rbc-gap-label" x="${cutMid.toFixed(1)}" y="${(chainY - 10).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="13" text-anchor="middle" letter-spacing="2">${gap.days}-DAY CUT</text>
  <text class="rbc-gap-label" x="${cutMid.toFixed(1)}" y="${(chainY + 12).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle">NO RELEASE</text>
  <line class="rbc-cut" x1="${gapLeft.toFixed(1)}" y1="140" x2="${gapLeft.toFixed(1)}" y2="${chainY + 80}" stroke="${pal.cut}" stroke-width="2" stroke-dasharray="6 6"/>
  <line class="rbc-cut" x1="${gapRight.toFixed(1)}" y1="140" x2="${gapRight.toFixed(1)}" y2="${chainY + 80}" stroke="${pal.cut}" stroke-width="2" stroke-dasharray="6 6"/>
  <g class="rbc-chain">${blocks}  </g>
  <text data-rbc-role="axis" data-rbc-label="gap-from" x="${gapLeft.toFixed(1)}" y="${yFrom!.toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="end">${escapeXml(anns[0]!.text)}</text>
  <text data-rbc-role="axis" data-rbc-label="gap-to" x="${gapRight.toFixed(1)}" y="${yTo!.toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="start">${escapeXml(anns[1]!.text)}</text>
  <text data-rbc-role="axis" data-rbc-label="last-release" data-rbc-lookat="1" x="${x1}" y="${yLast!.toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="end">${escapeXml(anns[2]!.text)}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 14)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}

function renderMaiden(arc: CoverArc, fullName: string, width: number, height: number, theme: Theme, id: string): string {
  const pal = paletteFor("maiden", theme);
  const bands = coverBottomBands(width, height, { axisLabels: false });
  const padX = bands.padX;
  const x0 = padX;
  const x1 = padX + (width - padX * 2) * 0.55; // short rising line — don't pad into four chapters
  const yTop = height >= 600 ? 240 : Math.round(height * 0.386);
  const yBot = bands.plotBottom;
  const hist = arc.history;
  const cum = arc.cumulative;
  const titleSize = width >= 1100 ? 36 : 26;

  let path = "";
  if (hist.length >= 2 && cum.length >= 2) {
    const t0 = hist[0]!.week;
    const t1 = hist[hist.length - 1]!.week;
    const c0 = cum[0]!;
    const c1 = cum[cum.length - 1]!;
    const xAt = (t: number) => x0 + ((t - t0) / Math.max(1, t1 - t0)) * (x1 - x0);
    const yAt = (c: number) => yBot - ((c - c0) / Math.max(1e-6, c1 - c0)) * (yBot - yTop);
    const pts: [number, number][] = hist.map((w, i) => [xAt(w.week), yAt(cum[i]!)]);
    const top = catmull(pts);
    const area = `${top} L ${x1.toFixed(2)},${yBot.toFixed(2)} L ${x0.toFixed(2)},${yBot.toFixed(2)} Z`;
    path = `  <path class="rbc-deck rbc-deck-fill" d="${area}" fill="${pal.mass}" opacity="0.35"/>\n  <path class="rbc-deck rbc-deck-stroke" d="${top}" fill="none" stroke="${pal.stroke}" stroke-width="4" stroke-linecap="round"/>\n`;
  } else {
    path = `  <path class="rbc-deck" d="M ${x0} ${yBot} L ${x1} ${yTop}" fill="none" stroke="${pal.stroke}" stroke-width="4" stroke-linecap="round"/>\n`;
  }

  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("maiden")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
${path}${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}

/** Build the cover arc from repo data — shared by the 2D cover and the v0.7 3D still. */
export function coverArcFromRepoData(data: RepoData, now: Date = new Date()): CoverArc {
  const releases: CoverRelease[] = (data.coverReleases ?? []).map((r) => ({ tag: r.tag, date: r.date }));
  // Fall back to latestRelease alone when the full list was unavailable.
  if (!releases.length && data.latestRelease) {
    const day = data.pushedAt ? data.pushedAt.slice(0, 10) : now.toISOString().slice(0, 10);
    releases.push({ tag: data.latestRelease, date: day });
  }

  const history = data.starHistory ?? [];
  const historyIncomplete =
    data.starHistoryStatus !== undefined
      ? data.starHistoryStatus !== "ok"
      : history.length < 2;
  return buildCoverArc({
    history,
    releases,
    currentStars: data.stars,
    now,
    historyIncomplete,
  });

}

/** Render a project cover SVG from repo data (pure). */
export function renderCoverCard(
  data: RepoData,
  options: Partial<RenderOptions> = {},
  now: Date = new Date(),
): string {
  const opts: RenderOptions = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors,
  };
  const theme = resolveTheme(opts.theme, opts.colors);
  const og = opts.layout === "cover-og";
  const width = og ? CARD_WIDTH_COVER_OG : CARD_WIDTH_COVER;
  const height = og ? CARD_HEIGHT_COVER_OG : CARD_HEIGHT_COVER;
  const id = `rbc-cover-${shortHash(`${data.fullName}|${opts.layout}|${theme.name}`)}`;

  const arc = coverArcFromRepoData(data, now);

  switch (arc.structure) {
    case "split":
      return renderSplit(arc, data.fullName, width, height, theme, id);
    case "severed":
      return renderSevered(arc, data.fullName, width, height, theme, id);
    case "maiden":
      return renderMaiden(arc, data.fullName, width, height, theme, id);
    case "volume":
    default:
      return renderVolume(arc, data.fullName, width, height, theme, id);
  }
}

// Re-export helpers useful in tests
export { daysBetween, placeReleaseXs, findMaxReleaseGap, buildCoverArc };
