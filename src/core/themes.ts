import type { RenderOptions, Theme } from "./types.js";

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

export const themes: Record<string, Theme> = {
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
    fontFamily: SANS,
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
    fontFamily: SANS,
  },
  aurora: {
    name: "aurora",
    background: ["#0b1224", "#1e1b4b", "#0e7490", "#312e81"],
    glows: [
      { cx: 0.92, cy: 0.05, r: 0.62, color: "#f0abfc", opacity: 0.38 },
      { cx: 0.08, cy: 0.95, r: 0.7, color: "#22d3ee", opacity: 0.34 },
      { cx: 0.55, cy: 0.45, r: 0.45, color: "#818cf8", opacity: 0.18 },
    ],
    title: "#a5f3fc",
    text: "#f8fafc",
    muted: "#cbd5e1",
    icon: "#e9d5ff",
    border: "#ffffff35",
    barTrack: "#ffffff22",
    accent: "#67e8f9",
    accentSoft: "#f0abfc44",
    fontFamily: SANS,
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
    fontFamily: MONO,
  },
};

export const themeNames = Object.keys(themes);

const HEX = /^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Returns `#rrggbb` for a bare hex string (3/4/6/8 digits), or `undefined` if invalid. */
export function normalizeHex(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  const raw = input.replace(/^#/, "");
  return HEX.test(raw) ? `#${raw.toLowerCase()}` : undefined;
}

/** Looks up a theme (unknown names fall back to `light`) and applies colour overrides. */
export function resolveTheme(name: string, colors: RenderOptions["colors"] = {}): Theme {
  const base = themes[name.toLowerCase()] ?? themes.light!;
  const theme: Theme = { ...base, background: [...base.background], glows: base.glows ? [...base.glows] : undefined };
  const bg = normalizeHex(colors.background);
  if (bg) {
    theme.background = [bg];
    theme.glows = undefined;
  }
  for (const key of ["title", "text", "muted", "icon", "border"] as const) {
    const value = normalizeHex(colors[key]);
    if (value) theme[key] = value;
  }
  return theme;
}
