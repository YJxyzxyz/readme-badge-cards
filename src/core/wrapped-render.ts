import { escapeXml, estimateWidth, formatNumber, truncate } from "./format.js";
import { icons } from "./icons.js";
import { resolveTheme } from "./themes.js";
import { DEFAULT_RENDER_OPTIONS } from "./types.js";
import type { ActivityWeek, RenderOptions, RepoData, Theme, TitleMode } from "./types.js";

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

function avatarHue(login: string): string {
  let h = 0;
  for (let i = 0; i < login.length; i++) h = (h * 31 + login.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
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

/**
 * Spotify-Wrapped-energy year card for one repository.
 * Soft-missing stats simply omit their blocks — the card always renders.
 */
export function renderWrappedCard(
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
    layout: "wrapped",
  };
  const theme = resolveTheme(opts.theme, opts.colors);
  const width = CARD_WIDTH_WRAPPED;
  const PAD = 26;
  const INNER = width - PAD * 2;
  const wrapped = data.wrapped;
  const year = wrapped?.year ?? opts.year ?? now.getUTCFullYear();
  const id = `rbc-w-${shortHash(`${data.fullName}|${theme.name}|${year}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const { title } = resolveTitle(data, opts.titleMode);
  const parts: string[] = [];
  let y = PAD;

  // Eyebrow
  parts.push(
    `<text x="${PAD}" y="${y + 12}" font-size="11" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">REPO WRAPPED</text>`,
  );
  parts.push(
    `<text x="${width - PAD}" y="${y + 12}" font-size="11" font-weight="700" text-anchor="end" fill="${theme.muted}">${year}</text>`,
  );
  y += 22;

  // Repo title
  const titleText = truncate(title, INNER, 20, true);
  parts.push(icon(icons.repo, PAD, y + 2, 18, theme.icon));
  parts.push(
    `<text x="${PAD + 26}" y="${y + 16}" font-size="18" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`,
  );
  y += 34;

  // Hero: stars gained this year
  const gained = wrapped?.starsGained;
  const complete = wrapped?.starsGainedComplete;
  if (gained !== undefined) {
    const hero = `+${formatNumber(gained)}`;
    parts.push(
      `<text x="${PAD}" y="${y + 42}" font-size="48" font-weight="800" fill="${theme.text}">${escapeXml(hero)}</text>`,
    );
    y += 52;
    const sub =
      complete === false
        ? `stars gained in ${year} · partial history`
        : `stars gained in ${year}`;
    parts.push(`<text x="${PAD}" y="${y + 14}" font-size="13" fill="${theme.muted}">${escapeXml(sub)}</text>`);
    y += 28;
    if (wrapped?.starsAtYearStart !== undefined) {
      parts.push(
        `<text x="${PAD}" y="${y + 12}" font-size="12" fill="${theme.muted}">${escapeXml(
          `${formatNumber(wrapped.starsAtYearStart)} → ${formatNumber(data.stars)} total`,
        )}</text>`,
      );
      y += 22;
    }
  } else {
    // Fallback hero when star delta unavailable
    parts.push(
      `<text x="${PAD}" y="${y + 36}" font-size="40" font-weight="800" fill="${theme.text}">${escapeXml(formatNumber(data.stars))}</text>`,
    );
    y += 44;
    parts.push(
      `<text x="${PAD}" y="${y + 14}" font-size="13" fill="${theme.muted}">stars at year-end · growth unavailable</text>`,
    );
    y += 28;
  }

  // Activity rhythm
  const commitWeeks = wrapped?.commitWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const bars = bucketActivity(commitWeeks, 28);
    const max = Math.max(...bars, 1);
    const chartH = 48;
    parts.push(
      `<text x="${PAD}" y="${y + 12}" font-size="11" font-weight="600" fill="${theme.muted}">ACTIVITY RHYTHM</text>`,
    );
    y += 18;
    const gap = 2;
    const barW = (INNER - gap * (bars.length - 1)) / bars.length;
    bars.forEach((v, i) => {
      const h = Math.max(2, (v / max) * chartH);
      const x = PAD + i * (barW + gap);
      const by = y + chartH - h;
      parts.push(
        `<rect x="${x.toFixed(2)}" y="${by.toFixed(2)}" width="${Math.max(1, barW).toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="url(#${id}-bar)"/>`,
      );
    });
    y += chartH + 8;
    if (wrapped?.busiestWeek) {
      const busy = `Busiest · ${wrapped.busiestWeek.label} · ${formatNumber(wrapped.busiestWeek.commits)} commits`;
      parts.push(
        `<text x="${PAD}" y="${y + 12}" font-size="12" fill="${theme.muted}">${escapeXml(truncate(busy, INNER, 12))}</text>`,
      );
      y += 22;
    } else {
      y += 6;
    }
  }

  // Stat tiles: releases / issues opened / PRs opened / year-end stars
  type Tile = { label: string; value: string };
  const tiles: Tile[] = [];
  if (wrapped?.releasesCount !== undefined) {
    tiles.push({ label: "Releases", value: formatNumber(wrapped.releasesCount) });
  }
  if (wrapped?.issuesOpened !== undefined) {
    tiles.push({ label: "Issues opened", value: formatNumber(wrapped.issuesOpened) });
  }
  if (wrapped?.pullsOpened !== undefined) {
    tiles.push({ label: "PRs opened", value: formatNumber(wrapped.pullsOpened) });
  }
  tiles.push({ label: "Stars now", value: formatNumber(data.stars) });

  if (tiles.length) {
    const cols = Math.min(4, tiles.length);
    const tileGap = 10;
    const tileW = (INNER - tileGap * (cols - 1)) / cols;
    const tileH = 58;
    tiles.forEach((t, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (tileW + tileGap);
      const ty = y + row * (tileH + 10);
      parts.push(
        `<rect x="${x}" y="${ty}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.barTrack}" opacity="0.85"/>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + 26}" font-size="18" font-weight="700" text-anchor="middle" fill="${theme.text}">${escapeXml(t.value)}</text>`,
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + 44}" font-size="10" text-anchor="middle" fill="${theme.muted}">${escapeXml(t.label)}</text>`,
      );
    });
    const rows = Math.ceil(tiles.length / cols);
    y += rows * (tileH + 10) + 4;
  }

  // Top contributors
  const contributors = wrapped?.topContributors?.length
    ? wrapped.topContributors
    : (data.contributors ?? []);
  const showN = Math.min(opts.contributorsCount, contributors.length);
  if (showN > 0) {
    parts.push(
      `<text x="${PAD}" y="${y + 12}" font-size="11" font-weight="600" fill="${theme.muted}">TOP CONTRIBUTORS · ${year}</text>`,
    );
    y += 20;
    const size = 28;
    const shown = contributors.slice(0, showN);
    shown.forEach((c, i) => {
      const cx = PAD + i * (size + 8);
      const clip = `${id}-av${i}`;
      parts.push(`<clipPath id="${clip}"><circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}"/></clipPath>`);
      if (c.avatarUrl) {
        parts.push(
          `<image href="${escapeXml(c.avatarUrl)}" x="${cx}" y="${y}" width="${size}" height="${size}" clip-path="url(#${clip})" preserveAspectRatio="xMidYMid slice"/>`,
        );
      } else {
        const initial = (c.login[0] ?? "?").toUpperCase();
        parts.push(`<circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}" fill="${avatarHue(c.login)}"/>`);
        parts.push(
          `<text x="${cx + size / 2}" y="${y + size / 2 + 4}" font-size="12" font-weight="700" text-anchor="middle" fill="#fff">${escapeXml(initial)}</text>`,
        );
      }
      parts.push(
        `<circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2 - 0.5}" fill="none" stroke="${theme.border}"/>`,
      );
    });
    y += size + 10;
    // Login chips under avatars (first few)
    let lx = PAD;
    for (const c of shown.slice(0, Math.min(4, shown.length))) {
      const label = c.contributions ? `${c.login} · ${formatNumber(c.contributions)}` : c.login;
      const tw = estimateWidth(label, 10);
      if (lx + tw > width - PAD) break;
      parts.push(`<text x="${lx}" y="${y + 10}" font-size="10" fill="${theme.muted}">${escapeXml(label)}</text>`);
      lx += tw + 12;
    }
    y += 18;
  }

  // Footer
  parts.push(
    `<text x="${PAD}" y="${y + 10}" font-size="10" fill="${theme.muted}">readme-badge-cards · project year story</text>`,
  );
  y += 18;

  const height = Math.max(y + PAD - 8, 220);
  const a11y = `${title} Repo Wrapped ${year}: ${gained !== undefined ? `+${formatNumber(gained)} stars` : `${formatNumber(data.stars)} stars`}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(a11y)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, opts.hideBorder),
    ...parts,
    `</svg>`,
  ].join("\n");
}
