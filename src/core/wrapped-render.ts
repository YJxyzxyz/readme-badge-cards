import { escapeXml, estimateWidth, formatNumber, truncate, wrapText } from "./format.js";
import { pickWrappedHeadline } from "./headline.js";
import { icons } from "./icons.js";
import { resolveTheme } from "./themes.js";
import { DEFAULT_RENDER_OPTIONS } from "./types.js";
import type { ActivityWeek, Layout, RenderOptions, RepoData, Theme, TitleMode } from "./types.js";

function resolveTitle(data: RepoData, mode: TitleMode): { title: string; subtitle?: string } {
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

export const CARD_WIDTH_WRAPPED = 440;
export const CARD_WIDTH_WRAPPED_OG = 1200;
export const CARD_HEIGHT_WRAPPED_OG = 630;

export function isWrappedLayout(layout: Layout): boolean {
  return layout === "wrapped" || layout === "wrapped-og";
}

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
    out +=
      `<radialGradient id="${id}-glow${i}" cx="${g.cx}" cy="${g.cy}" r="${g.r}">` +
      `<stop offset="0%" stop-color="${g.color}" stop-opacity="${g.opacity}"/>` +
      `<stop offset="100%" stop-color="${g.color}" stop-opacity="0"/></radialGradient>`;
  });
  out +=
    `<linearGradient id="${id}-bar" x1="0" y1="1" x2="0" y2="0">` +
    `<stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.15"/>` +
    `<stop offset="100%" stop-color="${theme.accent}" stop-opacity="0.95"/></linearGradient>`;
  return out;
}

function backgroundLayers(
  theme: Theme,
  id: string,
  width: number,
  height: number,
  radius: number,
  hideBorder: boolean,
): string {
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

export function bucketActivity(weeks: ActivityWeek[], bars = 26): number[] {
  if (!weeks.length) return [];
  if (weeks.length <= bars) return weeks.map((w) => Math.max(0, w.total));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const a = Math.floor((i * weeks.length) / bars);
    const b = Math.floor(((i + 1) * weeks.length) / bars);
    let sum = 0;
    for (let j = a; j < b; j++) sum += Math.max(0, weeks[j]!.total);
    out.push(sum);
  }
  return out;
}

export function releaseBucketMarks(
  commitWeeks: ActivityWeek[],
  releaseWeeks: number[],
  bars: number,
): number[] {
  if (!commitWeeks.length || !releaseWeeks.length) return [];
  const marks = new Set<number>();
  const n = commitWeeks.length;
  for (const rw of releaseWeeks) {
    let idx = commitWeeks.findIndex((w) => w.week === rw);
    if (idx < 0) {
      let best = 0;
      let bestDist = Infinity;
      commitWeeks.forEach((w, i) => {
        const d = Math.abs(w.week - rw);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      idx = best;
    }
    const bucket = n <= bars ? idx : Math.min(bars - 1, Math.floor((idx * bars) / n));
    marks.add(bucket);
  }
  return [...marks].sort((a, b) => a - b);
}

function milestoneLabel(n: number): string {
  return n >= 1000 ? `${formatNumber(n)} stars` : `${n} stars`;
}

interface Density {
  pad: number;
  eye: number;
  title: number;
  hero: number;
  heroGap: number;
  detail: number;
  section: number;
  chartH: number;
  tileH: number;
  tileGap: number;
  body: number;
  small: number;
  contrib: number;
  footer: number;
  barCount: number;
  afterTitle: number;
  afterHero: number;
  maxHeroLines: number;
}

function densityFor(og: boolean, compact: boolean): Density {
  if (!og) {
    return {
      pad: 26,
      eye: 11,
      title: 18,
      hero: 28,
      heroGap: 8,
      detail: 13,
      section: 11,
      chartH: 48,
      tileH: 58,
      tileGap: 10,
      body: 15,
      small: 10,
      contrib: 15,
      footer: 10,
      barCount: 28,
      afterTitle: 6,
      afterHero: 6,
      maxHeroLines: 3,
    };
  }
  if (compact) {
    return {
      pad: 40,
      eye: 12,
      title: 22,
      hero: 30,
      heroGap: 4,
      detail: 13,
      section: 11,
      chartH: 56,
      tileH: 64,
      tileGap: 10,
      body: 13,
      small: 10,
      contrib: 16,
      footer: 10,
      barCount: 36,
      afterTitle: 4,
      afterHero: 4,
      maxHeroLines: 2,
    };
  }
  return {
    pad: 56,
    eye: 14,
    title: 28,
    hero: 42,
    heroGap: 8,
    detail: 16,
    section: 13,
    chartH: 90,
    tileH: 88,
    tileGap: 16,
    body: 14,
    small: 12,
    contrib: 22,
    footer: 12,
    barCount: 40,
    afterTitle: 8,
    afterHero: 10,
    maxHeroLines: 3,
  };
}


/** Extra px above the rhythm chart so release dots sit below the section title / legend. */
export function rhythmMarkClearance(hasReleaseMarks: boolean, og: boolean, compact: boolean): number {
  const base = og ? (compact ? 18 : 22) : 18;
  if (!hasReleaseMarks) return base;
  const radius = compact ? 2.5 : og ? 4 : 3;
  // Dots are drawn `radius + 2` above the chart top; keep that plus a 4px gap under the title.
  return base + radius + 6;
}

/** Estimate content bottom Y for a density — used to pick compact OG packing. */
export function estimateWrappedContentBottom(
  data: RepoData,
  options: Partial<RenderOptions>,
  now: Date,
  og: boolean,
  compact: boolean,
): number {
  const d = densityFor(og, compact);
  const wrapped = data.wrapped;
  const headline = pickWrappedHeadline(wrapped, data.stars);
  const { subtitle } = resolveTitle(data, options.titleMode ?? "canonical");
  const width = og ? CARD_WIDTH_WRAPPED_OG : CARD_WIDTH_WRAPPED;
  const INNER = width - d.pad * 2;
  let y = d.pad;
  y += og ? (compact ? 22 : 28) : 22; // eyebrow
  y += og ? (compact ? 28 : 36) : 28; // title
  if (subtitle) y += og ? (compact ? 16 : 22) : 16;
  else y += d.afterTitle;
  const heroLines = wrapText(headline.text, INNER, d.hero, d.maxHeroLines);
  y += heroLines.length * (d.hero + d.heroGap) + d.afterHero;
  if (headline.detail) y += og ? (compact ? 20 : 28) : 22;
  // milestone chip only when headline isn't already "crossed_stars"
  if (wrapped?.starMilestone && headline.kind !== "crossed_stars") y += og ? (compact ? 18 : 26) : 20;
  const commitWeeks = wrapped?.commitWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const releaseWeeks = wrapped?.releaseWeeks ?? [];
    y += rhythmMarkClearance(releaseWeeks.length > 0, og, compact);
    y += d.chartH + (og ? (compact ? 10 : 14) : 8);
    y += wrapped?.busiestWeek ? (og ? (compact ? 20 : 28) : 22) : (og ? 6 : 6);
  }
  const tileCount =
    (wrapped?.releasesCount !== undefined ? 1 : 0) +
    (wrapped?.issuesOpened !== undefined ? 1 : 0) +
    (wrapped?.pullsOpened !== undefined ? 1 : 0) +
    1;
  const cols = Math.min(4, Math.max(1, tileCount));
  const rows = Math.ceil(tileCount / cols);
  y += rows * (d.tileH + (og ? (compact ? 10 : 14) : 10)) + (og ? 4 : 4);
  if (wrapped?.contributorSplitReliable && wrapped.newcomersCount !== undefined) {
    y += og ? (compact ? 40 : 58) : 44;
  }
  if (wrapped?.starsGainedComplete === false && wrapped.starsGained !== undefined) {
    y += og ? (compact ? 16 : 22) : 16;
  }
  y += og ? (compact ? 16 : 20) : 18; // footer (y is now past last ink + a little trailing space)
  // Do not add another full bottom pad here: that was inflating ordinary cards
  // past 630 and forcing compact density with a large empty gap.
  return y;
}

/**
 * Spotify-Wrapped-energy year card.
 * `wrapped-og` stays 1200×630; when content would overflow it switches to a
 * compact density so nothing is clipped.
 */
export function renderWrappedCard(
  data: RepoData,
  options: Partial<RenderOptions> = {},
  now: Date = new Date(),
): string {
  const layout: Layout = options.layout === "wrapped-og" ? "wrapped-og" : "wrapped";
  const og = layout === "wrapped-og";
  const opts: RenderOptions = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors,
    layout,
  };
  const theme = resolveTheme(opts.theme, opts.colors);
  const width = og ? CARD_WIDTH_WRAPPED_OG : CARD_WIDTH_WRAPPED;
  // Compact only when last content would actually spill past the 630 frame,
  // leaving a modest inset (not a second copy of the 56px pad).
  const compact = og && estimateWrappedContentBottom(data, opts, now, true, false) > CARD_HEIGHT_WRAPPED_OG - 16;
  const d = densityFor(og, compact);
  const PAD = d.pad;
  const INNER = width - PAD * 2;
  const wrapped = data.wrapped;
  const year = wrapped?.year ?? opts.year ?? now.getUTCFullYear();
  const id = `rbc-w-${shortHash(`${data.fullName}|${theme.name}|${year}|${layout}|${compact ? "c" : "n"}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const { title, subtitle } = resolveTitle(data, opts.titleMode);
  const headline = pickWrappedHeadline(wrapped, data.stars);
  const parts: string[] = [];
  let y = PAD;

  parts.push(
    `<text x="${PAD}" y="${y + d.eye}" font-size="${d.eye}" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">REPO WRAPPED</text>`,
  );
  parts.push(
    `<text x="${width - PAD}" y="${y + d.eye}" font-size="${d.eye}" font-weight="700" text-anchor="end" fill="${theme.muted}">${year}</text>`,
  );
  y += og ? (compact ? 22 : 28) : 22;

  const titleText = truncate(title, INNER - (og ? 40 : 26), d.title, true);
  const iconSize = og ? (compact ? 20 : 26) : 18;
  parts.push(icon(icons.repo, PAD, y + (og ? 2 : 2), iconSize, theme.icon));
  parts.push(
    `<text x="${PAD + iconSize + 8}" y="${y + d.title - 2}" font-size="${d.title}" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`,
  );
  y += og ? (compact ? 28 : 36) : 28;
  if (subtitle) {
    const subSize = og ? (compact ? 12 : 14) : 11;
    parts.push(
      `<text x="${PAD + iconSize + 8}" y="${y + subSize}" font-size="${subSize}" fill="${theme.muted}">${escapeXml(truncate(subtitle, INNER - 40, subSize))}</text>`,
    );
    y += og ? (compact ? 16 : 22) : 16;
  } else {
    y += d.afterTitle;
  }

  const heroLines = wrapText(headline.text, INNER, d.hero, d.maxHeroLines);
  heroLines.forEach((line, i) => {
    parts.push(
      `<text x="${PAD}" y="${y + d.hero + i * (d.hero + d.heroGap)}" font-size="${d.hero}" font-weight="800" fill="${theme.text}">${escapeXml(line)}</text>`,
    );
  });
  y += heroLines.length * (d.hero + d.heroGap) + d.afterHero;
  if (headline.detail) {
    parts.push(
      `<text x="${PAD}" y="${y + d.detail}" font-size="${d.detail}" fill="${theme.muted}">${escapeXml(truncate(headline.detail, INNER, d.detail))}</text>`,
    );
    y += og ? (compact ? 20 : 28) : 22;
  }

  // Avoid duplicating the crossed-stars headline as a chip
  if (wrapped?.starMilestone && headline.kind !== "crossed_stars") {
    const chip = `Crossed ${milestoneLabel(wrapped.starMilestone)}`;
    parts.push(
      `<text x="${PAD}" y="${y + d.body}" font-size="${d.body}" font-weight="600" fill="${theme.accent}">${escapeXml(chip)}</text>`,
    );
    y += og ? (compact ? 18 : 26) : 20;
  }

  const commitWeeks = wrapped?.commitWeeks ?? [];
  const releaseWeeks = wrapped?.releaseWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const bars = bucketActivity(commitWeeks, d.barCount);
    const marks = new Set(releaseBucketMarks(commitWeeks, releaseWeeks, d.barCount));
    const max = Math.max(...bars, 1);
    parts.push(
      `<text data-testid="rhythm-title" x="${PAD}" y="${y + d.section}" font-size="${d.section}" font-weight="600" fill="${theme.muted}">ACTIVITY RHYTHM</text>`,
    );
    if (releaseWeeks.length) {
      parts.push(
        `<text x="${width - PAD}" y="${y + d.section}" font-size="${d.small}" text-anchor="end" fill="${theme.muted}">● release</text>`,
      );
    }
    y += rhythmMarkClearance(releaseWeeks.length > 0, og, compact);
    const gap = og ? (compact ? 2 : 3) : 2;
    const barW = (INNER - gap * (bars.length - 1)) / bars.length;
    const markR = compact ? 2.5 : og ? 4 : 3;
    bars.forEach((v, i) => {
      const h = Math.max(2, (v / max) * d.chartH);
      const x = PAD + i * (barW + gap);
      const by = y + d.chartH - h;
      parts.push(
        `<rect x="${x.toFixed(2)}" y="${by.toFixed(2)}" width="${Math.max(1, barW).toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="url(#${id}-bar)"/>`,
      );
      if (marks.has(i)) {
        const cx = x + barW / 2;
        parts.push(
          `<circle data-testid="release-mark" cx="${cx.toFixed(2)}" cy="${(y - markR - 2).toFixed(2)}" r="${markR}" fill="${theme.accent}"/>`,
        );
      }
    });
    y += d.chartH + (og ? (compact ? 10 : 14) : 8);
    if (wrapped?.busiestWeek) {
      const busy = `Busiest · ${wrapped.busiestWeek.label} · ${formatNumber(wrapped.busiestWeek.commits)} commits`;
      parts.push(
        `<text x="${PAD}" y="${y + d.body}" font-size="${d.body}" fill="${theme.muted}">${escapeXml(truncate(busy, INNER, d.body))}</text>`,
      );
      y += og ? (compact ? 20 : 28) : 22;
    } else {
      y += 6;
    }
  }

  type Tile = { label: string; value: string };
  const tiles: Tile[] = [];
  if (wrapped?.releasesCount !== undefined) tiles.push({ label: "Releases", value: formatNumber(wrapped.releasesCount) });
  if (wrapped?.issuesOpened !== undefined) tiles.push({ label: "Issues opened", value: formatNumber(wrapped.issuesOpened) });
  if (wrapped?.pullsOpened !== undefined) tiles.push({ label: "PRs opened", value: formatNumber(wrapped.pullsOpened) });
  if (wrapped?.starsGained !== undefined) {
    tiles.push({
      label: wrapped.starsGainedComplete === false ? "Stars gained*" : "Stars gained",
      value: `+${formatNumber(wrapped.starsGained)}`,
    });
  } else {
    tiles.push({ label: "Stars now", value: formatNumber(data.stars) });
  }

  if (tiles.length) {
    const cols = Math.min(4, tiles.length);
    const tileW = (INNER - d.tileGap * (cols - 1)) / cols;
    tiles.forEach((t, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (tileW + d.tileGap);
      const ty = y + row * (d.tileH + (og ? (compact ? 10 : 14) : 10));
      const valueSize = og ? (compact ? 22 : 28) : 18;
      parts.push(
        `<rect x="${x}" y="${ty}" width="${tileW}" height="${d.tileH}" rx="10" fill="${theme.barTrack}" opacity="0.85"/>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + d.tileH * 0.45}" font-size="${valueSize}" font-weight="700" text-anchor="middle" fill="${theme.text}">${escapeXml(t.value)}</text>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + d.tileH * 0.72}" font-size="${d.small}" text-anchor="middle" fill="${theme.muted}">${escapeXml(t.label)}</text>`,
      );
    });
    const rows = Math.ceil(tiles.length / cols);
    y += rows * (d.tileH + (og ? (compact ? 10 : 14) : 10)) + 4;
  }

  // Only show contributor split when classification is reliable — never 0/0 from missing stats.
  if (
    wrapped?.contributorSplitReliable &&
    wrapped.newcomersCount !== undefined &&
    wrapped.returningCount !== undefined
  ) {
    const neu = wrapped.newcomersCount;
    const ret = wrapped.returningCount;
    const pct = wrapped.newcomersPercent ?? (neu + ret ? Math.round((neu / (neu + ret)) * 100) : 0);
    parts.push(
      `<text x="${PAD}" y="${y + d.section}" font-size="${d.section}" font-weight="600" fill="${theme.muted}">CONTRIBUTORS · ${year}</text>`,
    );
    y += og ? (compact ? 16 : 22) : 18;
    const line = `${neu} first-time (${pct}%) · ${ret} returning`;
    parts.push(
      `<text x="${PAD}" y="${y + d.contrib}" font-size="${d.contrib}" font-weight="700" fill="${theme.text}">${escapeXml(line)}</text>`,
    );
    y += og ? (compact ? 24 : 36) : 26;
  }

  if (wrapped?.starsGainedComplete === false && wrapped.starsGained !== undefined) {
    parts.push(
      `<text x="${PAD}" y="${y + d.small}" font-size="${d.small}" fill="${theme.muted}">* Star growth from partial history (last ~52 weeks)</text>`,
    );
    y += og ? (compact ? 16 : 22) : 16;
  }

  parts.push(
    `<text x="${PAD}" y="${y + d.footer}" font-size="${d.footer}" fill="${theme.muted}">readme-badge-cards · project year story</text>`,
  );
  y += og ? (compact ? 16 : 20) : 18;

  const naturalBottom = y + PAD;
  const height = og ? CARD_HEIGHT_WRAPPED_OG : Math.max(naturalBottom - 8, 240);

  // If still somehow over (extreme edge case), clip with a group — should be rare after compact.
  const needsClip = og && naturalBottom > CARD_HEIGHT_WRAPPED_OG + 1;
  const a11y = `${title} Repo Wrapped ${year}: ${headline.text}`;

  const body = needsClip
    ? [`<clipPath id="${id}-clip"><rect width="${width}" height="${height}"/></clipPath>`, `<g clip-path="url(#${id}-clip)">`, ...parts, `</g>`]
    : parts;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(a11y)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, opts.hideBorder),
    ...body,
    `</svg>`,
  ].join("\n");
}
