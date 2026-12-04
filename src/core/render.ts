import { escapeXml, estimateWidth, daysSince, formatNumber, timeAgo, truncate, wrapText } from "./format.js";
import { icons } from "./icons.js";
import { colorForLanguage, OTHER_LANGUAGE_COLOR } from "./languages.js";
import { resolveTheme } from "./themes.js";
import { DEFAULT_RENDER_OPTIONS } from "./types.js";
import type { LanguageShare, RenderOptions, RepoData, Theme } from "./types.js";

export const CARD_WIDTH = 495;
const PAD = 24;
const INNER_WIDTH = CARD_WIDTH - PAD * 2;

const ACTIVE_GREEN = "#2da44e";
const RECENT_AMBER = "#d4a72c";

/** Small non-cryptographic hash so that gradient ids stay unique if SVGs are inlined. */
function shortHash(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function icon(path: string, x: number, y: number, size: number, fill: string): string {
  const scale = size / 16;
  return `<path transform="translate(${x} ${y}) scale(${scale})" fill="${fill}" d="${path}"/>`;
}

function backgroundDefs(theme: Theme, id: string): string {
  let out = "";
  if (theme.background.length > 1) {
    const step = 100 / (theme.background.length - 1);
    const stops = theme.background
      .map((c, i) => `<stop offset="${Math.round(i * step)}%" stop-color="${c}"/>`)
      .join("");
    out += `<linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient>`;
  }
  (theme.glows ?? []).forEach((g, i) => {
    out += `<radialGradient id="${id}-glow${i}" cx="${g.cx}" cy="${g.cy}" r="${g.r}">` +
      `<stop offset="0%" stop-color="${g.color}" stop-opacity="${g.opacity}"/>` +
      `<stop offset="100%" stop-color="${g.color}" stop-opacity="0"/></radialGradient>`;
  });
  return out;
}

function backgroundLayers(theme: Theme, id: string, height: number, radius: number, hideBorder: boolean): string {
  const fill = theme.background.length > 1 ? `url(#${id}-bg)` : theme.background[0]!;
  let out = `<rect width="${CARD_WIDTH}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  (theme.glows ?? []).forEach((_, i) => {
    out += `<rect width="${CARD_WIDTH}" height="${height}" rx="${radius}" fill="url(#${id}-glow${i})"/>`;
  });
  if (!hideBorder) {
    out += `<rect x="0.5" y="0.5" width="${CARD_WIDTH - 1}" height="${height - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${theme.border}"/>`;
  }
  return out;
}

interface LangSlice {
  name: string;
  percent: number;
  color: string;
}

function pickLanguages(languages: LanguageShare[], count: number): { shown: LangSlice[]; otherPercent: number } {
  const clean = languages
    .filter((l) => l && l.name && Number.isFinite(l.percent) && l.percent > 0)
    .sort((a, b) => b.percent - a.percent);
  const total = clean.reduce((sum, l) => sum + l.percent, 0);
  const normalise = total > 100.5 ? 100 / total : 1; // tolerate inputs that are not exactly 100.
  const shown = clean.slice(0, count).map((l) => ({
    name: l.name,
    percent: l.percent * normalise,
    color: l.color ?? colorForLanguage(l.name),
  }));
  const used = shown.reduce((sum, l) => sum + l.percent, 0);
  const otherPercent = Math.max(0, Math.min(100, total * normalise) - used);
  return { shown, otherPercent: otherPercent >= 0.5 ? otherPercent : 0 };
}

const pct = (n: number) => `${n.toFixed(1)}%`;

/**
 * Renders a repository card to an SVG string.
 *
 * This is a pure function: the same input (including `now`) always yields the same output.
 */
export function renderCard(
  data: RepoData,
  options: Partial<RenderOptions> = {},
  now: Date = new Date(),
): string {
  const opts: RenderOptions = { ...DEFAULT_RENDER_OPTIONS, ...options };
  const theme = resolveTheme(opts.theme, opts.colors);
  const id = `rbc-${shortHash(`${data.fullName}|${theme.name}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const langsCount = Math.max(1, Math.min(6, Math.round(opts.langsCount)));
  const show = (s: Parameters<RenderOptions["hide"]["has"]>[0]) => !opts.hide.has(s);

  const parts: string[] = [];
  let y = PAD;

  // ── Header ────────────────────────────────────────────────────────────────
  const titleX = PAD + 28;
  const title = truncate(data.fullName, CARD_WIDTH - PAD - titleX, 19, true);
  parts.push(icon(icons.repo, PAD, y + 1, 20, theme.icon));
  parts.push(
    `<text x="${titleX}" y="${y + 16}" font-size="19" font-weight="700" fill="${theme.title}">${escapeXml(title)}</text>`,
  );
  y += 20 + 12;

  // ── Description ───────────────────────────────────────────────────────────
  const description = data.description?.trim();
  if (show("description") && description) {
    const lines = wrapText(description, INNER_WIDTH, 14, 2);
    lines.forEach((line, i) => {
      parts.push(`<text x="${PAD}" y="${y + 14 + i * 20}" font-size="14" fill="${theme.text}">${escapeXml(line)}</text>`);
    });
    y += lines.length * 20 + 12;
  }

  // ── Stats row ─────────────────────────────────────────────────────────────
  const stats: { icon: string; label: string }[] = [];
  if (show("stars")) stats.push({ icon: icons.star, label: formatNumber(data.stars) });
  if (show("forks")) stats.push({ icon: icons.fork, label: formatNumber(data.forks) });
  if (show("issues") && data.openIssues !== undefined) {
    stats.push({ icon: icons.issue, label: formatNumber(data.openIssues) });
  }
  const ago = show("activity") ? timeAgo(data.pushedAt, now) : undefined;

  if (stats.length > 0 || ago) {
    let x = PAD;
    for (const s of stats) {
      parts.push(icon(s.icon, x, y, 16, theme.icon));
      parts.push(
        `<text x="${x + 22}" y="${y + 12.5}" font-size="14" font-weight="600" fill="${theme.text}">${escapeXml(s.label)}</text>`,
      );
      x += 22 + estimateWidth(s.label, 14, true) + 22;
    }
    if (ago) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      const label = `Pushed ${ago}`;
      const w = estimateWidth(label, 12);
      parts.push(`<circle cx="${CARD_WIDTH - PAD - w - 12}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text x="${CARD_WIDTH - PAD}" y="${y + 12}" font-size="12" text-anchor="end" fill="${theme.muted}">${escapeXml(label)}</text>`,
      );
    }
    y += 16 + 14;
  }

  // ── Languages ─────────────────────────────────────────────────────────────
  if (show("languages")) {
    const { shown, otherPercent } = pickLanguages(data.languages, langsCount);
    if (shown.length > 0) {
      const slices: LangSlice[] = [...shown];
      if (otherPercent > 0) slices.push({ name: "Other", percent: otherPercent, color: OTHER_LANGUAGE_COLOR });
      const barH = 8;
      parts.push(`<clipPath id="${id}-bar"><rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${barH}" rx="${barH / 2}"/></clipPath>`);
      parts.push(`<rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${barH}" rx="${barH / 2}" fill="${theme.barTrack}"/>`);
      const sum = slices.reduce((s, l) => s + l.percent, 0) || 1;
      let bx = PAD;
      const segs: string[] = [];
      for (const s of slices) {
        const w = (s.percent / sum) * INNER_WIDTH * Math.min(1, sum / 100);
        segs.push(`<rect x="${bx.toFixed(2)}" y="${y}" width="${Math.max(0, w).toFixed(2)}" height="${barH}" fill="${s.color}"/>`);
        bx += w;
      }
      parts.push(`<g clip-path="url(#${id}-bar)">${segs.join("")}</g>`);
      y += barH + 10;

      // Legend: flows left → right, wraps when the row is full.
      let lx = PAD;
      let rowY = y;
      for (const s of shown) {
        const label = `${s.name} ${pct(s.percent)}`;
        const w = 14 + estimateWidth(label, 12) + 16;
        if (lx > PAD && lx + w - 16 > CARD_WIDTH - PAD) {
          lx = PAD;
          rowY += 20;
        }
        parts.push(`<circle cx="${lx + 5}" cy="${rowY + 9}" r="5" fill="${s.color}"/>`);
        parts.push(
          `<text x="${lx + 14}" y="${rowY + 13}" font-size="12" fill="${theme.muted}">${escapeXml(label)}</text>`,
        );
        lx += w;
      }
      y = rowY + 14 + 12;
    }
  }

  // `y` always points 12px below the last element.
  const height = Math.max(y - 12 + PAD, 72);
  const label = `${data.fullName}: ${formatNumber(data.stars)} stars, ${formatNumber(data.forks)} forks`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${height}" viewBox="0 0 ${CARD_WIDTH} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(label)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, height, radius, opts.hideBorder),
    ...parts,
    `</svg>`,
  ].join("\n");
}

/** Renders an error card (used for bad input, missing repos, rate limits…). */
export function renderErrorCard(
  title: string,
  message: string,
  options: Partial<Pick<RenderOptions, "theme" | "colors" | "radius" | "hideBorder">> = {},
): string {
  const theme = resolveTheme(options.theme ?? "light", options.colors);
  const id = `rbc-err-${shortHash(`${title}|${message}|${theme.name}`)}`;
  const radius = Math.max(0, Math.min(40, options.radius ?? DEFAULT_RENDER_OPTIONS.radius));
  const lines = wrapText(message, INNER_WIDTH - 4, 13, 3);
  const height = 24 + 24 + 14 + lines.length * 19 + 20;
  const body = lines
    .map((l, i) => `<text x="${PAD}" y="${24 + 24 + 14 + 13 + i * 19}" font-size="13" fill="${theme.text}">${escapeXml(l)}</text>`)
    .join("\n");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${height}" viewBox="0 0 ${CARD_WIDTH} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(`${title}: ${message}`)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, height, radius, options.hideBorder ?? false),
    icon(icons.alert, PAD, 24 + 1, 18, "#d1242f"),
    `<text x="${PAD + 26}" y="${24 + 15}" font-size="16" font-weight="700" fill="${theme.title}">${escapeXml(truncate(title, INNER_WIDTH - 26, 16, true))}</text>`,
    body,
    `</svg>`,
  ].join("\n");
}
