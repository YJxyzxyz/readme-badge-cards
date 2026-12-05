import { escapeXml, estimateWidth, daysSince, formatCountLabel, formatNumber, formatUtcDate, truncate, wrapText } from "./format.js";
import { icons } from "./icons.js";
import { colorForLanguage, OTHER_LANGUAGE_COLOR } from "./languages.js";
import { resolveTheme } from "./themes.js";
import { COMPACT_DEFAULT_HIDE, DEFAULT_RENDER_OPTIONS, WIDE_DEFAULT_HIDE } from "./types.js";
import type { LanguageShare, Layout, RenderOptions, RepoData, Section, StarHistoryStatus, StarWeek, Theme } from "./types.js";
import { isCoverLayout, renderCoverCard, CARD_WIDTH_COVER, CARD_WIDTH_COVER_OG, CARD_HEIGHT_COVER_OG } from "./cover-render.js";
import {
  CARD_WIDTH_WRAPPED,
  CARD_WIDTH_WRAPPED_OG,
  isWrappedLayout,
  renderWrappedCard,
} from "./wrapped-render.js";
export {
  CARD_WIDTH_WRAPPED,
  CARD_WIDTH_WRAPPED_OG,
  CARD_HEIGHT_WRAPPED_OG,
  isWrappedLayout,
  renderWrappedCard,
  bucketActivity,
  releaseBucketMarks,
  estimateWrappedContentBottom,
  rhythmMarkClearance,
} from "./wrapped-render.js";
export { pickWrappedHeadline } from "./headline.js";

export const CARD_WIDTH_DEFAULT = 495;
export const CARD_WIDTH_COMPACT = 380;
export const CARD_WIDTH_WIDE = 600;
export const CARD_WIDTH_HERO = 680;
export { CARD_WIDTH_COVER, CARD_WIDTH_COVER_OG, CARD_HEIGHT_COVER_OG, isCoverLayout, renderCoverCard } from "./cover-render.js";
/** @deprecated use CARD_WIDTH_DEFAULT — kept for callers that import CARD_WIDTH. */
export const CARD_WIDTH = CARD_WIDTH_DEFAULT;

const ACTIVE_GREEN = "#2da44e";
const RECENT_AMBER = "#d4a72c";

/** Sparkline placeholder copy — wording matches the actual failure, not a generic rate-limit blame. */
export function sparklineUnavailableCopy(status?: StarHistoryStatus): { title: string; detail: string } {
  switch (status) {
    case "timeout":
      return { title: "Star growth unavailable", detail: "History timed out" };
    case "rate_limited":
      return { title: "Star growth unavailable", detail: "History rate-limited" };
    case "empty":
      return { title: "Star growth unavailable", detail: "Not enough star history yet" };
    default:
      return { title: "Star growth unavailable", detail: "History unavailable" };
  }
}

export function cardWidthForLayout(layout: Layout): number {
  switch (layout) {
    case "cover":
      return CARD_WIDTH_COVER;
    case "cover-og":
      return CARD_WIDTH_COVER_OG;
    case "compact":
      return CARD_WIDTH_COMPACT;
    case "wide":
      return CARD_WIDTH_WIDE;
    case "hero":
      return CARD_WIDTH_HERO;
    case "wrapped":
      return CARD_WIDTH_WRAPPED;
    case "wrapped-og":
      return CARD_WIDTH_WRAPPED_OG;
    default:
      return CARD_WIDTH_DEFAULT;
  }
}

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

function backgroundDefs(theme: Theme, id: string, sparklineFill = false): string {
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
  if (sparklineFill) {
    out += `<linearGradient id="${id}-spark" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.35"/>` +
      `<stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/></linearGradient>`;
  }
  return out;
}

function backgroundLayers(theme: Theme, id: string, width: number, height: number, radius: number, hideBorder: boolean): string {
  const fill = theme.background.length > 1 ? `url(#${id}-bg)` : theme.background[0]!;
  let out = `<rect width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  (theme.glows ?? []).forEach((_, i) => {
    out += `<rect width="${width}" height="${height}" rx="${radius}" fill="url(#${id}-glow${i})"/>`;
  });
  if (!hideBorder) {
    out += `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${theme.border}"/>`;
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
  const normalise = total > 100.5 ? 100 / total : 1;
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

/** Whether a section should be drawn, honouring hide / show / layout defaults. */
export function isSectionVisible(section: Section, opts: RenderOptions): boolean {
  if (opts.hide.has(section)) return false;
  if (opts.show.has(section)) return true;
  if (opts.layout === "compact" && (COMPACT_DEFAULT_HIDE as readonly string[]).includes(section)) return false;
  if (opts.layout === "wide" && (WIDE_DEFAULT_HIDE as readonly string[]).includes(section)) return false;
  return true;
}

/** Resolve the primary title and optional subtitle for `title_mode`. */
export function resolveTitle(data: RepoData, mode: RenderOptions["titleMode"]): { title: string; subtitle?: string } {
  const canonical = data.fullName;
  const requested = data.requestedName ?? canonical;
  const redirected = Boolean(data.redirected && requested.toLowerCase() !== canonical.toLowerCase());
  if (mode === "requested") return { title: requested };
  if (mode === "both") {
    if (redirected) return { title: canonical, subtitle: `was ${requested}` };
    return { title: canonical };
  }
  return { title: canonical };
}

/** Cumulative star counts (oldest→newest), scaled to `currentStars` when possible. */
export function buildSparklineSeries(history: StarWeek[], currentStars: number): number[] {
  if (!history.length) return [];
  let run = 0;
  const cumulative = history.map((w) => {
    run += Math.max(0, w.total);
    return run;
  });
  const last = cumulative[cumulative.length - 1] ?? 0;
  if (last <= 0) return cumulative.map(() => Math.max(0, currentStars));
  const scale = currentStars > 0 ? currentStars / last : 1;
  return cumulative.map((v) => v * scale);
}

/** Stars gained in the trailing `weeks` of history (default 4 ≈ ~28 days). */
export function recentStarsFromHistory(history: StarWeek[], weeks = 4): number {
  if (!history.length) return 0;
  return history.slice(-weeks).reduce((sum, w) => sum + Math.max(0, w.total), 0);
}

function sparklinePath(values: number[], x: number, y: number, w: number, h: number): { line: string; area: string } {
  if (values.length === 0) return { line: "", area: "" };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const px = x + (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
    const py = y + h - ((v - min) / span) * h;
    return [px, py] as const;
  });
  const line = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`).join(" ");
  const area =
    `M${pts[0]![0].toFixed(2)} ${(y + h).toFixed(2)} ` +
    pts.map(([px, py]) => `L${px.toFixed(2)} ${py.toFixed(2)}`).join(" ") +
    ` L${pts[pts.length - 1]![0].toFixed(2)} ${(y + h).toFixed(2)} Z`;
  return { line, area };
}

function avatarHue(login: string): string {
  let h = 0;
  for (let i = 0; i < login.length; i++) h = (h * 31 + login.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}


/** Horizontal gap between adjacent stat clusters (and between stats and the date when they share a row). */
export function statRowGap(compact: boolean): number {
  return compact ? 10 : 16;
}

export function statRowFontSize(compact: boolean): number {
  return compact ? 12 : 13;
}

/** Icon slot + label width for one stat. */
export function statItemWidth(label: string, compact: boolean): number {
  return (compact ? 18 : 22) + estimateWidth(label, statRowFontSize(compact), true);
}

/** Width of a sequence of stat clusters, including inter-item gaps (no trailing gap). */
export function statsRowWidth(labels: readonly string[], compact: boolean): number {
  if (labels.length === 0) return 0;
  const gap = statRowGap(compact);
  return labels.reduce((sum, label, i) => sum + statItemWidth(label, compact) + (i > 0 ? gap : 0), 0);
}

/**
 * Status-dot + date label width.
 * The dot centre sits 12px left of the text start; the circle radius is 4, so the block
 * extends 16px left of the text.
 */
export function pushedDateBlockWidth(dateLabel: string): number {
  return 16 + estimateWidth(dateLabel, 12);
}

/**
 * True when the pushed date can sit on the same row as the stats without overlapping.
 * If this is false, the date must wrap to the following line (never shrink or overlap).
 */
export function pushedDateFitsOnStatsRow(
  statLabels: readonly string[],
  dateLabel: string | undefined,
  innerWidth: number,
  compact: boolean,
): boolean {
  if (!dateLabel || statLabels.length === 0) return true;
  const need = statsRowWidth(statLabels, compact) + statRowGap(compact) + pushedDateBlockWidth(dateLabel);
  return need <= innerWidth;
}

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
  const opts: RenderOptions = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors,
  };
  if (isWrappedLayout(opts.layout)) {
    return renderWrappedCard(data, opts, now);
  }
  if (isCoverLayout(opts.layout)) {
    return renderCoverCard(data, opts, now);
  }

  const theme = resolveTheme(opts.theme, opts.colors);
  const layout = opts.layout;
  const compact = layout === "compact";
  const hero = layout === "hero";
  const width = cardWidthForLayout(layout);
  const PAD = compact ? 16 : hero ? 28 : 24;
  const INNER_WIDTH = width - PAD * 2;
  const titleSize = compact ? 15 : hero ? 24 : 19;
  const bodySize = compact ? 12 : hero ? 15 : 14;
  const id = `rbc-${shortHash(`${data.fullName}|${theme.name}|${opts.layout}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const langsCount = Math.max(1, Math.min(6, Math.round(opts.langsCount)));
  const show = (s: Section) => isSectionVisible(s, opts);

  const defsExtra: string[] = [];
  const parts: string[] = [];
  let y = PAD;

  // ── Header ────────────────────────────────────────────────────────────────
  const { title, subtitle } = resolveTitle(data, opts.titleMode);
  const titleX = PAD + (compact ? 22 : hero ? 32 : 28);
  const titleText = truncate(title, width - PAD - titleX, titleSize, true);
  parts.push(icon(icons.repo, PAD, y + (hero ? 2 : 1), compact ? 16 : hero ? 24 : 20, theme.icon));
  parts.push(
    `<text x="${titleX}" y="${y + (compact ? 13 : hero ? 20 : 16)}" font-size="${titleSize}" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`,
  );
  y += (compact ? 16 : hero ? 26 : 20) + (subtitle ? 4 : hero ? 12 : 10);
  if (subtitle) {
    parts.push(
      `<text x="${titleX}" y="${y + 11}" font-size="11" fill="${theme.muted}">${escapeXml(truncate(subtitle, width - PAD - titleX, 11))}</text>`,
    );
    y += 14 + 8;
  }

  // ── Description ───────────────────────────────────────────────────────────
  const description = data.description?.trim();
  if (show("description") && description) {
    const maxLines = compact ? 1 : hero ? 3 : 2;
    const lines = wrapText(description, INNER_WIDTH, bodySize, maxLines);
    lines.forEach((line, i) => {
      parts.push(`<text x="${PAD}" y="${y + bodySize + i * (bodySize + 6)}" font-size="${bodySize}" fill="${theme.text}">${escapeXml(line)}</text>`);
    });
    y += lines.length * (bodySize + 6) + (hero ? 14 : 10);
  }

  // ── Stats row (icon + number + noun so the card is not icon-only) ──────────
  const stats: { icon: string; label: string }[] = [];
  if (show("stars")) stats.push({ icon: icons.star, label: formatCountLabel(data.stars, "star", "stars") });
  if (show("forks")) stats.push({ icon: icons.fork, label: formatCountLabel(data.forks, "fork", "forks") });
  if (show("issues") && data.openIssues !== undefined) {
    stats.push({ icon: icons.issue, label: formatCountLabel(data.openIssues, "issue", "issues") });
  }
  if (show("prs") && data.openPulls !== undefined) {
    stats.push({ icon: icons.pr, label: formatCountLabel(data.openPulls, "PR", "PRs") });
  }
  // Absolute date stays correct for the ~4h CDN cache (relative “x ago” would go stale).
  const pushedDate = show("activity") ? formatUtcDate(data.pushedAt) : undefined;

  if (stats.length > 0 || pushedDate) {
    const gap = statRowGap(compact);
    const statSize = statRowFontSize(compact);
    const dateLabel = pushedDate ? (compact ? pushedDate : `Pushed ${pushedDate}`) : undefined;
    const dateOnOwnRow = Boolean(
      dateLabel && !pushedDateFitsOnStatsRow(stats.map((s) => s.label), dateLabel, INNER_WIDTH, compact),
    );
    let x = PAD;
    stats.forEach((s, i) => {
      parts.push(icon(s.icon, x, y, compact ? 14 : 16, theme.icon));
      parts.push(
        `<text data-testid="stat-${i}" x="${x + (compact ? 18 : 22)}" y="${y + 12.5}" font-size="${statSize}" font-weight="600" fill="${theme.text}">${escapeXml(s.label)}</text>`,
      );
      x += statItemWidth(s.label, compact) + gap;
    });
    if (dateLabel && !dateOnOwnRow) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      const w = estimateWidth(dateLabel, 12);
      parts.push(`<circle data-testid="pushed-dot" cx="${width - PAD - w - 12}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text data-testid="pushed-date" data-wrapped="false" x="${width - PAD}" y="${y + 12.5}" font-size="12" text-anchor="end" fill="${theme.muted}">${escapeXml(dateLabel)}</text>`,
      );
    }
    y += 16 + (hero ? 16 : 12);
    if (dateLabel && dateOnOwnRow) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      parts.push(`<circle data-testid="pushed-dot" cx="${PAD + 4}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text data-testid="pushed-date" data-wrapped="true" x="${PAD + 16}" y="${y + 12.5}" font-size="12" fill="${theme.muted}">${escapeXml(dateLabel)}</text>`,
      );
      y += 16 + (hero ? 10 : 8);
    }
  }

  // ── Meta chips: license + release ─────────────────────────────────────────
  const chips: { icon: string; label: string }[] = [];
  if (show("license") && data.license) chips.push({ icon: icons.law, label: data.license });
  if (show("release") && data.latestRelease) chips.push({ icon: icons.tag, label: data.latestRelease });
  if (chips.length) {
    let x = PAD;
    for (const c of chips) {
      parts.push(icon(c.icon, x, y, 14, theme.icon));
      parts.push(
        `<text x="${x + 18}" y="${y + 11}" font-size="12" fill="${theme.muted}">${escapeXml(c.label)}</text>`,
      );
      x += 18 + estimateWidth(c.label, 12) + 16;
    }
    y += 14 + (hero ? 14 : 10);
  }

  // ── Sparkline (or explicit unavailable placeholder — never a silent gap) ──
  const history = data.starHistory ?? [];
  if (show("sparkline")) {
    const chartH = compact ? 28 : hero ? 56 : layout === "wide" ? 42 : 36;
    if (history.length >= 2) {
      const series = buildSparklineSeries(history, data.stars);
      const recent = recentStarsFromHistory(history, 4);
      const label = recent > 0 ? `+${formatNumber(recent)} stars · last ~4 weeks` : "Star growth";
      parts.push(`<text x="${PAD}" y="${y + 11}" font-size="${hero ? 12 : 11}" fill="${theme.muted}">${escapeXml(label)}</text>`);
      y += hero ? 16 : 14;
      const { line, area } = sparklinePath(series, PAD, y, INNER_WIDTH, chartH);
      parts.push(`<path d="${area}" fill="url(#${id}-spark)"/>`);
      parts.push(`<path d="${line}" fill="none" stroke="${theme.accent}" stroke-width="${hero ? 2.5 : 2}" stroke-linecap="round" stroke-linejoin="round"/>`);
      defsExtra.push("spark");
      y += chartH + (hero ? 16 : 12);
    } else {
      const copy = sparklineUnavailableCopy(data.starHistoryStatus ?? "empty");
      parts.push(`<text x="${PAD}" y="${y + 11}" font-size="${hero ? 12 : 11}" fill="${theme.muted}">${escapeXml(copy.title)}</text>`);
      y += hero ? 16 : 14;
      parts.push(
        `<rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${chartH}" rx="6" fill="none" stroke="${theme.border}" stroke-dasharray="4 3" opacity="0.7"/>`,
      );
      parts.push(
        `<text x="${PAD + INNER_WIDTH / 2}" y="${y + chartH / 2 + 4}" font-size="11" text-anchor="middle" fill="${theme.muted}">${escapeXml(copy.detail)}</text>`,
      );
      y += chartH + (hero ? 16 : 12);
    }
  }

  // ── Languages ─────────────────────────────────────────────────────────────
  if (show("languages")) {
    const { shown, otherPercent } = pickLanguages(data.languages, langsCount);
    if (shown.length > 0) {
      const slices: LangSlice[] = [...shown];
      if (otherPercent > 0) slices.push({ name: "Other", percent: otherPercent, color: OTHER_LANGUAGE_COLOR });
      const barH = compact ? 6 : hero ? 10 : 8;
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
      y += barH + 8;

      let lx = PAD;
      let rowY = y;
      for (const s of shown) {
        const label = `${s.name} ${pct(s.percent)}`;
        const w = 14 + estimateWidth(label, 11) + 14;
        if (lx > PAD && lx + w - 14 > width - PAD) {
          lx = PAD;
          rowY += 18;
        }
        parts.push(`<circle cx="${lx + 4}" cy="${rowY + 8}" r="4" fill="${s.color}"/>`);
        parts.push(
          `<text x="${lx + 12}" y="${rowY + 11}" font-size="11" fill="${theme.muted}">${escapeXml(label)}</text>`,
        );
        lx += w;
      }
      y = rowY + 12 + (hero ? 14 : 10);
    }
  }

  // ── Contributors ──────────────────────────────────────────────────────────
  const contributors = (data.contributors ?? []).slice(0, Math.max(1, Math.min(12, opts.contributorsCount)));
  if (show("contributors") && contributors.length > 0) {
    parts.push(`<text x="${PAD}" y="${y + 11}" font-size="11" fill="${theme.muted}">Contributors</text>`);
    y += 16;
    const size = hero ? 26 : 22;
    contributors.forEach((c, i) => {
      const cx = PAD + i * (size - 4);
      const clip = `${id}-av${i}`;
      parts.push(`<clipPath id="${clip}"><circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}"/></clipPath>`);
      // Prefer embedded data: URIs (Camo / README proxies block hotlinked avatars).
      if (c.avatarUrl && c.avatarUrl.startsWith("data:")) {
        const href = escapeXml(c.avatarUrl);
        parts.push(
          `<image href="${href}" xlink:href="${href}" x="${cx}" y="${y}" width="${size}" height="${size}" clip-path="url(#${clip})" preserveAspectRatio="xMidYMid slice"/>`,
        );
      } else {
        const initial = (c.login[0] ?? "?").toUpperCase();
        parts.push(`<circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}" fill="${avatarHue(c.login)}"/>`);
        parts.push(
          `<text x="${cx + size / 2}" y="${y + size / 2 + 4}" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">${escapeXml(initial)}</text>`,
        );
      }
      parts.push(`<circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2 - 0.5}" fill="none" stroke="${theme.border}"/>`);
    });
    y += size + 12;
  }

  const height = Math.max(y - 10 + PAD, compact ? 64 : hero ? 96 : 72);
  const a11y = `${title}: ${formatCountLabel(data.stars, "star", "stars")}, ${formatCountLabel(data.forks, "fork", "forks")}`;
  const sparkDef = defsExtra.includes("spark");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(a11y)}</title>`,
    `<defs>${backgroundDefs(theme, id, sparkDef)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, opts.hideBorder),
    ...parts,
    `</svg>`,
  ].join("\n");
}

/** Renders an error card (used for bad input, missing repos, rate limits…). */
export function renderErrorCard(
  title: string,
  message: string,
  options: Partial<Pick<RenderOptions, "theme" | "colors" | "radius" | "hideBorder" | "layout">> = {},
): string {
  const theme = resolveTheme(options.theme ?? "light", options.colors);
  const width = cardWidthForLayout(options.layout ?? "default");
  const PAD = options.layout === "compact" ? 16 : 24;
  const id = `rbc-err-${shortHash(`${title}|${message}|${theme.name}`)}`;
  const radius = Math.max(0, Math.min(40, options.radius ?? DEFAULT_RENDER_OPTIONS.radius));
  const lines = wrapText(message, width - PAD * 2 - 4, 13, 3);
  const height = 24 + 24 + 14 + lines.length * 19 + 20;
  const body = lines
    .map((l, i) => `<text x="${PAD}" y="${24 + 24 + 14 + 13 + i * 19}" font-size="13" fill="${theme.text}">${escapeXml(l)}</text>`)
    .join("\n");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(`${title}: ${message}`)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, options.hideBorder ?? false),
    icon(icons.alert, PAD, 24 + 1, 18, "#d1242f"),
    `<text x="${PAD + 26}" y="${24 + 15}" font-size="16" font-weight="700" fill="${theme.title}">${escapeXml(truncate(title, width - PAD * 2 - 26, 16, true))}</text>`,
    body,
    `</svg>`,
  ].join("\n");
}
