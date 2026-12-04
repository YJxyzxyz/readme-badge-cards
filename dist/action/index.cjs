"use strict";

// src/action/run.ts
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");

// src/core/format.ts
function escapeXml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}
function formatNumber(n) {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1e3) return String(Math.floor(n));
  const units = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "k"]
  ];
  for (const [size, suffix] of units) {
    if (n >= size) {
      const value = n / size;
      const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
      return `${rounded}${suffix}`;
    }
  }
  return String(n);
}
function timeAgo(then, now) {
  if (!then) return void 0;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return void 0;
  const seconds = Math.max(0, Math.floor((now.getTime() - t) / 1e3));
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 30) return plural(days, "day");
  if (days < 365) return plural(Math.floor(days / 30), "month");
  return plural(Math.floor(days / 365), "year");
}
function daysSince(then, now) {
  if (!then) return void 0;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return void 0;
  return Math.max(0, Math.floor((now.getTime() - t) / 864e5));
}
function estimateWidth(text, fontSize, bold = false) {
  let em = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 4352 && (code <= 4447 || code >= 11904 && code <= 42191 || code >= 44032 && code <= 55203 || code >= 63744 && code <= 64255 || code >= 65072 && code <= 65135 || code >= 65280 && code <= 65376 || code >= 127744 && code <= 129791)) {
      em += 1;
    } else if ("iljI.,:;'|!`".includes(ch)) {
      em += 0.28;
    } else if ("fjrt()[]{}- /\\".includes(ch)) {
      em += 0.36;
    } else if ("mwMW@%".includes(ch)) {
      em += 0.9;
    } else if (/[A-Z0-9]/.test(ch)) {
      em += 0.64;
    } else {
      em += 0.52;
    }
  }
  return em * fontSize * (bold ? 1.06 : 1);
}
function truncate(text, maxWidth, fontSize, bold = false) {
  if (estimateWidth(text, fontSize, bold) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && estimateWidth(chars.join("") + "\u2026", fontSize, bold) > maxWidth) {
    chars.pop();
  }
  return chars.join("").trimEnd() + "\u2026";
}
function wrapText(text, maxWidth, fontSize, maxLines) {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateWidth(candidate, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    for (const ch of word) {
      if (current && estimateWidth(current + ch, fontSize) > maxWidth) {
        lines.push(current);
        current = "";
      }
      current += ch;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncate(kept[maxLines - 1] + "\u2026", maxWidth, fontSize);
  return kept;
}

// src/core/icons.ts
var icons = {
  repo: "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z",
  star: "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z",
  fork: "M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z",
  issue: "M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z",
  alert: "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"
};

// src/core/languages.ts
var languageColors = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  Java: "#b07219",
  Go: "#00add8",
  Rust: "#dea584",
  "C++": "#f34b7d",
  C: "#555555",
  "C#": "#178600",
  PHP: "#4f5d95",
  Ruby: "#701516",
  Swift: "#f05138",
  Kotlin: "#a97bff",
  Dart: "#00b4ab",
  Shell: "#89e051",
  HTML: "#e34c26",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Lua: "#000080",
  Scala: "#c22d40",
  Haskell: "#5e5086",
  Elixir: "#6e4a7e",
  Clojure: "#db5855",
  "Objective-C": "#438eff",
  R: "#198ce7",
  Jupyter: "#da5b0b",
  "Jupyter Notebook": "#da5b0b",
  Dockerfile: "#384d54",
  Makefile: "#427819",
  Nix: "#7e7eff",
  Zig: "#ec915c",
  Perl: "#0298c3",
  PowerShell: "#012456",
  TeX: "#3d6117",
  Vim: "#199f4b",
  "Vim Script": "#199f4b",
  MDX: "#fcb32c",
  Astro: "#ff5a03",
  Solidity: "#aa6746"
};
var FALLBACK_LANGUAGE_COLOR = "#8b949e";
var OTHER_LANGUAGE_COLOR = "#6e7681";
function colorForLanguage(name) {
  return languageColors[name] ?? FALLBACK_LANGUAGE_COLOR;
}

// src/core/themes.ts
var SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
var MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";
var themes = {
  light: {
    name: "light",
    background: ["#ffffff"],
    title: "#0969da",
    text: "#1f2328",
    muted: "#656d76",
    icon: "#8c959f",
    border: "#d0d7de",
    barTrack: "#eaeef2",
    fontFamily: SANS
  },
  dark: {
    name: "dark",
    background: ["#0d1117"],
    title: "#58a6ff",
    text: "#e6edf3",
    muted: "#8b949e",
    icon: "#8b949e",
    border: "#30363d",
    barTrack: "#21262d",
    fontFamily: SANS
  },
  aurora: {
    name: "aurora",
    background: ["#0f172a", "#2e1065", "#0e7490"],
    glows: [
      { cx: 0.88, cy: 0.1, r: 0.55, color: "#f0abfc", opacity: 0.28 },
      { cx: 0.12, cy: 1, r: 0.6, color: "#22d3ee", opacity: 0.25 }
    ],
    title: "#a5f3fc",
    text: "#f8fafc",
    muted: "#cbd5e1",
    icon: "#e9d5ff",
    border: "#ffffff30",
    barTrack: "#ffffff22",
    fontFamily: SANS
  },
  minimal: {
    name: "minimal",
    background: ["#fafafa"],
    title: "#111111",
    text: "#333333",
    muted: "#8a8a8a",
    icon: "#111111",
    border: "#e5e5e5",
    barTrack: "#ececec",
    fontFamily: MONO
  }
};
var themeNames = Object.keys(themes);
var HEX = /^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function normalizeHex(input) {
  if (!input) return void 0;
  const raw = input.replace(/^#/, "");
  return HEX.test(raw) ? `#${raw.toLowerCase()}` : void 0;
}
function resolveTheme(name, colors = {}) {
  const base = themes[name.toLowerCase()] ?? themes.light;
  const theme = { ...base, background: [...base.background] };
  const bg = normalizeHex(colors.background);
  if (bg) {
    theme.background = [bg];
    theme.glows = void 0;
  }
  for (const key of ["title", "text", "muted", "icon", "border"]) {
    const value = normalizeHex(colors[key]);
    if (value) theme[key] = value;
  }
  return theme;
}

// src/core/types.ts
var ALL_SECTIONS = [
  "description",
  "stars",
  "forks",
  "issues",
  "languages",
  "activity"
];
var DEFAULT_RENDER_OPTIONS = {
  theme: "light",
  hide: /* @__PURE__ */ new Set(),
  langsCount: 4,
  hideBorder: false,
  radius: 12,
  colors: {}
};

// src/core/render.ts
var CARD_WIDTH = 495;
var PAD = 24;
var INNER_WIDTH = CARD_WIDTH - PAD * 2;
var ACTIVE_GREEN = "#2da44e";
var RECENT_AMBER = "#d4a72c";
function shortHash(input) {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = (h << 5) + h + input.charCodeAt(i) | 0;
  return (h >>> 0).toString(36);
}
function icon(path, x, y, size, fill) {
  const scale = size / 16;
  return `<path transform="translate(${x} ${y}) scale(${scale})" fill="${fill}" d="${path}"/>`;
}
function backgroundDefs(theme, id) {
  let out = "";
  if (theme.background.length > 1) {
    const step = 100 / (theme.background.length - 1);
    const stops = theme.background.map((c, i) => `<stop offset="${Math.round(i * step)}%" stop-color="${c}"/>`).join("");
    out += `<linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient>`;
  }
  (theme.glows ?? []).forEach((g, i) => {
    out += `<radialGradient id="${id}-glow${i}" cx="${g.cx}" cy="${g.cy}" r="${g.r}"><stop offset="0%" stop-color="${g.color}" stop-opacity="${g.opacity}"/><stop offset="100%" stop-color="${g.color}" stop-opacity="0"/></radialGradient>`;
  });
  return out;
}
function backgroundLayers(theme, id, height, radius, hideBorder) {
  const fill = theme.background.length > 1 ? `url(#${id}-bg)` : theme.background[0];
  let out = `<rect width="${CARD_WIDTH}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  (theme.glows ?? []).forEach((_, i) => {
    out += `<rect width="${CARD_WIDTH}" height="${height}" rx="${radius}" fill="url(#${id}-glow${i})"/>`;
  });
  if (!hideBorder) {
    out += `<rect x="0.5" y="0.5" width="${CARD_WIDTH - 1}" height="${height - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${theme.border}"/>`;
  }
  return out;
}
function pickLanguages(languages, count) {
  const clean = languages.filter((l) => l && l.name && Number.isFinite(l.percent) && l.percent > 0).sort((a, b) => b.percent - a.percent);
  const total = clean.reduce((sum, l) => sum + l.percent, 0);
  const normalise = total > 100.5 ? 100 / total : 1;
  const shown = clean.slice(0, count).map((l) => ({
    name: l.name,
    percent: l.percent * normalise,
    color: l.color ?? colorForLanguage(l.name)
  }));
  const used = shown.reduce((sum, l) => sum + l.percent, 0);
  const otherPercent = Math.max(0, Math.min(100, total * normalise) - used);
  return { shown, otherPercent: otherPercent >= 0.5 ? otherPercent : 0 };
}
var pct = (n) => `${n.toFixed(1)}%`;
function renderCard(data, options = {}, now = /* @__PURE__ */ new Date()) {
  const opts = { ...DEFAULT_RENDER_OPTIONS, ...options };
  const theme = resolveTheme(opts.theme, opts.colors);
  const id = `rbc-${shortHash(`${data.fullName}|${theme.name}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const langsCount = Math.max(1, Math.min(6, Math.round(opts.langsCount)));
  const show = (s) => !opts.hide.has(s);
  const parts = [];
  let y = PAD;
  const titleX = PAD + 28;
  const title = truncate(data.fullName, CARD_WIDTH - PAD - titleX, 19, true);
  parts.push(icon(icons.repo, PAD, y + 1, 20, theme.icon));
  parts.push(
    `<text x="${titleX}" y="${y + 16}" font-size="19" font-weight="700" fill="${theme.title}">${escapeXml(title)}</text>`
  );
  y += 20 + 12;
  const description = data.description?.trim();
  if (show("description") && description) {
    const lines = wrapText(description, INNER_WIDTH, 14, 2);
    lines.forEach((line, i) => {
      parts.push(`<text x="${PAD}" y="${y + 14 + i * 20}" font-size="14" fill="${theme.text}">${escapeXml(line)}</text>`);
    });
    y += lines.length * 20 + 12;
  }
  const stats = [];
  if (show("stars")) stats.push({ icon: icons.star, label: formatNumber(data.stars) });
  if (show("forks")) stats.push({ icon: icons.fork, label: formatNumber(data.forks) });
  if (show("issues") && data.openIssues !== void 0) {
    stats.push({ icon: icons.issue, label: formatNumber(data.openIssues) });
  }
  const ago = show("activity") ? timeAgo(data.pushedAt, now) : void 0;
  if (stats.length > 0 || ago) {
    let x = PAD;
    for (const s of stats) {
      parts.push(icon(s.icon, x, y, 16, theme.icon));
      parts.push(
        `<text x="${x + 22}" y="${y + 12.5}" font-size="14" font-weight="600" fill="${theme.text}">${escapeXml(s.label)}</text>`
      );
      x += 22 + estimateWidth(s.label, 14, true) + 22;
    }
    if (ago) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      const label2 = `Pushed ${ago}`;
      const w = estimateWidth(label2, 12);
      parts.push(`<circle cx="${CARD_WIDTH - PAD - w - 12}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text x="${CARD_WIDTH - PAD}" y="${y + 12}" font-size="12" text-anchor="end" fill="${theme.muted}">${escapeXml(label2)}</text>`
      );
    }
    y += 16 + 14;
  }
  if (show("languages")) {
    const { shown, otherPercent } = pickLanguages(data.languages, langsCount);
    if (shown.length > 0) {
      const slices = [...shown];
      if (otherPercent > 0) slices.push({ name: "Other", percent: otherPercent, color: OTHER_LANGUAGE_COLOR });
      const barH = 8;
      parts.push(`<clipPath id="${id}-bar"><rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${barH}" rx="${barH / 2}"/></clipPath>`);
      parts.push(`<rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${barH}" rx="${barH / 2}" fill="${theme.barTrack}"/>`);
      const sum = slices.reduce((s, l) => s + l.percent, 0) || 1;
      let bx = PAD;
      const segs = [];
      for (const s of slices) {
        const w = s.percent / sum * INNER_WIDTH * Math.min(1, sum / 100);
        segs.push(`<rect x="${bx.toFixed(2)}" y="${y}" width="${Math.max(0, w).toFixed(2)}" height="${barH}" fill="${s.color}"/>`);
        bx += w;
      }
      parts.push(`<g clip-path="url(#${id}-bar)">${segs.join("")}</g>`);
      y += barH + 10;
      let lx = PAD;
      let rowY = y;
      for (const s of shown) {
        const label2 = `${s.name} ${pct(s.percent)}`;
        const w = 14 + estimateWidth(label2, 12) + 16;
        if (lx > PAD && lx + w - 16 > CARD_WIDTH - PAD) {
          lx = PAD;
          rowY += 20;
        }
        parts.push(`<circle cx="${lx + 5}" cy="${rowY + 9}" r="5" fill="${s.color}"/>`);
        parts.push(
          `<text x="${lx + 14}" y="${rowY + 13}" font-size="12" fill="${theme.muted}">${escapeXml(label2)}</text>`
        );
        lx += w;
      }
      y = rowY + 14 + 12;
    }
  }
  const height = Math.max(y - 12 + PAD, 72);
  const label = `${data.fullName}: ${formatNumber(data.stars)} stars, ${formatNumber(data.forks)} forks`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${height}" viewBox="0 0 ${CARD_WIDTH} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(label)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, height, radius, opts.hideBorder),
    ...parts,
    `</svg>`
  ].join("\n");
}

// src/github.ts
var GitHubError = class extends Error {
  constructor(kind, message, status, resetAt) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.resetAt = resetAt;
  }
  name = "GitHubError";
};
function languagesToShares(bytes) {
  const entries = Object.entries(bytes).filter(([, n]) => Number.isFinite(n) && n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return [];
  return entries.map(([name, n]) => ({ name, percent: n / total * 100 })).sort((a, b) => b.percent - a.percent);
}
function describeRateLimit(resetAt) {
  if (!resetAt) return "GitHub API rate limit exceeded. Try again later.";
  const minutes = Math.max(1, Math.ceil((resetAt * 1e3 - Date.now()) / 6e4));
  return `GitHub API rate limit exceeded. Resets in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}
async function getJson(url, opts) {
  const doFetch = opts.fetch ?? fetch;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "readme-badge-cards",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let res;
  try {
    res = await doFetch(url, { headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 8e3) });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }
  if (res.ok) {
    try {
      return await res.json();
    } catch {
      throw new GitHubError("unknown", "GitHub returned an unreadable response.", res.status);
    }
  }
  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = Number(res.headers.get("x-ratelimit-reset")) || void 0;
  if (res.status === 429 || res.status === 403 && (remaining === "0" || res.headers.has("retry-after"))) {
    throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
  }
  if (res.status === 404) throw new GitHubError("not_found", "Repository not found. Check the spelling, or make sure it is public.", 404);
  if (res.status === 401) throw new GitHubError("unauthorized", "The configured GitHub token was rejected (401).", 401);
  if (res.status === 403) throw new GitHubError("unauthorized", "Access to this repository is forbidden (403).", 403);
  throw new GitHubError("unknown", `GitHub API returned HTTP ${res.status}.`, res.status);
}
async function fetchRepoData(repo, opts = {}) {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const [owner, name] = repo.split("/");
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const [info, languages] = await Promise.all([
    getJson(path, opts),
    getJson(`${path}/languages`, opts).catch((err) => {
      if (err instanceof GitHubError && (err.kind === "rate_limited" || err.kind === "unauthorized" || err.kind === "not_found")) throw err;
      return {};
    })
  ]);
  return {
    fullName: info.full_name,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    openIssues: info.open_issues_count,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at
  };
}

// src/params.ts
var ParamError = class extends Error {
  name = "ParamError";
};
var REPO_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
function getter(query) {
  if (query instanceof URLSearchParams) return (key) => query.get(key) ?? void 0;
  return (key) => {
    const v = query[key];
    return Array.isArray(v) ? v[0] : v;
  };
}
var truthy = (v) => v !== void 0 && ["1", "true", "yes", ""].includes(v.toLowerCase());
function parseRepo(input) {
  const repo = (input ?? "").trim();
  if (!repo) throw new ParamError("Missing required parameter \u201Crepo\u201D. Use ?repo=owner/name.");
  if (!REPO_PATTERN.test(repo)) throw new ParamError(`\u201C${repo.slice(0, 60)}\u201D is not a valid repository. Use the form owner/name.`);
  return repo;
}
function parseOptions(query) {
  const get = getter(query);
  const hide = /* @__PURE__ */ new Set();
  for (const raw of (get("hide") ?? "").split(",")) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    if (!ALL_SECTIONS.includes(name)) {
      throw new ParamError(`Unknown value \u201C${name.slice(0, 30)}\u201D in hide. Allowed: ${ALL_SECTIONS.join(", ")}.`);
    }
    hide.add(name);
  }
  const num = (key, fallback, min, max) => {
    const raw = get(key);
    if (raw === void 0 || raw === "") return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new ParamError(`\u201C${key}\u201D must be a number.`);
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const color = (key) => {
    const raw = get(key);
    if (raw === void 0 || raw === "") return void 0;
    const hex = normalizeHex(raw);
    if (!hex) throw new ParamError(`\u201C${key}\u201D must be a hex colour such as 0969da (without #).`);
    return hex;
  };
  const colors = {};
  const assign = (target, key) => {
    const c = color(key);
    if (c) colors[target] = c;
  };
  assign("background", "bg_color");
  assign("title", "title_color");
  assign("text", "text_color");
  assign("muted", "muted_color");
  assign("icon", "icon_color");
  assign("border", "border_color");
  return {
    theme: (get("theme") ?? DEFAULT_RENDER_OPTIONS.theme).toLowerCase().slice(0, 30),
    hide,
    langsCount: num("langs_count", DEFAULT_RENDER_OPTIONS.langsCount, 1, 6),
    hideBorder: truthy(get("hide_border")),
    radius: num("radius", DEFAULT_RENDER_OPTIONS.radius, 0, 40),
    colors
  };
}

// src/action/run.ts
function fileNameForRepo(repo) {
  return `${repo.replace("/", "__")}.svg`;
}
function readInput(env, name) {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}
function readInputs(env) {
  const repos = readInput(env, "repos").split(/[\s,]+/).filter(Boolean).map((r) => parseRepo(r));
  if (repos.length === 0) throw new ParamError("Input \u201Crepos\u201D is required (comma- or newline-separated owner/name list).");
  const query = new URLSearchParams(readInput(env, "options").replace(/^\?/, ""));
  for (const key of ["theme", "hide", "langs_count"]) {
    const v = readInput(env, key);
    if (v) query.set(key, v);
  }
  return {
    repos,
    outputDir: readInput(env, "output-dir") || "cards",
    token: readInput(env, "token") || env.GITHUB_TOKEN || void 0,
    commit: (readInput(env, "commit") || "true").toLowerCase() !== "false",
    commitMessage: readInput(env, "commit-message") || "chore: update readme cards",
    query
  };
}
var defaultGit = (args, cwd) => (0, import_node_child_process.execFileSync)("git", args, { cwd, encoding: "utf8" });
async function run(env, deps = {}) {
  const log = deps.log ?? ((m) => console.log(m));
  const git = deps.git ?? defaultGit;
  const inputs = readInputs(env);
  const options = parseOptions(inputs.query);
  const workspace = (0, import_node_path.resolve)(env.GITHUB_WORKSPACE ?? process.cwd());
  const outDir = (0, import_node_path.resolve)(workspace, inputs.outputDir);
  (0, import_node_fs.mkdirSync)(outDir, { recursive: true });
  const written = [];
  for (const repo of inputs.repos) {
    const data = await fetchRepoData(repo, { token: inputs.token, fetch: deps.fetch });
    const svg = renderCard(data, options, deps.now?.() ?? /* @__PURE__ */ new Date());
    const file = (0, import_node_path.join)(outDir, fileNameForRepo(repo));
    (0, import_node_fs.mkdirSync)((0, import_node_path.dirname)(file), { recursive: true });
    (0, import_node_fs.writeFileSync)(file, svg + "\n");
    written.push(file);
    log(`Rendered ${repo} \u2192 ${file}`);
  }
  if (env.GITHUB_OUTPUT) (0, import_node_fs.appendFileSync)(env.GITHUB_OUTPUT, `files=${written.join(",")}
`);
  if (inputs.commit) {
    git(["add", "--", ...written], workspace);
    const dirty = git(["status", "--porcelain", "--", ...written], workspace).trim();
    if (!dirty) {
      log("Cards are already up to date \u2014 nothing to commit.");
    } else {
      git(
        [
          "-c",
          "user.name=github-actions[bot]",
          "-c",
          "user.email=41898282+github-actions[bot]@users.noreply.github.com",
          "commit",
          "-m",
          inputs.commitMessage
        ],
        workspace
      );
      git(["push"], workspace);
      log("Committed and pushed updated cards.");
    }
  }
  return written;
}
function describeError(err) {
  if (err instanceof GitHubError || err instanceof ParamError) return err.message;
  return err instanceof Error ? err.message : String(err);
}

// src/action/index.ts
run(process.env).catch((err) => {
  console.log(`::error title=readme-badge-cards::${describeError(err).replace(/\r?\n/g, " ")}`);
  process.exitCode = 1;
});
