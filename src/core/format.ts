/** Escapes text for safe use in XML text nodes and attribute values. */
export function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Strip characters that are illegal in XML 1.0.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}

/** 999 → "999", 1234 → "1.2k", 12_500 → "12.5k", 1_200_000 → "1.2M". */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1000) return String(Math.floor(n));
  const units: [number, string][] = [
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "k"],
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

/**
 * Count plus a correctly pluralised noun: 1 issue, 3 PRs, 1.2k stars.
 * `n === 1` is the only singular; 0 and abbreviated thousands use the plural.
 */
export function formatCountLabel(n: number, singular: string, plural: string): string {
  return `${formatNumber(n)} ${n === 1 ? singular : plural}`;
}

/** Human readable “x ago” string; `then` is an ISO timestamp. Returns `undefined` for bad input. */
export function timeAgo(then: string | null | undefined, now: Date): string | undefined {
  if (!then) return undefined;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return undefined;
  const seconds = Math.max(0, Math.floor((now.getTime() - t) / 1000));
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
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

/**
 * Absolute UTC calendar date for cached SVG cards (e.g. "Dec 2, 2026").
 * Prefer this over relative “x ago” phrases that go stale inside the ~4h cache.
 */
export function formatUtcDate(then: string | null | undefined): string | undefined {
  if (!then) return undefined;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return undefined;
  const d = new Date(t);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Whole days between an ISO timestamp and `now` (or `undefined`). */
export function daysSince(then: string | null | undefined, now: Date): number | undefined {
  if (!then) return undefined;
  const t = Date.parse(then);
  if (Number.isNaN(t)) return undefined;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}

/**
 * Cheap text-width estimate in px. We cannot measure real fonts in a pure function,
 * so characters are bucketed (narrow / regular / wide / CJK) which is accurate enough
 * for truncation and wrapping.
 */
export function estimateWidth(text: string, fontSize: number, bold = false): number {
  let em = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x1100 && (code <= 0x115f || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60) || (code >= 0x1f300 && code <= 0x1faff))) {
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

/** Truncates `text` with an ellipsis so that its estimated width fits `maxWidth`. */
export function truncate(text: string, maxWidth: number, fontSize: number, bold = false): string {
  if (estimateWidth(text, fontSize, bold) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && estimateWidth(chars.join("") + "…", fontSize, bold) > maxWidth) {
    chars.pop();
  }
  return chars.join("").trimEnd() + "…";
}

/**
 * Tokenize for wrapping, keeping English absolute dates (`May 31, 2024`) — including
 * surrounding parentheses / trailing punctuation — as a single unbreakable token.
 */
const ABSOLUTE_DATE_TOKEN = /\(?((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4})\)?[.,;:]?/g;

export function wrapTokens(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const tokens: string[] = [];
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

/** Greedy word wrap into at most `maxLines` lines; the last line is ellipsised if text remains. */
export function wrapText(text: string, maxWidth: number, fontSize: number, maxLines: number, bold = false): string[] {
  const words = wrapTokens(text);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateWidth(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    // Break very long tokens (URLs, CJK text without spaces) character by character.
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
  kept[maxLines - 1] = truncate(kept[maxLines - 1]! + "…", maxWidth, fontSize, bold);
  return kept;
}
