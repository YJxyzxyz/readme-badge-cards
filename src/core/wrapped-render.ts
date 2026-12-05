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

/** Downsample commit weeks into ≤ `bars` buckets for a rhythm chart. */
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

/** Map release week timestamps onto bucket indices for the rhythm chart. */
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
      // nearest week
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

/**
 * Spotify-Wrapped-energy year card for one repository.
 * Soft-missing stats simply omit their blocks — the card always renders.
 * `layout=wrapped` → README size; `layout=wrapped-og` → 1200×630 share image.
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
  const PAD = og ? 56 : 26;
  const INNER = width - PAD * 2;
  const wrapped = data.wrapped;
  const year = wrapped?.year ?? opts.year ?? now.getUTCFullYear();
  const id = `rbc-w-${shortHash(`${data.fullName}|${theme.name}|${year}|${layout}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const { title, subtitle } = resolveTitle(data, opts.titleMode);
  const headline = pickWrappedHeadline(wrapped, data.stars);
  const parts: string[] = [];
  let y = PAD;

  // Eyebrow
  const eyeSize = og ? 14 : 11;
  parts.push(
    `<text x="${PAD}" y="${y + eyeSize}" font-size="${eyeSize}" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">REPO WRAPPED</text>`,
  );
  parts.push(
    `<text x="${width - PAD}" y="${y + eyeSize}" font-size="${eyeSize}" font-weight="700" text-anchor="end" fill="${theme.muted}">${year}</text>`,
  );
  y += og ? 28 : 22;

  // Repo title + optional title_mode=both subtitle
  const titleSize = og ? 28 : 18;
  const titleText = truncate(title, INNER - (og ? 40 : 26), titleSize, true);
  parts.push(icon(icons.repo, PAD, y + (og ? 4 : 2), og ? 26 : 18, theme.icon));
  parts.push(
    `<text x="${PAD + (og ? 36 : 26)}" y="${y + (og ? 24 : 16)}" font-size="${titleSize}" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`,
  );
  y += og ? 36 : 28;
  if (subtitle) {
    parts.push(
      `<text x="${PAD + (og ? 36 : 26)}" y="${y + (og ? 14 : 11)}" font-size="${og ? 14 : 11}" fill="${theme.muted}">${escapeXml(truncate(subtitle, INNER - 36, og ? 14 : 11))}</text>`,
    );
    y += og ? 22 : 16;
  } else {
    y += og ? 8 : 6;
  }

  // Hero: fixed-pattern year conclusion (not raw +N stars)
  const heroSize = og ? 42 : 28;
  const heroLines = wrapText(headline.text, INNER, heroSize, og ? 3 : 3);
  heroLines.forEach((line, i) => {
    parts.push(
      `<text x="${PAD}" y="${y + heroSize + i * (heroSize + 8)}" font-size="${heroSize}" font-weight="800" fill="${theme.text}">${escapeXml(line)}</text>`,
    );
  });
  y += heroLines.length * (heroSize + 8) + (og ? 10 : 6);
  if (headline.detail) {
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 18 : 13)}" font-size="${og ? 16 : 13}" fill="${theme.muted}">${escapeXml(truncate(headline.detail, INNER, og ? 16 : 13))}</text>`,
    );
    y += og ? 28 : 22;
  }

  // Milestone chip
  if (wrapped?.starMilestone) {
    const chip = `Crossed ${milestoneLabel(wrapped.starMilestone)}`;
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 16 : 12)}" font-size="${og ? 14 : 12}" font-weight="600" fill="${theme.accent}">${escapeXml(chip)}</text>`,
    );
    y += og ? 26 : 20;
  }

  // Activity rhythm + release marks
  const commitWeeks = wrapped?.commitWeeks ?? [];
  const releaseWeeks = wrapped?.releaseWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const barCount = og ? 40 : 28;
    const bars = bucketActivity(commitWeeks, barCount);
    const marks = new Set(releaseBucketMarks(commitWeeks, releaseWeeks, barCount));
    const max = Math.max(...bars, 1);
    const chartH = og ? 90 : 48;
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 14 : 12)}" font-size="${og ? 13 : 11}" font-weight="600" fill="${theme.muted}">ACTIVITY RHYTHM</text>`,
    );
    if (releaseWeeks.length) {
      parts.push(
        `<text x="${width - PAD}" y="${y + (og ? 14 : 12)}" font-size="${og ? 12 : 10}" text-anchor="end" fill="${theme.muted}">● release</text>`,
      );
    }
    y += og ? 22 : 18;
    const gap = og ? 3 : 2;
    const barW = (INNER - gap * (bars.length - 1)) / bars.length;
    bars.forEach((v, i) => {
      const h = Math.max(2, (v / max) * chartH);
      const x = PAD + i * (barW + gap);
      const by = y + chartH - h;
      parts.push(
        `<rect x="${x.toFixed(2)}" y="${by.toFixed(2)}" width="${Math.max(1, barW).toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="url(#${id}-bar)"/>`,
      );
      if (marks.has(i)) {
        const cx = x + barW / 2;
        parts.push(`<circle cx="${cx.toFixed(2)}" cy="${(y - 4).toFixed(2)}" r="${og ? 4 : 3}" fill="${theme.accent}"/>`);
      }
    });
    y += chartH + (og ? 14 : 8);
    if (wrapped?.busiestWeek) {
      const busy = `Busiest · ${wrapped.busiestWeek.label} · ${formatNumber(wrapped.busiestWeek.commits)} commits`;
      parts.push(
        `<text x="${PAD}" y="${y + (og ? 16 : 12)}" font-size="${og ? 14 : 12}" fill="${theme.muted}">${escapeXml(truncate(busy, INNER, og ? 14 : 12))}</text>`,
      );
      y += og ? 28 : 22;
    } else {
      y += og ? 10 : 6;
    }
  }

  // Stat tiles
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
    const tileGap = og ? 16 : 10;
    const tileW = (INNER - tileGap * (cols - 1)) / cols;
    const tileH = og ? 88 : 58;
    tiles.forEach((t, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (tileW + tileGap);
      const ty = y + row * (tileH + (og ? 14 : 10));
      parts.push(
        `<rect x="${x}" y="${ty}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.barTrack}" opacity="0.85"/>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + (og ? 38 : 26)}" font-size="${og ? 28 : 18}" font-weight="700" text-anchor="middle" fill="${theme.text}">${escapeXml(t.value)}</text>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + (og ? 62 : 44)}" font-size="${og ? 13 : 10}" text-anchor="middle" fill="${theme.muted}">${escapeXml(t.label)}</text>`,
      );
    });
    const rows = Math.ceil(tiles.length / cols);
    y += rows * (tileH + (og ? 14 : 10)) + (og ? 8 : 4);
  }

  // Contributors: newcomers vs returning — counts / percentages only (no leaderboards)
  if (wrapped?.newcomersCount !== undefined || wrapped?.returningCount !== undefined) {
    const neu = wrapped.newcomersCount ?? 0;
    const ret = wrapped.returningCount ?? 0;
    const pct = wrapped.newcomersPercent ?? (neu + ret ? Math.round((neu / (neu + ret)) * 100) : 0);
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 14 : 12)}" font-size="${og ? 13 : 11}" font-weight="600" fill="${theme.muted}">CONTRIBUTORS · ${year}</text>`,
    );
    y += og ? 22 : 18;
    const line = `${neu} first-time (${pct}%) · ${ret} returning`;
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 22 : 16)}" font-size="${og ? 22 : 15}" font-weight="700" fill="${theme.text}">${escapeXml(line)}</text>`,
    );
    y += og ? 36 : 26;
  }

  if (wrapped?.starsGainedComplete === false && wrapped.starsGained !== undefined) {
    parts.push(
      `<text x="${PAD}" y="${y + (og ? 14 : 11)}" font-size="${og ? 12 : 10}" fill="${theme.muted}">* Star growth from partial history (last ~52 weeks)</text>`,
    );
    y += og ? 22 : 16;
  }

  // Footer
  parts.push(
    `<text x="${PAD}" y="${y + (og ? 14 : 10)}" font-size="${og ? 12 : 10}" fill="${theme.muted}">readme-badge-cards · project year story</text>`,
  );
  y += og ? 20 : 18;

  const height = og ? CARD_HEIGHT_WRAPPED_OG : Math.max(y + PAD - 8, 240);
  // For OG, vertically center content if short
  let body = parts;
  if (og && y + PAD < CARD_HEIGHT_WRAPPED_OG) {
    // keep top-aligned with generous padding — fine for share cards
  }
  const a11y = `${title} Repo Wrapped ${year}: ${headline.text}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(a11y)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, opts.hideBorder),
    ...body,
    `</svg>`,
  ].join("\n");
}
