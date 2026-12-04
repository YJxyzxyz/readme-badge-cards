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
    fontFamily: SANS,
  },
  aurora: {
    name: "aurora",
    background: ["#0f172a", "#2e1065", "#0e7490"],
    glows: [
      { cx: 0.88, cy: 0.1, r: 0.55, color: "#f0abfc", opacity: 0.28 },
      { cx: 0.12, cy: 1.0, r: 0.6, color: "#22d3ee", opacity: 0.25 },
    ],
    title: "#a5f3fc",
    text: "#f8fafc",
    muted: "#cbd5e1",
    icon: "#e9d5ff",
    border: "#ffffff30",
    barTrack: "#ffffff22",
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
  const theme: Theme = { ...base, background: [...base.background] };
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
