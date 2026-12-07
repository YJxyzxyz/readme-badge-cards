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
function formatCountLabel(n, singular, plural) {
  return `${formatNumber(n)} ${n === 1 ? singular : plural}`;
}
function formatUtcDate(then) {
  if (!then) return void 0;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return void 0;
  const d = new Date(t);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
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
var ABSOLUTE_DATE_TOKEN = /\(?((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4})\)?[.,;:]?/g;
function wrapTokens(text) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const tokens = [];
  const re = new RegExp(ABSOLUTE_DATE_TOKEN.source, "g");
  let last = 0;
  for (const m of normalized.matchAll(re)) {
    const at = m.index ?? 0;
    const before = normalized.slice(last, at).trim();
    if (before) tokens.push(...before.split(" ").filter(Boolean));
    tokens.push(m[0]);
    last = at + m[0].length;
  }
  const rest = normalized.slice(last).trim();
  if (rest) tokens.push(...rest.split(" ").filter(Boolean));
  return tokens;
}
function wrapText(text, maxWidth, fontSize, maxLines, bold = false) {
  const words = wrapTokens(text);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateWidth(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    for (const ch of word) {
      if (current && estimateWidth(current + ch, fontSize, bold) > maxWidth) {
        lines.push(current);
        current = "";
      }
      current += ch;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncate(kept[maxLines - 1] + "\u2026", maxWidth, fontSize, bold);
  return kept;
}

// src/core/icons.ts
var icons = {
  repo: "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z",
  star: "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z",
  fork: "M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z",
  issue: "M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z",
  pr: "M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z",
  alert: "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  tag: "M1 7.775V2.75C1 1.784 1.784 1 2.75 1h5.025c.464 0 .91.184 1.238.513l6.25 6.25a1.75 1.75 0 0 1 0 2.474l-5.026 5.026a1.75 1.75 0 0 1-2.474 0l-6.25-6.25A1.752 1.752 0 0 1 1 7.775Zm1.5 0c0 .066.026.13.073.177l6.25 6.25a.25.25 0 0 0 .353 0l5.025-5.025a.25.25 0 0 0 0-.354l-6.25-6.25a.25.25 0 0 0-.177-.073H2.75a.25.25 0 0 0-.25.25ZM6 5a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z",
  law: "M8.75.75V2h.985c.304 0 .603.08.867.231l1.29.736c.038.022.08.033.124.033h2.234a.75.75 0 0 1 0 1.5h-.427l2.111 9.39a.75.75 0 0 1-.148.703l-.485.606a.749.749 0 0 1-.587.281H2.237a.749.749 0 0 1-.587-.281l-.485-.606a.75.75 0 0 1-.148-.703L3.128 4.5h-.427a.75.75 0 0 1 0-1.5h2.234a.249.249 0 0 0 .124-.033l1.29-.736A1.75 1.75 0 0 1 7.265 2h.985V.75a.75.75 0 0 1 1.5 0Zm2.895 12.75.74-3.292H3.615l.74 3.292ZM5.164 4.5l-.926 4.125h7.524l-.926-4.125Z"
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
    accent: "#0969da",
    accentSoft: "#0969da33",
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
    accent: "#58a6ff",
    accentSoft: "#58a6ff33",
    fontFamily: SANS
  },
  aurora: {
    name: "aurora",
    background: ["#0b1224", "#1e1b4b", "#0e7490", "#312e81"],
    glows: [
      { cx: 0.92, cy: 0.05, r: 0.62, color: "#f0abfc", opacity: 0.38 },
      { cx: 0.08, cy: 0.95, r: 0.7, color: "#22d3ee", opacity: 0.34 },
      { cx: 0.55, cy: 0.45, r: 0.45, color: "#818cf8", opacity: 0.18 }
    ],
    title: "#a5f3fc",
    text: "#f8fafc",
    muted: "#cbd5e1",
    icon: "#e9d5ff",
    border: "#ffffff35",
    barTrack: "#ffffff22",
    accent: "#67e8f9",
    accentSoft: "#f0abfc44",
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
    accent: "#111111",
    accentSoft: "#11111118",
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
  const theme = { ...base, background: [...base.background], glows: base.glows ? [...base.glows] : void 0 };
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
  "prs",
  "languages",
  "activity",
  "sparkline",
  "contributors",
  "license",
  "release"
];
var COMPACT_DEFAULT_HIDE = ["contributors", "release", "prs"];
var WIDE_DEFAULT_HIDE = ["contributors"];
var DEFAULT_RENDER_OPTIONS = {
  theme: "light",
  hide: /* @__PURE__ */ new Set(),
  show: /* @__PURE__ */ new Set(),
  langsCount: 4,
  hideBorder: false,
  radius: 12,
  titleMode: "canonical",
  layout: "default",
  sparklineWeeks: 26,
  contributorsCount: 5,
  year: void 0,
  colors: {}
};

// src/core/cover.ts
var DAY_MS = 864e5;
function daysBetween(a, b) {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 0;
  return Math.round((db - da) / DAY_MS);
}
function formatCoverDate(isoDayStr) {
  const formatted = formatUtcDate(`${isoDayStr}T00:00:00.000Z`);
  return formatted ?? isoDayStr;
}
function buildCumulative(history, currentStars) {
  const windowSum = history.reduce((s, w) => s + Math.max(0, w.total), 0);
  let baseline = currentStars - windowSum;
  if (baseline < 0) baseline = 0;
  const cumulative = [];
  let running = baseline;
  for (const w of history) {
    running += Math.max(0, w.total);
    cumulative.push(running);
  }
  if (cumulative.length && cumulative[cumulative.length - 1] !== currentStars) {
    cumulative[cumulative.length - 1] = currentStars;
  }
  return { baseline, cumulative };
}
function findMaxReleaseGap(releases) {
  if (releases.length < 2) return { days: 0 };
  let best = { days: 0, from: releases[0], to: releases[1] };
  for (let i = 1; i < releases.length; i++) {
    const days = daysBetween(releases[i - 1].date, releases[i].date);
    if (days > best.days) best = { days, from: releases[i - 1], to: releases[i] };
  }
  return best;
}
function placeReleaseXs(dates, x0, x1, t0, t1, blockW) {
  if (!dates.length) return [];
  const span = Math.max(1, t1 - t0);
  const xs = dates.map((d) => {
    const t = Date.parse(`${d}T00:00:00Z`) / 1e3;
    return x0 + (t - t0) / span * (x1 - x0);
  });
  let i = 0;
  while (i < dates.length) {
    let j = i + 1;
    while (j < dates.length && dates[j] === dates[i]) j++;
    const count = j - i;
    if (count > 1) {
      const base = xs[i];
      for (let k = 0; k < count; k++) xs[i + k] = base + k * (blockW + 1);
      if (j < dates.length) {
        const nextLimit = xs[j] - blockW - 1;
        const last = xs[j - 1];
        if (last > nextLimit) {
          const room = Math.max(0, nextLimit - base);
          const step = count > 1 ? room / (count - 1) : 0;
          for (let k = 0; k < count; k++) xs[i + k] = base + k * step;
        }
      }
    }
    i = j;
  }
  return xs;
}
function utcToday(now) {
  return now.toISOString().slice(0, 10);
}
function hasPriorShipping(releases) {
  if (releases.length < 3) return false;
  const first = releases[0];
  const last = releases[releases.length - 1];
  const shippingSpan = daysBetween(first.date, last.date);
  return shippingSpan >= 180;
}
function classifyCoverStructureDetailed(releases, history, currentStars, now, opts = {}) {
  const today = utcToday(now);
  const last = releases[releases.length - 1];
  const trailing = last ? daysBetween(last.date, today) : 0;
  const gap = findMaxReleaseGap(releases);
  const prior = hasPriorShipping(releases);
  if (gap.days >= 365 && releases.length >= 6 && gap.days >= trailing) {
    return {
      structure: "severed",
      reason: `internal gap ${gap.days}d \u2265365 between ${gap.from?.tag ?? "?"} and ${gap.to?.tag ?? "?"} (\u2265 trailing ${trailing}d; ${releases.length} releases)`,
      transition: false
    };
  }
  if (last && trailing >= 365 && prior) {
    return {
      structure: "split",
      reason: `trailing silence ${trailing}d after ${last.tag} with prior shipping (${releases.length} releases, span \u2265180d)`,
      transition: true
    };
  }
  if (last && trailing >= 365 && !prior) {
  }
  const first = releases[0];
  const releaseAgeDays = first ? daysBetween(first.date, today) : void 0;
  const historyTrustworthy = !opts.historyIncomplete && history.length >= 8;
  const historyAgeDays = historyTrustworthy ? history.length * 7 : void 0;
  const ageDays = releaseAgeDays ?? historyAgeDays;
  if (currentStars < 500) {
    if (ageDays !== void 0 && ageDays < 500) {
      return {
        structure: "maiden",
        reason: `young/low-stars (stars=${currentStars}, age\u2248${ageDays}d)`,
        transition: false
      };
    }
    if (ageDays === void 0 && !opts.historyIncomplete) {
      return {
        structure: "maiden",
        reason: `low stars (${currentStars}) without trustworthy age evidence`,
        transition: false
      };
    }
  }
  if (releases.length > 0 && releases.length <= 3 && ageDays !== void 0 && ageDays < 400) {
    return {
      structure: "maiden",
      reason: `few releases (${releases.length}) and age\u2248${ageDays}d <400`,
      transition: false
    };
  }
  if (releases.length <= 2 && historyTrustworthy && history.length < 26 && currentStars < 2e3) {
    return {
      structure: "maiden",
      reason: `short trustworthy history (${history.length}w) and \u22642 releases`,
      transition: false
    };
  }
  if (last && trailing >= 365 && !prior) {
    return {
      structure: "volume",
      reason: `trailing quiet ${trailing}d but no prior-shipping evidence \u2014 not a split transition`,
      transition: false
    };
  }
  return {
    structure: "volume",
    reason: last ? `still shipping (trailing ${trailing}d after ${last.tag}; no severed/split/maiden rule matched)` : `continuous deck without release turning points`,
    transition: false
  };
}
function buildCoverSentence(structure, releases, currentStars, history, now, opts = {}) {
  const last = releases[releases.length - 1];
  const first = releases[0];
  const gap = findMaxReleaseGap(releases);
  if (structure === "split" && last) {
    if (opts.transition && first && first.tag !== last.tag) {
      return `Used to ship, then quiet since ${last.tag} on ${formatCoverDate(last.date)}.`;
    }
    return `Quiet since ${last.tag} on ${formatCoverDate(last.date)}.`;
  }
  if (structure === "severed" && gap.from && gap.to && gap.days > 0) {
    return `Cut by silence: ${gap.days} days with no release between ${gap.from.tag} (${formatCoverDate(gap.from.date)}) and ${gap.to.tag} (${formatCoverDate(gap.to.date)}).`;
  }
  if (structure === "maiden") {
    if (last) return `Maiden voyage: latest release ${last.tag} on ${formatCoverDate(last.date)}.`;
    return `Maiden voyage: ${currentStars.toLocaleString("en-US")} stars and climbing.`;
  }
  if (last && daysBetween(last.date, utcToday(now)) >= 365) {
    const head = `Last release ${last.tag} on ${formatCoverDate(last.date)}`;
    const n = releases.length;
    if (n < 3) {
      return `${head}; only ${n} ${n === 1 ? "release" : "releases"}, too few to call it a transition.`;
    }
    const span = first ? daysBetween(first.date, last.date) : void 0;
    if (span !== void 0 && span < 180) {
      return `${head}; releases spanned only ${span} days, too short to call it a transition.`;
    }
    return `${head}; no release since.`;
  }
  if (last) {
    return `Still shipping: ${last.tag} landed ${formatCoverDate(last.date)}.`;
  }
  if (history.length) {
    return `Still growing: ${currentStars.toLocaleString("en-US")} stars on the deck.`;
  }
  return `Project cover for a repository with ${currentStars.toLocaleString("en-US")} stars.`;
}
function buildCoverArc(input) {
  const now = input.now ?? /* @__PURE__ */ new Date();
  const releases = [...input.releases].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.tag.localeCompare(b.tag));
  const { baseline, cumulative } = buildCumulative(input.history, input.currentStars);
  const historyIncomplete = Boolean(input.historyIncomplete) || input.history.length < 2;
  const classified = classifyCoverStructureDetailed(releases, input.history, input.currentStars, now, {
    historyIncomplete
  });
  const gap = findMaxReleaseGap(releases);
  const last = releases[releases.length - 1];
  const first = releases[0];
  const daysSinceLastRelease = last ? daysBetween(last.date, utcToday(now)) : void 0;
  let sentence = buildCoverSentence(classified.structure, releases, input.currentStars, input.history, now, {
    transition: classified.transition
  });
  if (historyIncomplete && input.history.length < 52) {
    sentence = `${sentence} Star history incomplete.`;
  }
  let turningFrom;
  let turningTo;
  if (classified.structure === "severed" && gap.from && gap.to) {
    turningFrom = gap.from;
    turningTo = gap.to;
  } else if (classified.structure === "split" && last) {
    turningFrom = last;
  }
  return {
    structure: classified.structure,
    sentence,
    reason: classified.reason,
    transition: classified.transition,
    baselineStars: baseline,
    cumulative,
    currentStars: input.currentStars,
    releases,
    history: input.history,
    historyPartial: historyIncomplete || input.history.length < 52,
    maxGapDays: gap.days || void 0,
    daysSinceLastRelease,
    lastRelease: last,
    firstRelease: first,
    lookAt: last,
    turningFrom,
    turningTo
  };
}

// src/core/cover-render.ts
var CARD_WIDTH_COVER = 840;
var CARD_HEIGHT_COVER = 440;
var CARD_WIDTH_COVER_OG = 1200;
var CARD_HEIGHT_COVER_OG = 630;
function isCoverLayout(layout) {
  return layout === "cover" || layout === "cover-og";
}
function coverBottomBands(width, height, opts = {}) {
  const og = width >= 1100 || height >= 600;
  const padX = og ? 70 : Math.max(24, Math.round(width * 0.057));
  const captionBandH = Math.max(56, Math.round(height * (og ? 0.12 : 0.145)));
  const axisBandH = opts.axisLabels ? Math.max(22, Math.round(height * 0.06)) : 0;
  const captionTop = height - captionBandH;
  const plotBottom = captionTop - axisBandH - (opts.axisLabels ? 4 : 8);
  const captionBaseline = captionTop + Math.max(18, Math.round(captionBandH * 0.36));
  const axisBaseline = opts.axisLabels ? plotBottom + Math.max(14, Math.round(axisBandH * 0.65)) : null;
  return { padX, captionTop, captionBaseline, axisBaseline, plotBottom, captionBandH, axisBandH };
}
function annotationBox(ann, pad = 6) {
  const w = estimateWidth(ann.text, ann.fontSize) + pad * 2;
  const left = ann.anchor === "end" ? ann.x - w : ann.anchor === "middle" ? ann.x - w / 2 : ann.x;
  return { x0: left, x1: left + w, y0: ann.y - ann.fontSize, y1: ann.y + 3 };
}
function boxesOverlap(a, b, gap = 2) {
  return a.x0 < b.x1 + gap && a.x1 + gap > b.x0 && a.y0 < b.y1 + gap && a.y1 + gap > b.y0;
}
function staggerAnnotationYs(anns, bounds) {
  const lineGap = bounds.lineGap ?? 20;
  const ys = anns.map((a) => Math.min(bounds.maxBaseline, Math.max(bounds.minBaseline, a.y)));
  const boxAt = (i) => annotationBox({ ...anns[i], y: ys[i] });
  const hitsEarlier = (i) => {
    const box = boxAt(i);
    for (let j = 0; j < i; j++) if (boxesOverlap(box, boxAt(j))) return true;
    return false;
  };
  for (let i = 0; i < anns.length; i++) {
    let steps = 0;
    while (hitsEarlier(i) && steps < 6) {
      const down = ys[i] + lineGap;
      if (down <= bounds.maxBaseline) ys[i] = down;
      else if (ys[i] - lineGap >= bounds.minBaseline) ys[i] = ys[i] - lineGap;
      else break;
      steps += 1;
    }
  }
  return ys;
}
function shortHash(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
function catmull(points, step = 0) {
  if (points.length < 2) return "";
  const st = step || Math.max(1, Math.floor(points.length / 90));
  const pts = [];
  for (let i = 0; i < points.length; i += st) pts.push(points[i]);
  if (pts[pts.length - 1] !== points[points.length - 1]) pts.push(points[points.length - 1]);
  if (pts.length === 2) return `M ${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)} L ${pts[1][0].toFixed(2)},${pts[1][1].toFixed(2)}`;
  const d = [`M ${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d.push(`C ${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`);
  }
  return d.join(" ");
}
function shell(width, height, bg, body, id) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Project cover" data-rbc-cover="1" id="${id}">
${bg}
${body}
</svg>`;
}
function structureLabel(s) {
  switch (s) {
    case "volume":
      return "PROJECT COVER \xB7 VOLUME";
    case "split":
      return "PROJECT COVER \xB7 SPLIT";
    case "severed":
      return "PROJECT COVER \xB7 SEVERED CHAIN";
    case "maiden":
      return "PROJECT COVER \xB7 MAIDEN VOYAGE";
  }
}
function sentenceBlock(text, x, y, width, fill, fontSize = 15) {
  const lines = wrapText(text, Math.max(120, Math.floor(width * 0.92)), fontSize, 3, true);
  return lines.map((line, i) => `  <text data-rbc-role="caption" x="${x}" y="${y + i * (fontSize + 5)}" fill="${fill}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${fontSize}" font-weight="600">${escapeXml(line)}</text>`).join("\n");
}
function paletteFor(structure, theme) {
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
      cut: "#f97316"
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
      cut: "#34d399"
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
      cut: theme.border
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
    cut: "#64748b"
  };
}
function renderVolume(arc, fullName, width, height, theme, id) {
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
      id
    );
  }
  const t0 = hist[0].week;
  const t1 = hist[hist.length - 1].week;
  const cMax = Math.max(arc.currentStars, ...cum, 1);
  const xAt = (t) => x0 + (t - t0) / Math.max(1, t1 - t0) * (x1 - x0);
  const yCum = (c) => yFloor - c / cMax * (yFloor - yTop);
  const pts = hist.map((w, i) => [xAt(w.week), yCum(cum[i] ?? cMax)]);
  const top = catmull(pts);
  const area = `${top} L ${x1.toFixed(2)},${yFloor.toFixed(2)} L ${x0.toFixed(2)},${yFloor.toFixed(2)} Z`;
  const byMonth = /* @__PURE__ */ new Map();
  for (const r of arc.releases) {
    const key = r.date.slice(0, 7);
    byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
  }
  const months = [];
  const start = new Date(t0 * 1e3);
  const end = new Date(t1 * 1e3);
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth() + 1;
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth() + 1;
  while (y < endY || y === endY && m <= endM) {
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
  const currentYear = new Date(t1 * 1e3).getUTCFullYear();
  const cumAt = (t) => {
    let val = cum[0] ?? arc.baselineStars;
    for (let i = 0; i < hist.length; i++) {
      if (hist[i].week <= t) val = cum[i];
      else break;
    }
    return val;
  };
  let cols = "";
  months.forEach((row, i) => {
    if (row.n <= 0) return;
    const cx = x0 + i * colW;
    const h = Math.max(8, row.n / maxM * colHMax);
    const [yy, mm] = row.key.split("-").map(Number);
    const mid = Date.UTC(yy, mm - 1, 15) / 1e3;
    const deckY = yCum(cumAt(mid));
    const fill = yy === currentYear ? pal.bright : pal.accent;
    const op = yy === currentYear ? 0.95 : 0.7;
    cols += `    <rect x="${cx.toFixed(2)}" y="${(deckY - h).toFixed(2)}" width="${Math.max(2.2, colW - 1).toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" opacity="${op}"/>
`;
  });
  let years = "";
  const y0 = new Date(t0 * 1e3).getUTCFullYear();
  const y1 = new Date(t1 * 1e3).getUTCFullYear();
  for (let yr = y0; yr <= y1; yr++) {
    const t = Date.UTC(yr, 0, 1) / 1e3;
    if (t < t0 || t > t1) continue;
    years += `  <text data-rbc-role="axis" x="${xAt(t).toFixed(1)}" y="${(bands.axisBaseline ?? yFloor + 20).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle">${yr}</text>
`;
  }
  let cap = "";
  let lookAt = "";
  if (arc.lastRelease) {
    const lt = Date.parse(`${arc.lastRelease.date}T00:00:00Z`) / 1e3;
    const lx = Math.min(x1, Math.max(x0, xAt(lt)));
    const ly = yCum(arc.currentStars);
    cap = `  <rect data-rbc-lookat="1" x="${(lx - 5).toFixed(1)}" y="${(ly - 14).toFixed(1)}" width="10" height="14" fill="${pal.cap}"/>
`;
    const label = `NOW \xB7 ${arc.lastRelease.tag} \xB7 ${formatCoverDate(arc.lastRelease.date)}`;
    const nearRight = lx > x0 + (x1 - x0) * 0.72;
    const labelX = nearRight ? Math.max(x0 + 4, lx - 12) : Math.min(x1 - 4, lx + 12);
    const anchor = nearRight ? "end" : "start";
    lookAt = `  <text data-rbc-role="axis" data-rbc-label="look-at" x="${labelX.toFixed(1)}" y="${Math.max(yTop + 14, ly - 18).toFixed(1)}" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="${anchor}">${escapeXml(label)}</text>
`;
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
function renderSplit(arc, fullName, width, height, theme, id) {
  const pal = paletteFor("split", theme);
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
  <text x="${padX}" y="160" fill="${pal.muted}" font-size="13">No release history yet \u2014 cannot draw the quiet field.</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}`,
      id
    );
  }
  const firstRelease = arc.releases[0] ?? last;
  const lastT = Date.parse(`${last.date}T00:00:00Z`) / 1e3;
  const t0 = hist.length ? hist[0].week : Date.parse(`${firstRelease.date}T00:00:00Z`) / 1e3;
  const t1 = hist.length ? hist[hist.length - 1].week : lastT + Math.max(7 * 86400, (arc.daysSinceLastRelease ?? 365) * 86400);
  const xAt = (t) => x0 + (t - t0) / Math.max(1, t1 - t0) * (x1 - x0);
  const splitX = xAt(Math.min(t1, Math.max(t0, lastT)));
  if (!hist.length) {
    const midX2 = (splitX + x1) / 2;
    const quietLabel2 = arc.daysSinceLastRelease !== void 0 ? `${arc.daysSinceLastRelease} DAYS \xB7 NO RELEASE` : "NO RELEASE";
    const titleSize2 = width === CARD_WIDTH_COVER_OG ? 36 : 26;
    const leftW = Math.max(8, splitX - x0);
    const firstTag = firstRelease.tag !== last.tag ? firstRelease : void 0;
    const shippedNote2 = firstTag ? `SHIPPED \xB7 ${firstTag.tag} \u2192 ${last.tag}` : "SHIPPED";
    const body2 = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("split")}${arc.transition ? " \xB7 TRANSITION" : ""}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize2}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-mass" x="${x0.toFixed(1)}" y="${yTop}" width="${leftW.toFixed(1)}" height="${(yBot - yTop).toFixed(1)}" fill="${pal.mass}" opacity="0.55"/>
  <rect class="rbc-field" x="${splitX.toFixed(1)}" y="110" width="${(x1 - splitX).toFixed(1)}" height="${(yBot - 90).toFixed(1)}" fill="${pal.field}"/>
  <line class="rbc-cut" x1="${splitX.toFixed(1)}" y1="110" x2="${splitX.toFixed(1)}" y2="${yBot + 20}" stroke="${pal.cut}" stroke-width="3"/>
  <text data-rbc-label="shipped" x="${(x0 + splitX) / 2}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.bright}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle" letter-spacing="2">${escapeXml(shippedNote2)}</text>
  <text data-rbc-label="quiet-field" x="${midX2.toFixed(1)}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="14" text-anchor="middle" letter-spacing="3">QUIET FIELD</text>
  <text x="${midX2.toFixed(1)}" y="${((yTop + yBot) / 2 + 24).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">${escapeXml(quietLabel2)}</text>
  <text data-rbc-lookat="1" data-rbc-label="turning-point" x="${splitX.toFixed(1)}" y="102" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">LAST RELEASE \xB7 ${escapeXml(last.tag)} \xB7 ${escapeXml(formatCoverDate(last.date))}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
    return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body2, id);
  }
  const pts = [];
  let c0 = cum[0] ?? arc.baselineStars;
  let c1 = c0;
  for (let i = 0; i < hist.length; i++) {
    if (hist[i].week > lastT) break;
    c1 = cum[i];
    pts.push([xAt(hist[i].week), 0]);
  }
  if (!pts.length) {
    pts.push([x0, 0], [splitX, 0]);
    c1 = c0;
  }
  const yAt = (c) => yBot - (c - c0) / Math.max(1e-6, c1 - c0) * (yBot - yTop);
  const leftPts = [];
  for (let i = 0; i < hist.length; i++) {
    if (hist[i].week > lastT) break;
    leftPts.push([xAt(hist[i].week), yAt(cum[i])]);
  }
  if (!leftPts.length) leftPts.push([x0, yBot], [splitX, yTop]);
  leftPts[leftPts.length - 1] = [splitX, yAt(c1)];
  const top = catmull(leftPts, Math.max(1, Math.floor(leftPts.length / 40)));
  const area = `${top} L ${splitX.toFixed(2)},${yBot.toFixed(2)} L ${x0.toFixed(2)},${yBot.toFixed(2)} Z`;
  let ticks = "";
  for (const r of arc.releases) {
    const rt = Date.parse(`${r.date}T00:00:00Z`) / 1e3;
    if (rt < t0 || rt > lastT) continue;
    const tx = xAt(rt);
    const tickEnd = bands.axisBaseline ?? yBot + 14;
    const isLast = r.tag === last.tag && r.date === last.date;
    ticks += `  <line data-rbc-role="axis" data-rbc-lineage="1"${isLast ? ' data-rbc-lookat="1"' : ""} x1="${tx.toFixed(1)}" y1="${yBot}" x2="${tx.toFixed(1)}" y2="${tickEnd.toFixed(1)}" stroke="${isLast ? pal.cap : pal.bright}" stroke-width="${isLast ? 3 : 2}"/>
`;
  }
  const midX = (splitX + x1) / 2;
  const leftMid = (x0 + splitX) / 2;
  const quietLabel = arc.daysSinceLastRelease !== void 0 ? `${arc.daysSinceLastRelease} DAYS \xB7 NO RELEASE` : "NO RELEASE";
  const titleSize = width >= 1100 ? 36 : 26;
  const first = arc.firstRelease ?? firstRelease;
  const shippedNote = first && first.tag !== last.tag ? `SHIPPED \xB7 ${first.tag} \u2192 ${last.tag}` : "SHIPPED";
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("split")}${arc.transition ? " \xB7 TRANSITION" : ""}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-field" x="${splitX.toFixed(1)}" y="110" width="${(x1 - splitX).toFixed(1)}" height="${(yBot - 90).toFixed(1)}" fill="${pal.field}"/>
  <line class="rbc-cut" x1="${splitX.toFixed(1)}" y1="110" x2="${splitX.toFixed(1)}" y2="${yBot + 20}" stroke="${pal.cut}" stroke-width="3"/>
  <path class="rbc-mass" d="${area}" fill="${pal.mass}" opacity="0.85"/>
  <path class="rbc-mass-stroke" d="${top}" fill="none" stroke="${pal.stroke}" stroke-width="3"/>
${ticks}  <text data-rbc-label="shipped" x="${leftMid.toFixed(1)}" y="${(yTop + 18).toFixed(1)}" fill="${pal.bright}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle" letter-spacing="2">${escapeXml(shippedNote)}</text>
  <text data-rbc-label="quiet-field" x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="14" text-anchor="middle" letter-spacing="3">QUIET FIELD</text>
  <text x="${midX.toFixed(1)}" y="${((yTop + yBot) / 2 + 24).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">${escapeXml(quietLabel)}</text>
  <text data-rbc-lookat="1" data-rbc-label="turning-point" x="${splitX.toFixed(1)}" y="102" fill="${pal.cap}" font-family="ui-monospace, Menlo, monospace" font-size="12" text-anchor="middle">LAST RELEASE \xB7 ${escapeXml(last.tag)} \xB7 ${escapeXml(formatCoverDate(last.date))}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}
function renderSevered(arc, fullName, width, height, theme, id) {
  const pal = paletteFor("severed", theme);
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
  const tFirst = Date.parse(`${releases[0].date}T00:00:00Z`) / 1e3;
  const tLast = Date.parse(`${releases[releases.length - 1].date}T00:00:00Z`) / 1e3;
  const dates = releases.map((r) => r.date);
  const xs = placeReleaseXs(dates, x0, x1, tFirst, tLast, BLOCK_W);
  const iA = releases.findIndex((r) => r.tag === gap.from.tag && r.date === gap.from.date);
  const iB = releases.findIndex((r) => r.tag === gap.to.tag && r.date === gap.to.date);
  const gapLeft = (xs[Math.max(0, iA)] ?? x0) + BLOCK_W;
  const gapRight = xs[Math.max(0, iB)] ?? x1;
  const cutW = Math.max(8, gapRight - gapLeft);
  const cutMid = (gapLeft + gapRight) / 2;
  const byYear = /* @__PURE__ */ new Map();
  for (const w of arc.history) {
    const year = new Date(w.week * 1e3).getUTCFullYear();
    byYear.set(year, (byYear.get(year) ?? 0) + w.total);
  }
  const peakYear = Math.max(1, ...byYear.values(), 1);
  const blockH = (date) => {
    const year = Number(date.slice(0, 4));
    const v = byYear.get(year);
    if (v === void 0) return 56;
    return 28 + v / peakYear * 90;
  };
  let blocks = "";
  releases.forEach((r, i) => {
    const bh = blockH(r.date);
    const y = chainY - bh / 2;
    blocks += `  <rect x="${(xs[i] ?? x0).toFixed(1)}" y="${y.toFixed(1)}" width="${BLOCK_W}" height="${bh.toFixed(1)}" rx="1" fill="${pal.stroke}" opacity="0.9"/>
`;
  });
  const titleSize = width >= 1100 ? 36 : 26;
  const last = releases[releases.length - 1];
  const axisFont = 11;
  const rowY = Math.min(chainY + 100, bands.axisBaseline ?? bands.plotBottom);
  const anns = [
    { x: gapLeft, y: rowY, text: `${gap.from.tag} \xB7 ${formatCoverDate(gap.from.date)}`, anchor: "end", fontSize: axisFont },
    { x: gapRight, y: rowY, text: `${gap.to.tag} \xB7 ${formatCoverDate(gap.to.date)}`, anchor: "start", fontSize: axisFont },
    { x: x1, y: rowY, text: `last ${last.tag} \xB7 ${formatCoverDate(last.date)}`, anchor: "end", fontSize: axisFont }
  ];
  const [yFrom, yTo, yLast] = staggerAnnotationYs(anns, {
    minBaseline: chainY + 92,
    maxBaseline: bands.captionTop - 4,
    lineGap: 20
  });
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("severed")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
  <rect class="rbc-gap" x="${gapLeft.toFixed(1)}" y="140" width="${cutW.toFixed(1)}" height="${chainY.toFixed(1)}" fill="${pal.field}"/>
  <text class="rbc-gap-label" x="${cutMid.toFixed(1)}" y="${(chainY - 10).toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="13" text-anchor="middle" letter-spacing="2">${gap.days}-DAY CUT</text>
  <text class="rbc-gap-label" x="${cutMid.toFixed(1)}" y="${(chainY + 12).toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="11" text-anchor="middle">NO RELEASE</text>
  <line class="rbc-cut" x1="${gapLeft.toFixed(1)}" y1="140" x2="${gapLeft.toFixed(1)}" y2="${chainY + 80}" stroke="${pal.cut}" stroke-width="2" stroke-dasharray="6 6"/>
  <line class="rbc-cut" x1="${gapRight.toFixed(1)}" y1="140" x2="${gapRight.toFixed(1)}" y2="${chainY + 80}" stroke="${pal.cut}" stroke-width="2" stroke-dasharray="6 6"/>
  <g class="rbc-chain">${blocks}  </g>
  <text data-rbc-role="axis" data-rbc-label="gap-from" x="${gapLeft.toFixed(1)}" y="${yFrom.toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="end">${escapeXml(anns[0].text)}</text>
  <text data-rbc-role="axis" data-rbc-label="gap-to" x="${gapRight.toFixed(1)}" y="${yTo.toFixed(1)}" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="start">${escapeXml(anns[1].text)}</text>
  <text data-rbc-role="axis" data-rbc-label="last-release" data-rbc-lookat="1" x="${x1}" y="${yLast.toFixed(1)}" fill="${pal.cut}" font-family="ui-monospace, Menlo, monospace" font-size="${axisFont}" text-anchor="end">${escapeXml(anns[2].text)}</text>
${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 14)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}
function renderMaiden(arc, fullName, width, height, theme, id) {
  const pal = paletteFor("maiden", theme);
  const bands = coverBottomBands(width, height, { axisLabels: false });
  const padX = bands.padX;
  const x0 = padX;
  const x1 = padX + (width - padX * 2) * 0.55;
  const yTop = height >= 600 ? 240 : Math.round(height * 0.386);
  const yBot = bands.plotBottom;
  const hist = arc.history;
  const cum = arc.cumulative;
  const titleSize = width >= 1100 ? 36 : 26;
  let path = "";
  if (hist.length >= 2 && cum.length >= 2) {
    const t0 = hist[0].week;
    const t1 = hist[hist.length - 1].week;
    const c0 = cum[0];
    const c1 = cum[cum.length - 1];
    const xAt = (t) => x0 + (t - t0) / Math.max(1, t1 - t0) * (x1 - x0);
    const yAt = (c) => yBot - (c - c0) / Math.max(1e-6, c1 - c0) * (yBot - yTop);
    const pts = hist.map((w, i) => [xAt(w.week), yAt(cum[i])]);
    const top = catmull(pts);
    const area = `${top} L ${x1.toFixed(2)},${yBot.toFixed(2)} L ${x0.toFixed(2)},${yBot.toFixed(2)} Z`;
    path = `  <path class="rbc-deck rbc-deck-fill" d="${area}" fill="${pal.mass}" opacity="0.35"/>
  <path class="rbc-deck rbc-deck-stroke" d="${top}" fill="none" stroke="${pal.stroke}" stroke-width="4" stroke-linecap="round"/>
`;
  } else {
    path = `  <path class="rbc-deck" d="M ${x0} ${yBot} L ${x1} ${yTop}" fill="none" stroke="${pal.stroke}" stroke-width="4" stroke-linecap="round"/>
`;
  }
  const body = `
  <text x="${padX}" y="40" fill="${pal.muted}" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="2">${structureLabel("maiden")}</text>
  <text x="${padX}" y="84" fill="${pal.title}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${titleSize}" font-weight="700">${escapeXml(fullName)}</text>
${path}${sentenceBlock(arc.sentence, padX, bands.captionBaseline, width - padX * 2, pal.title, 15)}
`;
  return shell(width, height, `  <rect width="${width}" height="${height}" fill="${pal.bg}"/>`, body, id);
}
function coverArcFromRepoData(data, now = /* @__PURE__ */ new Date()) {
  const releases = (data.coverReleases ?? []).map((r) => ({ tag: r.tag, date: r.date }));
  if (!releases.length && data.latestRelease) {
    const day = data.pushedAt ? data.pushedAt.slice(0, 10) : now.toISOString().slice(0, 10);
    releases.push({ tag: data.latestRelease, date: day });
  }
  const history = data.starHistory ?? [];
  const historyIncomplete = data.starHistoryStatus !== void 0 ? data.starHistoryStatus !== "ok" : history.length < 2;
  return buildCoverArc({
    history,
    releases,
    currentStars: data.stars,
    now,
    historyIncomplete
  });
}
function renderCoverCard(data, options = {}, now = /* @__PURE__ */ new Date()) {
  const opts = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors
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

// src/core/headline.ts
function isQuiet(w) {
  if (!w.commitWeeks) return false;
  const commits = w.commitWeeks.reduce((s, x) => s + x.total, 0);
  const releases = w.releasesCount ?? 0;
  const gained = w.starsGained ?? 0;
  return commits < 40 && releases <= 1 && gained < 50;
}
function pickWrappedHeadline(w, endStars) {
  if (!w) {
    return { kind: "fallback", text: "A year in the project", detail: `${formatNumber(endStars)} stars now` };
  }
  if (w.starsGainedComplete && w.starsAtYearStart !== void 0 && w.starsAtYearStart > 0 && w.starsGained !== void 0) {
    const mult = endStars / w.starsAtYearStart;
    if (mult >= 2) {
      const rounded = mult >= 10 ? Math.round(mult) : Math.round(mult * 10) / 10;
      return {
        kind: "stars_multiplier",
        text: `Stars grew ${rounded}\xD7 this year`,
        detail: `${formatNumber(w.starsAtYearStart)} \u2192 ${formatNumber(endStars)}`
      };
    }
  }
  if (w.firstReleaseThisYear) {
    return {
      kind: "first_release",
      text: "The year of the first release",
      detail: w.releasesCount && w.releasesCount > 1 ? `${w.releasesCount} releases shipped` : void 0
    };
  }
  const newcomers = w.newcomersCount ?? 0;
  const yearActive = newcomers + (w.returningCount ?? 0);
  if (w.contributorSplitReliable === true && w.newcomersCount !== void 0 && newcomers >= 2 && yearActive > 0 && newcomers / yearActive >= 0.5) {
    return {
      kind: "community_influx",
      text: "A year the community showed up",
      detail: `${newcomers} first-time \xB7 ${w.newcomersPercent ?? 0}% of contributors`
    };
  }
  if (w.starMilestone) {
    const label = w.starMilestone >= 1e3 ? formatNumber(w.starMilestone) : String(w.starMilestone);
    return {
      kind: "crossed_stars",
      text: `Crossed ${label} stars this year`,
      detail: w.starsGained !== void 0 ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " \xB7 partial history" : ""}` : `${formatNumber(endStars)} stars now`
    };
  }
  if (w.releasesCount !== void 0 && w.releasesCount >= 2) {
    return {
      kind: "shipped_releases",
      text: `Shipped ${w.releasesCount} releases this year`,
      detail: w.starsGained !== void 0 ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " \xB7 partial history" : ""}` : void 0
    };
  }
  if (isQuiet(w)) {
    return {
      kind: "quiet_maintenance",
      text: "A quiet maintenance year",
      detail: endStars > 0 ? `${formatNumber(endStars)} stars now` : void 0
    };
  }
  return {
    kind: "fallback",
    text: "A year in the project",
    detail: w.starsGained !== void 0 ? `+${formatNumber(w.starsGained)} stars${w.starsGainedComplete === false ? " \xB7 partial history" : ""}` : `${formatNumber(endStars)} stars now`
  };
}

// src/core/wrapped-render.ts
function resolveTitle(data, mode) {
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
var CARD_WIDTH_WRAPPED = 440;
var CARD_WIDTH_WRAPPED_OG = 1200;
var CARD_HEIGHT_WRAPPED_OG = 630;
function isWrappedLayout(layout) {
  return layout === "wrapped" || layout === "wrapped-og";
}
function shortHash2(input) {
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
  out += `<linearGradient id="${id}-bar" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.15"/><stop offset="100%" stop-color="${theme.accent}" stop-opacity="0.95"/></linearGradient>`;
  return out;
}
function backgroundLayers(theme, id, width, height, radius, hideBorder) {
  const fill = theme.background.length > 1 ? `url(#${id}-bg)` : theme.background[0];
  let out = `<rect width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  (theme.glows ?? []).forEach((_, i) => {
    out += `<rect width="${width}" height="${height}" rx="${radius}" fill="url(#${id}-glow${i})"/>`;
  });
  if (!hideBorder) {
    out += `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${theme.border}"/>`;
  }
  return out;
}
function bucketActivity(weeks, bars = 26) {
  if (!weeks.length) return [];
  if (weeks.length <= bars) return weeks.map((w) => Math.max(0, w.total));
  const out = [];
  for (let i = 0; i < bars; i++) {
    const a = Math.floor(i * weeks.length / bars);
    const b = Math.floor((i + 1) * weeks.length / bars);
    let sum = 0;
    for (let j = a; j < b; j++) sum += Math.max(0, weeks[j].total);
    out.push(sum);
  }
  return out;
}
function releaseBucketMarks(commitWeeks, releaseWeeks, bars) {
  if (!commitWeeks.length || !releaseWeeks.length) return [];
  const marks = /* @__PURE__ */ new Set();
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
    const bucket = n <= bars ? idx : Math.min(bars - 1, Math.floor(idx * bars / n));
    marks.add(bucket);
  }
  return [...marks].sort((a, b) => a - b);
}
function milestoneLabel(n) {
  return n >= 1e3 ? `${formatNumber(n)} stars` : `${n} stars`;
}
function densityFor(og, compact) {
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
      maxHeroLines: 3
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
      maxHeroLines: 2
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
    maxHeroLines: 3
  };
}
function rhythmMarkClearance(hasReleaseMarks, og, compact) {
  const base = og ? compact ? 18 : 22 : 18;
  if (!hasReleaseMarks) return base;
  const radius = compact ? 2.5 : og ? 4 : 3;
  return base + radius + 6;
}
function estimateWrappedContentBottom(data, options, now, og, compact) {
  const d = densityFor(og, compact);
  const wrapped = data.wrapped;
  const headline = pickWrappedHeadline(wrapped, data.stars);
  const { subtitle } = resolveTitle(data, options.titleMode ?? "canonical");
  const width = og ? CARD_WIDTH_WRAPPED_OG : CARD_WIDTH_WRAPPED;
  const INNER = width - d.pad * 2;
  let y = d.pad;
  y += og ? compact ? 22 : 28 : 22;
  y += og ? compact ? 28 : 36 : 28;
  if (subtitle) y += og ? compact ? 16 : 22 : 16;
  else y += d.afterTitle;
  const heroLines = wrapText(headline.text, INNER, d.hero, d.maxHeroLines);
  y += heroLines.length * (d.hero + d.heroGap) + d.afterHero;
  if (headline.detail) y += og ? compact ? 20 : 28 : 22;
  if (wrapped?.starMilestone && headline.kind !== "crossed_stars") y += og ? compact ? 18 : 26 : 20;
  const commitWeeks = wrapped?.commitWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const releaseWeeks = wrapped?.releaseWeeks ?? [];
    y += rhythmMarkClearance(releaseWeeks.length > 0, og, compact);
    y += d.chartH + (og ? compact ? 10 : 14 : 8);
    y += wrapped?.busiestWeek ? og ? compact ? 20 : 28 : 22 : og ? 6 : 6;
  }
  const tileCount = (wrapped?.releasesCount !== void 0 ? 1 : 0) + (wrapped?.issuesOpened !== void 0 ? 1 : 0) + (wrapped?.pullsOpened !== void 0 ? 1 : 0) + 1;
  const cols = Math.min(4, Math.max(1, tileCount));
  const rows = Math.ceil(tileCount / cols);
  y += rows * (d.tileH + (og ? compact ? 10 : 14 : 10)) + (og ? 4 : 4);
  if (wrapped?.contributorSplitReliable && wrapped.newcomersCount !== void 0) {
    y += og ? compact ? 40 : 58 : 44;
  }
  if (wrapped?.starsGainedComplete === false && wrapped.starsGained !== void 0) {
    y += og ? compact ? 16 : 22 : 16;
  }
  y += og ? compact ? 16 : 20 : 18;
  return y;
}
function renderWrappedCard(data, options = {}, now = /* @__PURE__ */ new Date()) {
  const layout = options.layout === "wrapped-og" ? "wrapped-og" : "wrapped";
  const og = layout === "wrapped-og";
  const opts = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors,
    layout
  };
  const theme = resolveTheme(opts.theme, opts.colors);
  const width = og ? CARD_WIDTH_WRAPPED_OG : CARD_WIDTH_WRAPPED;
  const compact = og && estimateWrappedContentBottom(data, opts, now, true, false) > CARD_HEIGHT_WRAPPED_OG - 16;
  const d = densityFor(og, compact);
  const PAD = d.pad;
  const INNER = width - PAD * 2;
  const wrapped = data.wrapped;
  const year = wrapped?.year ?? opts.year ?? now.getUTCFullYear();
  const id = `rbc-w-${shortHash2(`${data.fullName}|${theme.name}|${year}|${layout}|${compact ? "c" : "n"}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const { title, subtitle } = resolveTitle(data, opts.titleMode);
  const headline = pickWrappedHeadline(wrapped, data.stars);
  const parts = [];
  let y = PAD;
  parts.push(
    `<text x="${PAD}" y="${y + d.eye}" font-size="${d.eye}" font-weight="700" letter-spacing="1.6" fill="${theme.accent}">REPO WRAPPED</text>`
  );
  parts.push(
    `<text x="${width - PAD}" y="${y + d.eye}" font-size="${d.eye}" font-weight="700" text-anchor="end" fill="${theme.muted}">${year}</text>`
  );
  y += og ? compact ? 22 : 28 : 22;
  const titleText = truncate(title, INNER - (og ? 40 : 26), d.title, true);
  const iconSize = og ? compact ? 20 : 26 : 18;
  parts.push(icon(icons.repo, PAD, y + (og ? 2 : 2), iconSize, theme.icon));
  parts.push(
    `<text x="${PAD + iconSize + 8}" y="${y + d.title - 2}" font-size="${d.title}" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`
  );
  y += og ? compact ? 28 : 36 : 28;
  if (subtitle) {
    const subSize = og ? compact ? 12 : 14 : 11;
    parts.push(
      `<text x="${PAD + iconSize + 8}" y="${y + subSize}" font-size="${subSize}" fill="${theme.muted}">${escapeXml(truncate(subtitle, INNER - 40, subSize))}</text>`
    );
    y += og ? compact ? 16 : 22 : 16;
  } else {
    y += d.afterTitle;
  }
  const heroLines = wrapText(headline.text, INNER, d.hero, d.maxHeroLines);
  heroLines.forEach((line, i) => {
    parts.push(
      `<text x="${PAD}" y="${y + d.hero + i * (d.hero + d.heroGap)}" font-size="${d.hero}" font-weight="800" fill="${theme.text}">${escapeXml(line)}</text>`
    );
  });
  y += heroLines.length * (d.hero + d.heroGap) + d.afterHero;
  if (headline.detail) {
    parts.push(
      `<text x="${PAD}" y="${y + d.detail}" font-size="${d.detail}" fill="${theme.muted}">${escapeXml(truncate(headline.detail, INNER, d.detail))}</text>`
    );
    y += og ? compact ? 20 : 28 : 22;
  }
  if (wrapped?.starMilestone && headline.kind !== "crossed_stars") {
    const chip = `Crossed ${milestoneLabel(wrapped.starMilestone)}`;
    parts.push(
      `<text x="${PAD}" y="${y + d.body}" font-size="${d.body}" font-weight="600" fill="${theme.accent}">${escapeXml(chip)}</text>`
    );
    y += og ? compact ? 18 : 26 : 20;
  }
  const commitWeeks = wrapped?.commitWeeks ?? [];
  const releaseWeeks = wrapped?.releaseWeeks ?? [];
  if (commitWeeks.length >= 2) {
    const bars = bucketActivity(commitWeeks, d.barCount);
    const marks = new Set(releaseBucketMarks(commitWeeks, releaseWeeks, d.barCount));
    const max = Math.max(...bars, 1);
    parts.push(
      `<text data-testid="rhythm-title" x="${PAD}" y="${y + d.section}" font-size="${d.section}" font-weight="600" fill="${theme.muted}">ACTIVITY RHYTHM</text>`
    );
    if (releaseWeeks.length) {
      parts.push(
        `<text x="${width - PAD}" y="${y + d.section}" font-size="${d.small}" text-anchor="end" fill="${theme.muted}">\u25CF release</text>`
      );
    }
    y += rhythmMarkClearance(releaseWeeks.length > 0, og, compact);
    const gap = og ? compact ? 2 : 3 : 2;
    const barW = (INNER - gap * (bars.length - 1)) / bars.length;
    const markR = compact ? 2.5 : og ? 4 : 3;
    bars.forEach((v, i) => {
      const h = Math.max(2, v / max * d.chartH);
      const x = PAD + i * (barW + gap);
      const by = y + d.chartH - h;
      parts.push(
        `<rect x="${x.toFixed(2)}" y="${by.toFixed(2)}" width="${Math.max(1, barW).toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="url(#${id}-bar)"/>`
      );
      if (marks.has(i)) {
        const cx = x + barW / 2;
        parts.push(
          `<circle data-testid="release-mark" cx="${cx.toFixed(2)}" cy="${(y - markR - 2).toFixed(2)}" r="${markR}" fill="${theme.accent}"/>`
        );
      }
    });
    y += d.chartH + (og ? compact ? 10 : 14 : 8);
    if (wrapped?.busiestWeek) {
      const busy = `Busiest \xB7 ${wrapped.busiestWeek.label} \xB7 ${formatNumber(wrapped.busiestWeek.commits)} commits`;
      parts.push(
        `<text x="${PAD}" y="${y + d.body}" font-size="${d.body}" fill="${theme.muted}">${escapeXml(truncate(busy, INNER, d.body))}</text>`
      );
      y += og ? compact ? 20 : 28 : 22;
    } else {
      y += 6;
    }
  }
  const tiles = [];
  if (wrapped?.releasesCount !== void 0) tiles.push({ label: "Releases", value: formatNumber(wrapped.releasesCount) });
  if (wrapped?.issuesOpened !== void 0) tiles.push({ label: "Issues opened", value: formatNumber(wrapped.issuesOpened) });
  if (wrapped?.pullsOpened !== void 0) tiles.push({ label: "PRs opened", value: formatNumber(wrapped.pullsOpened) });
  if (wrapped?.starsGained !== void 0) {
    tiles.push({
      label: wrapped.starsGainedComplete === false ? "Stars gained*" : "Stars gained",
      value: `+${formatNumber(wrapped.starsGained)}`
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
      const ty = y + row * (d.tileH + (og ? compact ? 10 : 14 : 10));
      const valueSize = og ? compact ? 22 : 28 : 18;
      parts.push(
        `<rect x="${x}" y="${ty}" width="${tileW}" height="${d.tileH}" rx="10" fill="${theme.barTrack}" opacity="0.85"/>`
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + d.tileH * 0.45}" font-size="${valueSize}" font-weight="700" text-anchor="middle" fill="${theme.text}">${escapeXml(t.value)}</text>`
      );
      parts.push(
        `<text x="${x + tileW / 2}" y="${ty + d.tileH * 0.72}" font-size="${d.small}" text-anchor="middle" fill="${theme.muted}">${escapeXml(t.label)}</text>`
      );
    });
    const rows = Math.ceil(tiles.length / cols);
    y += rows * (d.tileH + (og ? compact ? 10 : 14 : 10)) + 4;
  }
  if (wrapped?.contributorSplitReliable && wrapped.newcomersCount !== void 0 && wrapped.returningCount !== void 0) {
    const neu = wrapped.newcomersCount;
    const ret = wrapped.returningCount;
    const pct2 = wrapped.newcomersPercent ?? (neu + ret ? Math.round(neu / (neu + ret) * 100) : 0);
    parts.push(
      `<text x="${PAD}" y="${y + d.section}" font-size="${d.section}" font-weight="600" fill="${theme.muted}">CONTRIBUTORS \xB7 ${year}</text>`
    );
    y += og ? compact ? 16 : 22 : 18;
    const line = `${neu} first-time (${pct2}%) \xB7 ${ret} returning`;
    parts.push(
      `<text x="${PAD}" y="${y + d.contrib}" font-size="${d.contrib}" font-weight="700" fill="${theme.text}">${escapeXml(line)}</text>`
    );
    y += og ? compact ? 24 : 36 : 26;
  }
  if (wrapped?.starsGainedComplete === false && wrapped.starsGained !== void 0) {
    parts.push(
      `<text x="${PAD}" y="${y + d.small}" font-size="${d.small}" fill="${theme.muted}">* Star growth from partial history (last ~52 weeks)</text>`
    );
    y += og ? compact ? 16 : 22 : 16;
  }
  parts.push(
    `<text x="${PAD}" y="${y + d.footer}" font-size="${d.footer}" fill="${theme.muted}">readme-badge-cards \xB7 project year story</text>`
  );
  y += og ? compact ? 16 : 20 : 18;
  const naturalBottom = y + PAD;
  const height = og ? CARD_HEIGHT_WRAPPED_OG : Math.max(naturalBottom - 8, 240);
  const needsClip = og && naturalBottom > CARD_HEIGHT_WRAPPED_OG + 1;
  const a11y = `${title} Repo Wrapped ${year}: ${headline.text}`;
  const body = needsClip ? [`<clipPath id="${id}-clip"><rect width="${width}" height="${height}"/></clipPath>`, `<g clip-path="url(#${id}-clip)">`, ...parts, `</g>`] : parts;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-t" font-family="${theme.fontFamily.replace(/"/g, "'")}">`,
    `<title id="${id}-t">${escapeXml(a11y)}</title>`,
    `<defs>${backgroundDefs(theme, id)}</defs>`,
    backgroundLayers(theme, id, width, height, radius, opts.hideBorder),
    ...body,
    `</svg>`
  ].join("\n");
}

// src/core/render.ts
var CARD_WIDTH_DEFAULT = 495;
var CARD_WIDTH_COMPACT = 380;
var CARD_WIDTH_WIDE = 600;
var CARD_WIDTH_HERO = 680;
var ACTIVE_GREEN = "#2da44e";
var RECENT_AMBER = "#d4a72c";
function sparklineUnavailableCopy(status) {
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
function cardWidthForLayout(layout) {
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
function shortHash3(input) {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = (h << 5) + h + input.charCodeAt(i) | 0;
  return (h >>> 0).toString(36);
}
function icon2(path, x, y, size, fill) {
  const scale = size / 16;
  return `<path transform="translate(${x} ${y}) scale(${scale})" fill="${fill}" d="${path}"/>`;
}
function backgroundDefs2(theme, id, sparklineFill = false) {
  let out = "";
  if (theme.background.length > 1) {
    const step = 100 / (theme.background.length - 1);
    const stops = theme.background.map((c, i) => `<stop offset="${Math.round(i * step)}%" stop-color="${c}"/>`).join("");
    out += `<linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient>`;
  }
  (theme.glows ?? []).forEach((g, i) => {
    out += `<radialGradient id="${id}-glow${i}" cx="${g.cx}" cy="${g.cy}" r="${g.r}"><stop offset="0%" stop-color="${g.color}" stop-opacity="${g.opacity}"/><stop offset="100%" stop-color="${g.color}" stop-opacity="0"/></radialGradient>`;
  });
  if (sparklineFill) {
    out += `<linearGradient id="${id}-spark" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.35"/><stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/></linearGradient>`;
  }
  return out;
}
function backgroundLayers2(theme, id, width, height, radius, hideBorder) {
  const fill = theme.background.length > 1 ? `url(#${id}-bg)` : theme.background[0];
  let out = `<rect width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
  (theme.glows ?? []).forEach((_, i) => {
    out += `<rect width="${width}" height="${height}" rx="${radius}" fill="url(#${id}-glow${i})"/>`;
  });
  if (!hideBorder) {
    out += `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${theme.border}"/>`;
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
function isSectionVisible(section, opts) {
  if (opts.hide.has(section)) return false;
  if (opts.show.has(section)) return true;
  if (opts.layout === "compact" && COMPACT_DEFAULT_HIDE.includes(section)) return false;
  if (opts.layout === "wide" && WIDE_DEFAULT_HIDE.includes(section)) return false;
  return true;
}
function resolveTitle2(data, mode) {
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
function buildSparklineSeries(history, currentStars) {
  if (!history.length) return [];
  let run2 = 0;
  const cumulative = history.map((w) => {
    run2 += Math.max(0, w.total);
    return run2;
  });
  const last = cumulative[cumulative.length - 1] ?? 0;
  if (last <= 0) return cumulative.map(() => Math.max(0, currentStars));
  const scale = currentStars > 0 ? currentStars / last : 1;
  return cumulative.map((v) => v * scale);
}
function recentStarsFromHistory(history, weeks = 4) {
  if (!history.length) return 0;
  return history.slice(-weeks).reduce((sum, w) => sum + Math.max(0, w.total), 0);
}
function sparklinePath(values, x, y, w, h) {
  if (values.length === 0) return { line: "", area: "" };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const px = x + (values.length === 1 ? w / 2 : i / (values.length - 1) * w);
    const py = y + h - (v - min) / span * h;
    return [px, py];
  });
  const line = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`).join(" ");
  const area = `M${pts[0][0].toFixed(2)} ${(y + h).toFixed(2)} ` + pts.map(([px, py]) => `L${px.toFixed(2)} ${py.toFixed(2)}`).join(" ") + ` L${pts[pts.length - 1][0].toFixed(2)} ${(y + h).toFixed(2)} Z`;
  return { line, area };
}
function avatarHue(login) {
  let h = 0;
  for (let i = 0; i < login.length; i++) h = h * 31 + login.charCodeAt(i) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}
function statRowGap(compact) {
  return compact ? 10 : 16;
}
function statRowFontSize(compact) {
  return compact ? 12 : 13;
}
function statItemWidth(label, compact) {
  return (compact ? 18 : 22) + estimateWidth(label, statRowFontSize(compact), true);
}
function statsRowWidth(labels, compact) {
  if (labels.length === 0) return 0;
  const gap = statRowGap(compact);
  return labels.reduce((sum, label, i) => sum + statItemWidth(label, compact) + (i > 0 ? gap : 0), 0);
}
function pushedDateBlockWidth(dateLabel) {
  return 16 + estimateWidth(dateLabel, 12);
}
function pushedDateFitsOnStatsRow(statLabels, dateLabel, innerWidth, compact) {
  if (!dateLabel || statLabels.length === 0) return true;
  const need = statsRowWidth(statLabels, compact) + statRowGap(compact) + pushedDateBlockWidth(dateLabel);
  return need <= innerWidth;
}
function renderCard(data, options = {}, now = /* @__PURE__ */ new Date()) {
  const opts = {
    ...DEFAULT_RENDER_OPTIONS,
    ...options,
    hide: options.hide ?? DEFAULT_RENDER_OPTIONS.hide,
    show: options.show ?? DEFAULT_RENDER_OPTIONS.show,
    colors: options.colors ?? DEFAULT_RENDER_OPTIONS.colors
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
  const id = `rbc-${shortHash3(`${data.fullName}|${theme.name}|${opts.layout}`)}`;
  const radius = Math.max(0, Math.min(40, opts.radius));
  const langsCount = Math.max(1, Math.min(6, Math.round(opts.langsCount)));
  const show = (s) => isSectionVisible(s, opts);
  const defsExtra = [];
  const parts = [];
  let y = PAD;
  const { title, subtitle } = resolveTitle2(data, opts.titleMode);
  const titleX = PAD + (compact ? 22 : hero ? 32 : 28);
  const titleText = truncate(title, width - PAD - titleX, titleSize, true);
  parts.push(icon2(icons.repo, PAD, y + (hero ? 2 : 1), compact ? 16 : hero ? 24 : 20, theme.icon));
  parts.push(
    `<text x="${titleX}" y="${y + (compact ? 13 : hero ? 20 : 16)}" font-size="${titleSize}" font-weight="700" fill="${theme.title}">${escapeXml(titleText)}</text>`
  );
  y += (compact ? 16 : hero ? 26 : 20) + (subtitle ? 4 : hero ? 12 : 10);
  if (subtitle) {
    parts.push(
      `<text x="${titleX}" y="${y + 11}" font-size="11" fill="${theme.muted}">${escapeXml(truncate(subtitle, width - PAD - titleX, 11))}</text>`
    );
    y += 14 + 8;
  }
  const description = data.description?.trim();
  if (show("description") && description) {
    const maxLines = compact ? 1 : hero ? 3 : 2;
    const lines = wrapText(description, INNER_WIDTH, bodySize, maxLines);
    lines.forEach((line, i) => {
      parts.push(`<text x="${PAD}" y="${y + bodySize + i * (bodySize + 6)}" font-size="${bodySize}" fill="${theme.text}">${escapeXml(line)}</text>`);
    });
    y += lines.length * (bodySize + 6) + (hero ? 14 : 10);
  }
  const stats = [];
  if (show("stars")) stats.push({ icon: icons.star, label: formatCountLabel(data.stars, "star", "stars") });
  if (show("forks")) stats.push({ icon: icons.fork, label: formatCountLabel(data.forks, "fork", "forks") });
  if (show("issues") && data.openIssues !== void 0) {
    stats.push({ icon: icons.issue, label: formatCountLabel(data.openIssues, "issue", "issues") });
  }
  if (show("prs") && data.openPulls !== void 0) {
    stats.push({ icon: icons.pr, label: formatCountLabel(data.openPulls, "PR", "PRs") });
  }
  const pushedDate = show("activity") ? formatUtcDate(data.pushedAt) : void 0;
  if (stats.length > 0 || pushedDate) {
    const gap = statRowGap(compact);
    const statSize = statRowFontSize(compact);
    const dateLabel = pushedDate ? compact ? pushedDate : `Pushed ${pushedDate}` : void 0;
    const dateOnOwnRow = Boolean(
      dateLabel && !pushedDateFitsOnStatsRow(stats.map((s) => s.label), dateLabel, INNER_WIDTH, compact)
    );
    let x = PAD;
    stats.forEach((s, i) => {
      parts.push(icon2(s.icon, x, y, compact ? 14 : 16, theme.icon));
      parts.push(
        `<text data-testid="stat-${i}" x="${x + (compact ? 18 : 22)}" y="${y + 12.5}" font-size="${statSize}" font-weight="600" fill="${theme.text}">${escapeXml(s.label)}</text>`
      );
      x += statItemWidth(s.label, compact) + gap;
    });
    if (dateLabel && !dateOnOwnRow) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      const w = estimateWidth(dateLabel, 12);
      parts.push(`<circle data-testid="pushed-dot" cx="${width - PAD - w - 12}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text data-testid="pushed-date" data-wrapped="false" x="${width - PAD}" y="${y + 12.5}" font-size="12" text-anchor="end" fill="${theme.muted}">${escapeXml(dateLabel)}</text>`
      );
    }
    y += 16 + (hero ? 16 : 12);
    if (dateLabel && dateOnOwnRow) {
      const days = daysSince(data.pushedAt, now) ?? Infinity;
      const dot = days <= 30 ? ACTIVE_GREEN : days <= 180 ? RECENT_AMBER : theme.muted;
      parts.push(`<circle data-testid="pushed-dot" cx="${PAD + 4}" cy="${y + 8}" r="4" fill="${dot}"/>`);
      parts.push(
        `<text data-testid="pushed-date" data-wrapped="true" x="${PAD + 16}" y="${y + 12.5}" font-size="12" fill="${theme.muted}">${escapeXml(dateLabel)}</text>`
      );
      y += 16 + (hero ? 10 : 8);
    }
  }
  const chips = [];
  if (show("license") && data.license) chips.push({ icon: icons.law, label: data.license });
  if (show("release") && data.latestRelease) chips.push({ icon: icons.tag, label: data.latestRelease });
  if (chips.length) {
    let x = PAD;
    for (const c of chips) {
      parts.push(icon2(c.icon, x, y, 14, theme.icon));
      parts.push(
        `<text x="${x + 18}" y="${y + 11}" font-size="12" fill="${theme.muted}">${escapeXml(c.label)}</text>`
      );
      x += 18 + estimateWidth(c.label, 12) + 16;
    }
    y += 14 + (hero ? 14 : 10);
  }
  const history = data.starHistory ?? [];
  if (show("sparkline")) {
    const chartH = compact ? 28 : hero ? 56 : layout === "wide" ? 42 : 36;
    if (history.length >= 2) {
      const series = buildSparklineSeries(history, data.stars);
      const recent = recentStarsFromHistory(history, 4);
      const label = recent > 0 ? `+${formatNumber(recent)} stars \xB7 last ~4 weeks` : "Star growth";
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
        `<rect x="${PAD}" y="${y}" width="${INNER_WIDTH}" height="${chartH}" rx="6" fill="none" stroke="${theme.border}" stroke-dasharray="4 3" opacity="0.7"/>`
      );
      parts.push(
        `<text x="${PAD + INNER_WIDTH / 2}" y="${y + chartH / 2 + 4}" font-size="11" text-anchor="middle" fill="${theme.muted}">${escapeXml(copy.detail)}</text>`
      );
      y += chartH + (hero ? 16 : 12);
    }
  }
  if (show("languages")) {
    const { shown, otherPercent } = pickLanguages(data.languages, langsCount);
    if (shown.length > 0) {
      const slices = [...shown];
      if (otherPercent > 0) slices.push({ name: "Other", percent: otherPercent, color: OTHER_LANGUAGE_COLOR });
      const barH = compact ? 6 : hero ? 10 : 8;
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
          `<text x="${lx + 12}" y="${rowY + 11}" font-size="11" fill="${theme.muted}">${escapeXml(label)}</text>`
        );
        lx += w;
      }
      y = rowY + 12 + (hero ? 14 : 10);
    }
  }
  const contributors = (data.contributors ?? []).slice(0, Math.max(1, Math.min(12, opts.contributorsCount)));
  if (show("contributors") && contributors.length > 0) {
    parts.push(`<text x="${PAD}" y="${y + 11}" font-size="11" fill="${theme.muted}">Contributors</text>`);
    y += 16;
    const size = hero ? 26 : 22;
    contributors.forEach((c, i) => {
      const cx = PAD + i * (size - 4);
      const clip = `${id}-av${i}`;
      parts.push(`<clipPath id="${clip}"><circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}"/></clipPath>`);
      if (c.avatarUrl && c.avatarUrl.startsWith("data:")) {
        const href = escapeXml(c.avatarUrl);
        parts.push(
          `<image href="${href}" xlink:href="${href}" x="${cx}" y="${y}" width="${size}" height="${size}" clip-path="url(#${clip})" preserveAspectRatio="xMidYMid slice"/>`
        );
      } else {
        const initial = (c.login[0] ?? "?").toUpperCase();
        parts.push(`<circle cx="${cx + size / 2}" cy="${y + size / 2}" r="${size / 2}" fill="${avatarHue(c.login)}"/>`);
        parts.push(
          `<text x="${cx + size / 2}" y="${y + size / 2 + 4}" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">${escapeXml(initial)}</text>`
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
    `<defs>${backgroundDefs2(theme, id, sparkDef)}</defs>`,
    backgroundLayers2(theme, id, width, height, radius, opts.hideBorder),
    ...parts,
    `</svg>`
  ].join("\n");
}

// src/core/year.ts
var DAY_SECS = 86400;
function yearOfWeek(weekUnix) {
  return new Date(weekUnix * 1e3).getUTCFullYear();
}
function weekBelongsToYear(weekUnix, year) {
  return Number.isFinite(weekUnix) && yearOfWeek(weekUnix) === year;
}
function filterWeeksForYear(weeks, year) {
  return weeks.filter((w) => weekBelongsToYear(w.week, year));
}
function firstSundayOfYear(year) {
  const jan1 = Date.UTC(year, 0, 1);
  const dow = new Date(jan1).getUTCDay();
  const addDays = dow === 0 ? 0 : 7 - dow;
  return jan1 / 1e3 + addDays * DAY_SECS;
}
function summariseStarsForYear(history, year, currentStars) {
  const inYear = filterWeeksForYear(history, year);
  if (!inYear.length) return {};
  const gained = inYear.reduce((sum, w) => sum + Math.max(0, w.total), 0);
  const oldest = Math.min(...history.map((w) => w.week));
  const first = firstSundayOfYear(year);
  const complete = oldest <= first;
  const result = {
    starsGained: gained,
    starsGainedComplete: complete
  };
  if (complete && Number.isFinite(currentStars) && currentStars >= gained) {
    result.starsAtYearStart = currentStars - gained;
  }
  return result;
}
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function weekLabel(weekUnix) {
  const start = new Date(weekUnix * 1e3);
  const end = new Date((weekUnix + 6 * DAY_SECS) * 1e3);
  const sm = MONTHS[start.getUTCMonth()];
  const em = MONTHS[end.getUTCMonth()];
  const sd = start.getUTCDate();
  const ed = end.getUTCDate();
  if (sm === em) return `${sm} ${sd}\u2013${ed}`;
  return `${sm} ${sd} \u2013 ${em} ${ed}`;
}
function pickBusiestWeek(weeks, year) {
  const inYear = filterWeeksForYear(weeks, year);
  if (!inYear.length) return void 0;
  let best = inYear[0];
  for (const w of inYear) {
    if (w.total > best.total) best = w;
  }
  if (best.total <= 0) return void 0;
  return { week: best.week, commits: best.total, label: weekLabel(best.week) };
}
function isNewcomerContributor(inYearCommits, lifetimeTotal) {
  if (inYearCommits <= 0) return "unknown";
  if (lifetimeTotal === void 0 || !Number.isFinite(lifetimeTotal)) return "unknown";
  if (lifetimeTotal <= inYearCommits + 2) return true;
  return false;
}
function analyseContributorsForYear(rows, year, limit) {
  let reliable = true;
  const scored = rows.map((row) => {
    let inYear = 0;
    for (const wk of row.weeks) {
      const c = Math.max(0, wk.c);
      if (c && weekBelongsToYear(wk.w, year)) inYear += c;
    }
    const verdict = isNewcomerContributor(inYear, row.total);
    if (verdict === "unknown" && inYear > 0) reliable = false;
    return {
      login: row.login,
      avatarUrl: row.avatarUrl,
      contributions: inYear,
      isNewcomer: verdict === true,
      known: verdict !== "unknown"
    };
  }).filter((c) => c.contributions > 0);
  if (scored.some((c) => !c.known)) reliable = false;
  const known = scored.filter((c) => c.known);
  const newcomers = known.filter((c) => c.isNewcomer).length;
  const returning = known.filter((c) => !c.isNewcomer).length;
  const ranked = [...scored].sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login)).slice(0, Math.max(1, limit)).map(({ login, avatarUrl, contributions }) => ({ login, avatarUrl, contributions }));
  const denom = newcomers + returning;
  return {
    ranked,
    newcomers: reliable ? newcomers : 0,
    returning: reliable ? returning : 0,
    newcomersPercent: reliable && denom ? Math.round(newcomers / denom * 100) : 0,
    reliable: reliable && denom > 0
  };
}
function clampYear(year, nowYear = (/* @__PURE__ */ new Date()).getUTCFullYear()) {
  const y = Math.round(year);
  return Math.min(nowYear + 1, Math.max(2008, y));
}
function sundayOf(unixSeconds) {
  const d = new Date(unixSeconds * 1e3);
  const dow = d.getUTCDay();
  return Math.floor(unixSeconds / DAY_SECS) * DAY_SECS - dow * DAY_SECS;
}
var STAR_MILESTONES = [100, 500, 1e3, 5e3, 1e4, 25e3, 5e4, 1e5];
function crossedStarMilestone(startStars, endStars) {
  if (startStars === void 0 || !Number.isFinite(startStars) || !Number.isFinite(endStars)) return void 0;
  let hit;
  for (const m of STAR_MILESTONES) {
    if (startStars < m && endStars >= m) hit = m;
  }
  return hit;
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
var MAX_HISTORY_PAGES = 2;
var COVER_HISTORY_PAGES_MAX = 12;
var COVER_HISTORY_WEEKS_MAX = 360;
var COVER_HISTORY_TIMEOUT_MS = 8500;
var COVER_TOTAL_BUDGET_MS = 9500;
var HISTORY_PER_PAGE_MAX = 30;
var HISTORY_TIMEOUT_MS = 4e3;
var DEFAULT_TIMEOUT_MS = 1e4;
var WRAPPED_ACTION_BUDGET_MS = 25e3;
var STATS_RETRY_BUDGET_MS = 2200;
var STATS_RETRY_ACTION_BUDGET_MS = 8e3;
function languagesToShares(bytes) {
  const entries = Object.entries(bytes).filter(([, n]) => Number.isFinite(n) && n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return [];
  return entries.map(([name, n]) => ({ name, percent: n / total * 100 })).sort((a, b) => b.percent - a.percent);
}
function normaliseStarHistory(weeks, maxWeeks) {
  const clean = weeks.filter((w) => w && Number.isFinite(w.week) && Number.isFinite(w.total)).map((w) => ({ week: w.week, total: Math.max(0, w.total) }));
  return clean.slice(0, maxWeeks).reverse();
}
function historyPagePlan(weeks) {
  const w = Math.max(1, Math.min(52, Math.round(weeks)));
  const perPage = Math.min(HISTORY_PER_PAGE_MAX, w);
  const pages = Math.min(MAX_HISTORY_PAGES, Math.ceil(w / perPage));
  return { weeks: w, perPage, pages };
}
function coverHistoryPagePlan(weeks) {
  const w = Math.max(1, Math.min(COVER_HISTORY_WEEKS_MAX, Math.round(weeks)));
  const perPage = HISTORY_PER_PAGE_MAX;
  const pages = Math.min(COVER_HISTORY_PAGES_MAX, Math.ceil(w / perPage));
  return { weeks: w, perPage, pages };
}
function describeRateLimit(resetAt) {
  if (!resetAt) return "GitHub API rate limit exceeded. Try again later.";
  const minutes = Math.max(1, Math.ceil((resetAt * 1e3 - Date.now()) / 6e4));
  return `GitHub API rate limit exceeded. Resets in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}
function authHeaders(opts, apiVersion) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "readme-badge-cards",
    "X-GitHub-Api-Version": apiVersion
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return headers;
}
function remainingDeadlineMs(opts) {
  if (opts.deadlineMs === void 0) return void 0;
  return opts.deadlineMs - Date.now();
}
function requestTimeoutMs(opts, fallback = DEFAULT_TIMEOUT_MS) {
  const left = remainingDeadlineMs(opts);
  if (left === void 0) return fallback;
  return Math.max(0, Math.min(fallback, left));
}
function statsSleepBudget(opts) {
  return opts.statsRetryBudgetMs ?? STATS_RETRY_BUDGET_MS;
}
function isActionStatsBudget(opts) {
  return statsSleepBudget(opts) >= STATS_RETRY_ACTION_BUDGET_MS;
}
function statsRetryDelays(opts) {
  return isActionStatsBudget(opts) ? STATS_RETRY_ACTION_DELAYS_MS : STATS_RETRY_DELAYS_MS;
}
async function getJson(url, opts, apiVersion = "2022-11-28", timeoutMs) {
  const doFetch = opts.fetch ?? fetch;
  const headers = authHeaders(opts, apiVersion);
  const ms = requestTimeoutMs(opts, timeoutMs ?? opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (ms < 80) {
    throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  }
  let res;
  try {
    res = await doFetch(url, { headers, signal: AbortSignal.timeout(ms), redirect: "follow" });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }
  if (res.ok) {
    try {
      return { data: await res.json(), url: res.url || url };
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
async function softOptional(promise, fallback) {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}
async function fetchStarHistoryResult(path, weeks, opts = {}) {
  const plan = weeks > 52 || opts.include?.cover ? coverHistoryPagePlan(weeks) : historyPagePlan(weeks);
  const left = remainingDeadlineMs(opts);
  const budget = Math.min(opts.historyTimeoutMs ?? HISTORY_TIMEOUT_MS, left ?? Infinity);
  const started = Date.now();
  const all = [];
  let abortedForTime = false;
  for (let page = 1; page <= plan.pages; page++) {
    const remaining = budget - (Date.now() - started);
    if (remaining <= 80) {
      abortedForTime = true;
      break;
    }
    try {
      const { data } = await getJson(
        `${path}/stargazers/history?per_page=${plan.perPage}&page=${page}`,
        opts,
        "2026-03-10",
        Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, remaining)
      );
      if (!Array.isArray(data) || data.length === 0) break;
      all.push(...data);
      if (data.length < plan.perPage) break;
    } catch (err) {
      if (all.length > 0) {
        abortedForTime = true;
        break;
      }
      throw err;
    }
  }
  const history = normaliseStarHistory(all, plan.weeks);
  if (history.length < 2 && (abortedForTime || all.length === 0)) {
    if (abortedForTime) throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  }
  return { weeks: history, truncated: abortedForTime };
}
async function fetchOpenCounts(owner, name, opts = {}) {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const doFetch = opts.fetch ?? fetch;
  const headers = {
    ...authHeaders(opts, "2022-11-28"),
    "Content-Type": "application/json",
    Accept: "application/json"
  };
  const body = JSON.stringify({
    query: "query($o:String!,$n:String!){repository(owner:$o,name:$n){issues(states:OPEN){totalCount} pullRequests(states:OPEN){totalCount}}}",
    variables: { o: owner, n: name }
  });
  const gqlTimeout = requestTimeoutMs(opts, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (gqlTimeout < 80) throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  let res;
  try {
    res = await doFetch(`${base}/graphql`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(gqlTimeout)
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }
  if (!res.ok) {
    if (res.status === 401) throw new GitHubError("unauthorized", "The configured GitHub token was rejected (401).", 401);
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) || void 0;
      throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
    }
    throw new GitHubError("unknown", `GitHub GraphQL returned HTTP ${res.status}.`, res.status);
  }
  const json = await res.json();
  const repo = json.data?.repository;
  if (!repo) throw new GitHubError("unknown", "GitHub GraphQL returned no repository counts.");
  return {
    openIssues: Math.max(0, repo.issues?.totalCount ?? 0),
    openPulls: Math.max(0, repo.pullRequests?.totalCount ?? 0)
  };
}
var STATS_RETRY_DELAYS_MS = [350, 700, 1200];
var STATS_RETRY_ACTION_DELAYS_MS = [1e3, 2e3, 2500, 2500];
async function sleep(ms, opts) {
  if (ms <= 0) return;
  if (opts.sleep) {
    await opts.sleep(ms);
    return;
  }
  await new Promise((r) => setTimeout(r, ms));
}
function remainingMs(opts, startedAt, spentSleep = 0) {
  if (opts.deadlineMs !== void 0) return opts.deadlineMs - Date.now();
  return statsSleepBudget(opts) - spentSleep - (Date.now() - startedAt);
}
async function fetchStatsJson(url, opts = {}, sleepLedger) {
  const doFetch = opts.fetch ?? fetch;
  const headers = authHeaders(opts, "2022-11-28");
  const started = Date.now();
  const ledger = sleepLedger ?? { spent: 0 };
  const delays = statsRetryDelays(opts);
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const left = remainingMs(opts, started, ledger.spent);
    if (left < 80) return null;
    const reqTimeout = Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, Math.max(80, left));
    let res;
    try {
      res = await doFetch(url, { headers, signal: AbortSignal.timeout(reqTimeout), redirect: "follow" });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
    }
    if (res.status === 202) {
      if (attempt >= delays.length) return null;
      const want = delays[attempt];
      const room = Math.min(want, remainingMs(opts, started, ledger.spent) - 50, statsSleepBudget(opts) - ledger.spent);
      if (room < 50) return null;
      ledger.spent += room;
      await sleep(room, opts);
      continue;
    }
    if (!res.ok) {
      const remaining = res.headers.get("x-ratelimit-remaining");
      const reset = Number(res.headers.get("x-ratelimit-reset")) || void 0;
      if (res.status === 429 || res.status === 403 && (remaining === "0" || res.headers.has("retry-after"))) {
        throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
      }
      if (res.status === 404) return null;
      throw new GitHubError("unknown", `GitHub API returned HTTP ${res.status}.`, res.status);
    }
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return null;
}
async function fetchReleasesInYear(path, year, opts = {}) {
  let count = 0;
  const weekSet = /* @__PURE__ */ new Set();
  let page = 1;
  const maxPages = 5;
  let sawOlder = false;
  let shortPage = false;
  while (page <= maxPages) {
    const { data } = await getJson(
      `${path}/releases?per_page=30&page=${page}`,
      opts
    );
    if (!Array.isArray(data) || data.length === 0) {
      shortPage = true;
      break;
    }
    for (const rel of data) {
      if (rel.draft) continue;
      const stamp = rel.published_at || rel.created_at;
      if (!stamp) continue;
      const ts = Date.parse(stamp);
      if (Number.isNaN(ts)) continue;
      const y = new Date(ts).getUTCFullYear();
      if (y === year) {
        count += 1;
        const sun = sundayOf(Math.floor(ts / 1e3));
        if (weekBelongsToYear(sun, year)) weekSet.add(sun);
      }
      if (y < year) sawOlder = true;
    }
    if (data.length < 30) {
      shortPage = true;
      break;
    }
    if (sawOlder) break;
    page += 1;
  }
  return {
    count,
    weeks: [...weekSet].sort((a, b) => a - b),
    firstReleaseThisYear: count > 0 && !sawOlder && shortPage
  };
}
async function fetchOpenedCount(owner, name, year, kind, opts = {}) {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const q = `repo:${owner}/${name} type:${kind} created:${year}-01-01..${year}-12-31`;
  const { data } = await getJson(
    `${base}/search/issues?q=${encodeURIComponent(q)}&per_page=1`,
    opts
  );
  return Math.max(0, data.total_count ?? 0);
}
async function fetchCommitActivity(path, opts = {}, sleepLedger) {
  const data = await fetchStatsJson(`${path}/stats/commit_activity`, opts, sleepLedger);
  if (!Array.isArray(data)) return [];
  return data.filter((w) => w && Number.isFinite(w.week) && Number.isFinite(w.total)).map((w) => ({ week: w.week, total: Math.max(0, w.total) }));
}
async function fetchYearContributors(path, year, limit, opts = {}, sleepLedger) {
  const data = await fetchStatsJson(`${path}/stats/contributors`, opts, sleepLedger);
  if (!Array.isArray(data)) return null;
  const rows = data.filter((row) => row?.author?.login && row.author.type !== "Bot").map((row) => ({
    login: row.author.login,
    avatarUrl: row.author.avatar_url ?? void 0,
    total: Number.isFinite(row.total) ? Math.max(0, row.total) : void 0,
    weeks: (row.weeks ?? []).filter((w) => w && Number.isFinite(w.w)).map((w) => ({ w: w.w, c: Math.max(0, w.c ?? 0) }))
  }));
  return analyseContributorsForYear(rows, year, limit);
}
async function fetchWrappedYearData(path, owner, name, year, currentStars, starHistory, opts = {}) {
  const y = clampYear(year);
  const contribN = Math.max(1, Math.min(12, Math.round(opts.contributorsCount ?? 5)));
  const sleepLedger = isActionStatsBudget(opts) ? void 0 : { spent: 0 };
  const releasesP = softOptional(fetchReleasesInYear(path, y, opts), null);
  const issuesP = softOptional(fetchOpenedCount(owner, name, y, "issue", opts), void 0);
  const pullsP = softOptional(fetchOpenedCount(owner, name, y, "pr", opts), void 0);
  const activityP = softOptional(fetchCommitActivity(path, opts, sleepLedger), []);
  const yearContribP = softOptional(fetchYearContributors(path, y, contribN, opts, sleepLedger), null);
  const [releases, issuesOpened, pullsOpened, commitActivity, contribBreak] = await Promise.all([
    releasesP,
    issuesP,
    pullsP,
    activityP,
    yearContribP
  ]);
  const starSummary = summariseStarsForYear(starHistory, y, currentStars);
  const commitWeeks = filterWeeksForYear(commitActivity, y);
  const busiestWeek = pickBusiestWeek(commitActivity, y);
  const starMilestone = crossedStarMilestone(starSummary.starsAtYearStart, currentStars);
  const wrapped = { year: y, ...starSummary };
  if (releases) {
    wrapped.releasesCount = releases.count;
    if (releases.firstReleaseThisYear) wrapped.firstReleaseThisYear = true;
    if (releases.weeks.length) wrapped.releaseWeeks = releases.weeks;
  }
  if (issuesOpened !== void 0) wrapped.issuesOpened = issuesOpened;
  if (pullsOpened !== void 0) wrapped.pullsOpened = pullsOpened;
  if (commitWeeks.length) wrapped.commitWeeks = commitWeeks;
  if (busiestWeek) wrapped.busiestWeek = busiestWeek;
  if (contribBreak?.reliable) {
    wrapped.contributorSplitReliable = true;
    wrapped.newcomersCount = contribBreak.newcomers;
    wrapped.returningCount = contribBreak.returning;
    wrapped.newcomersPercent = contribBreak.newcomersPercent;
    if (contribBreak.ranked.length) wrapped.topContributors = contribBreak.ranked;
  } else if (contribBreak) {
    wrapped.contributorSplitReliable = false;
  }
  if (starMilestone !== void 0) wrapped.starMilestone = starMilestone;
  return wrapped;
}
var AVATAR_FETCH_TIMEOUT_MS = 1500;
var AVATAR_MAX_BYTES = 48e3;
async function embedAvatarDataUri(url, opts = {}) {
  if (!url) return void 0;
  if (url.startsWith("data:")) return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has("s")) u.searchParams.set("s", "64");
    const doFetch = opts.fetch ?? fetch;
    const left = remainingDeadlineMs(opts);
    const ms = Math.min(AVATAR_FETCH_TIMEOUT_MS, left ?? AVATAR_FETCH_TIMEOUT_MS, opts.timeoutMs ?? AVATAR_FETCH_TIMEOUT_MS);
    if (ms < 80) return void 0;
    const res = await doFetch(u.toString(), {
      headers: { Accept: "image/*" },
      signal: AbortSignal.timeout(ms),
      redirect: "follow"
    });
    if (!res.ok) return void 0;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > AVATAR_MAX_BYTES) return void 0;
    const ctype = (res.headers.get("content-type") ?? "image/png").split(";")[0].trim().toLowerCase();
    if (!ctype.startsWith("image/")) return void 0;
    return `data:${ctype};base64,${buf.toString("base64")}`;
  } catch {
    return void 0;
  }
}
async function embedContributorAvatars(contributors, opts) {
  if (contributors.length === 0) return contributors;
  return Promise.all(
    contributors.map(async (c) => ({
      login: c.login,
      contributions: c.contributions,
      avatarUrl: await embedAvatarDataUri(c.avatarUrl, opts)
    }))
  );
}
function starHistoryStatusFromError(err) {
  if (err instanceof GitHubError) {
    if (err.kind === "rate_limited") return "rate_limited";
    if (err.kind === "network") return "timeout";
  }
  return "unavailable";
}
async function loadStarHistory(path, weeks, opts) {
  try {
    const { weeks: data, truncated } = await fetchStarHistoryResult(path, weeks, opts);
    if (truncated) return { weeks: data, status: "timeout" };
    return { weeks: data, status: data.length >= 2 ? "ok" : "empty" };
  } catch (err) {
    return { weeks: [], status: starHistoryStatusFromError(err) };
  }
}
async function fetchCoverReleases(path, opts = {}, maxPages = 5) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const left = remainingDeadlineMs(opts);
    if (left !== void 0 && left < 80) break;
    const { data } = await getJson(
      `${path}/releases?per_page=100&page=${page}`,
      opts,
      "2022-11-28",
      requestTimeoutMs(opts, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    );
    if (!Array.isArray(data) || data.length === 0) break;
    for (const r of data) {
      if (!r || r.draft) continue;
      const tag = (r.tag_name ?? "").trim();
      const iso = r.published_at || r.created_at;
      if (!tag || !iso) continue;
      const day = new Date(iso).toISOString().slice(0, 10);
      out.push({ tag, date: day });
    }
    if (data.length < 100) break;
  }
  out.reverse();
  const seen = /* @__PURE__ */ new Set();
  const unique = [];
  for (const r of out) {
    const key = `${r.tag}@${r.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique;
}
async function fetchRepoData(repo, opts = {}) {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const [reqOwner, reqName] = repo.split("/");
  const requestedPath = `${base}/repos/${encodeURIComponent(reqOwner)}/${encodeURIComponent(reqName)}`;
  const wantWrapped = opts.include?.wrapped === true;
  const wantCover = opts.include?.cover === true;
  const weeks = Math.max(
    1,
    Math.min(
      wantCover ? COVER_HISTORY_WEEKS_MAX : 52,
      Math.round(opts.sparklineWeeks ?? (wantCover ? COVER_HISTORY_WEEKS_MAX : wantWrapped ? 52 : 26))
    )
  );
  const contribN = Math.max(1, Math.min(12, Math.round(opts.contributorsCount ?? 5)));
  const year = clampYear(opts.year ?? (/* @__PURE__ */ new Date()).getUTCFullYear());
  const include = {
    languages: opts.include?.languages !== false && !wantCover,
    history: opts.include?.history !== false || wantWrapped || wantCover,
    contributors: opts.include?.contributors !== false && !wantCover,
    release: opts.include?.release !== false && !wantWrapped || wantCover,
    counts: opts.include?.counts !== false && !wantCover && !wantWrapped,
    wrapped: wantWrapped,
    cover: wantCover
  };
  const { data: info } = await getJson(requestedPath, opts);
  const canonical = info.full_name;
  const redirected = canonical.toLowerCase() !== repo.toLowerCase();
  const [owner, name] = canonical.split("/");
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const languagesP = include.languages ? softOptional(getJson(`${path}/languages`, opts).then((r) => r.data), {}) : Promise.resolve({});
  const historyOpts = (include.wrapped || include.cover) && opts.deadlineMs ? {
    ...opts,
    include: { ...opts.include, cover: include.cover },
    historyTimeoutMs: Math.max(
      500,
      Math.min(
        opts.historyTimeoutMs ?? (include.cover ? COVER_HISTORY_TIMEOUT_MS : HISTORY_TIMEOUT_MS),
        opts.deadlineMs - Date.now() - 2500
      )
    )
  } : { ...opts, include: { ...opts.include, cover: include.cover } };
  const historyP = include.history ? loadStarHistory(path, weeks, historyOpts) : Promise.resolve({ weeks: [], status: void 0 });
  const contributorsP = include.contributors && !include.wrapped ? softOptional(
    getJson(`${path}/contributors?per_page=${contribN}&anon=false`, opts).then(({ data }) => {
      if (!Array.isArray(data)) return [];
      return data.filter((c) => c && c.login && c.type !== "Bot").slice(0, contribN).map((c) => ({ login: c.login, avatarUrl: c.avatar_url }));
    }),
    []
  ) : Promise.resolve([]);
  const releaseP = include.release && !include.wrapped ? softOptional(
    getJson(`${path}/releases/latest`, opts).then(({ data }) => data.tag_name ?? null).catch((err) => {
      if (err instanceof GitHubError && err.kind === "not_found") return null;
      throw err;
    }),
    null
  ) : Promise.resolve(null);
  const countsP = include.counts && !include.wrapped ? softOptional(fetchOpenCounts(owner, name, opts), null) : Promise.resolve(null);
  const [languages, historyResult, contributors, latestRelease, counts] = await Promise.all([
    languagesP,
    historyP,
    contributorsP,
    releaseP,
    countsP
  ]);
  const starHistory = historyResult.weeks;
  const starHistoryStatus = historyResult.status;
  const coverReleases = include.cover ? await softOptional(fetchCoverReleases(path, historyOpts), []) : [];
  const wrapped = include.wrapped ? await softOptional(
    fetchWrappedYearData(path, owner, name, year, info.stargazers_count, starHistory, opts),
    { year }
  ) : void 0;
  const license = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : null;
  const embeddedContributors = include.contributors && !include.wrapped ? await embedContributorAvatars(contributors, opts) : contributors;
  return {
    fullName: canonical,
    requestedName: `${reqOwner}/${reqName}`,
    redirected,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    // Only GraphQL split counts — never label REST open_issues_count (issues+PRs) as “issues”.
    openIssues: counts ? counts.openIssues : void 0,
    openPulls: counts ? counts.openPulls : void 0,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at,
    license,
    latestRelease: latestRelease ?? (coverReleases.length ? coverReleases[coverReleases.length - 1].tag : null),
    contributors: embeddedContributors,
    starHistory,
    starHistoryStatus,
    wrapped,
    coverReleases: include.cover ? coverReleases : void 0
  };
}

// src/params.ts
var ParamError = class extends Error {
  name = "ParamError";
};
var REPO_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
var LAYOUTS = ["default", "compact", "hero", "wide", "wrapped", "wrapped-og", "cover", "cover-og"];
function getter(query) {
  if (query instanceof URLSearchParams) return (key) => query.get(key) ?? void 0;
  return (key) => {
    const v = query[key];
    return Array.isArray(v) ? v[0] : v;
  };
}
var truthy = (v) => v !== void 0 && ["1", "true", "yes", ""].includes(v.toLowerCase());
function parseSectionList(raw, label) {
  const out = /* @__PURE__ */ new Set();
  for (const part of (raw ?? "").split(",")) {
    const name = part.trim().toLowerCase();
    if (!name) continue;
    if (!ALL_SECTIONS.includes(name)) {
      throw new ParamError(`Unknown value \u201C${name.slice(0, 30)}\u201D in ${label}. Allowed: ${ALL_SECTIONS.join(", ")}.`);
    }
    out.add(name);
  }
  return out;
}
function parseRepo(input) {
  const repo = (input ?? "").trim();
  if (!repo) throw new ParamError("Missing required parameter \u201Crepo\u201D. Use ?repo=owner/name.");
  if (!REPO_PATTERN.test(repo)) throw new ParamError(`\u201C${repo.slice(0, 60)}\u201D is not a valid repository. Use the form owner/name.`);
  return repo;
}
function parseOptions(query) {
  const get = getter(query);
  const hide = parseSectionList(get("hide"), "hide");
  const show = parseSectionList(get("show"), "show");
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
  const titleRaw = (get("title_mode") ?? DEFAULT_RENDER_OPTIONS.titleMode).toLowerCase();
  if (!["canonical", "requested", "both"].includes(titleRaw)) {
    throw new ParamError(`\u201Ctitle_mode\u201D must be canonical, requested or both.`);
  }
  const layoutRaw = (get("layout") ?? DEFAULT_RENDER_OPTIONS.layout).toLowerCase();
  if (!LAYOUTS.includes(layoutRaw)) {
    throw new ParamError(`\u201Clayout\u201D must be ${LAYOUTS.join(", ")}.`);
  }
  const yearRaw = get("year");
  let year;
  if (yearRaw !== void 0 && yearRaw !== "") {
    const y = Number(yearRaw);
    if (!Number.isFinite(y)) throw new ParamError(`\u201Cyear\u201D must be a number.`);
    year = Math.min(2100, Math.max(2008, Math.round(y)));
  }
  return {
    theme: (get("theme") ?? DEFAULT_RENDER_OPTIONS.theme).toLowerCase().slice(0, 30),
    hide,
    show,
    langsCount: num("langs_count", DEFAULT_RENDER_OPTIONS.langsCount, 1, 6),
    hideBorder: truthy(get("hide_border")),
    radius: num("radius", DEFAULT_RENDER_OPTIONS.radius, 0, 40),
    titleMode: titleRaw,
    layout: layoutRaw,
    sparklineWeeks: num("sparkline_weeks", DEFAULT_RENDER_OPTIONS.sparklineWeeks, 1, 52),
    contributorsCount: num("contributors_count", DEFAULT_RENDER_OPTIONS.contributorsCount, 1, 12),
    year,
    colors
  };
}

// src/action/run.ts
function fileNameForRepo(repo, options, now = /* @__PURE__ */ new Date()) {
  const base = repo.replace("/", "__");
  const layout = options?.layout ?? "default";
  if (isWrappedLayout(layout)) {
    const year = options?.year ?? now.getUTCFullYear();
    const tag = layout === "wrapped-og" ? "wrapped-og" : "wrapped";
    return `${base}__${tag}-${year}.svg`;
  }
  if (isCoverLayout(layout)) {
    const tag = layout === "cover-og" ? "cover-og" : "cover";
    return `${base}__${tag}.svg`;
  }
  return `${base}.svg`;
}
function readInput(env, name) {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}
function readInputs(env) {
  const repos = readInput(env, "repos").split(/[\s,]+/).filter(Boolean).map((r) => parseRepo(r));
  if (repos.length === 0) throw new ParamError("Input \u201Crepos\u201D is required (comma- or newline-separated owner/name list).");
  const query = new URLSearchParams(readInput(env, "options").replace(/^\?/, ""));
  for (const key of ["theme", "hide", "show", "langs_count", "layout", "title_mode", "sparkline_weeks", "contributors_count", "year"]) {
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
  const now = deps.now?.() ?? /* @__PURE__ */ new Date();
  const wrapped = isWrappedLayout(options.layout);
  const cover = isCoverLayout(options.layout);
  const year = options.year ?? now.getUTCFullYear();
  const layouts = wrapped ? ["wrapped", "wrapped-og"] : cover ? ["cover", "cover-og"] : [options.layout];
  for (const repo of inputs.repos) {
    const data = await fetchRepoData(repo, {
      token: inputs.token,
      fetch: deps.fetch,
      sparklineWeeks: cover ? 360 : wrapped ? Math.max(options.sparklineWeeks, 52) : options.sparklineWeeks,
      contributorsCount: options.contributorsCount,
      year,
      deadlineMs: cover ? Date.now() + Math.max(COVER_TOTAL_BUDGET_MS, WRAPPED_ACTION_BUDGET_MS) : wrapped ? Date.now() + WRAPPED_ACTION_BUDGET_MS : void 0,
      statsRetryBudgetMs: wrapped ? STATS_RETRY_ACTION_BUDGET_MS : void 0,
      include: {
        history: cover || wrapped || !options.hide.has("sparkline"),
        contributors: !cover && (wrapped || !options.hide.has("contributors")),
        release: cover || !wrapped && !options.hide.has("release"),
        languages: !cover && !wrapped && !options.hide.has("languages"),
        counts: !cover && !wrapped && (!options.hide.has("issues") || !options.hide.has("prs")),
        wrapped,
        cover
      }
    });
    for (const layout of layouts) {
      const renderOptions = { ...options, year, layout };
      const svg = renderCard(data, renderOptions, now);
      const file = (0, import_node_path.join)(outDir, fileNameForRepo(repo, renderOptions, now));
      (0, import_node_fs.mkdirSync)((0, import_node_path.dirname)(file), { recursive: true });
      (0, import_node_fs.writeFileSync)(file, svg + "\n");
      written.push(file);
      log(`Rendered ${repo} (${layout}) \u2192 ${file}${data.redirected ? ` (canonical ${data.fullName})` : ""}`);
    }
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
