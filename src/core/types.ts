/** A language slice of a repository. `percent` is in the range 0–100. */
export interface LanguageShare {
  name: string;
  percent: number;
  /** Optional hex colour (e.g. `#3178c6`). Falls back to a built-in palette. */
  color?: string;
}

/** Everything the renderer needs to know about a repository. */
export interface RepoData {
  /** `owner/name` */
  fullName: string;
  description?: string | null;
  stars: number;
  forks: number;
  /** Open issues (GitHub's REST API also counts open pull requests here). */
  openIssues?: number;
  /** Languages sorted by share, descending. */
  languages: LanguageShare[];
  /** ISO-8601 timestamp of the last push. */
  pushedAt?: string | null;
}

export type Section = "description" | "stars" | "forks" | "issues" | "languages" | "activity";

export const ALL_SECTIONS: readonly Section[] = [
  "description",
  "stars",
  "forks",
  "issues",
  "languages",
  "activity",
];

export interface ThemeColors {
  title: string;
  text: string;
  muted: string;
  /** Icon colour for stars / forks / issues. */
  icon: string;
  border: string;
  /** Background of the (empty part of the) language bar. */
  barTrack: string;
}

export interface Theme extends ThemeColors {
  name: string;
  /** One colour = solid background, two or more = linear gradient. */
  background: string[];
  /** Optional soft radial “glows” painted over the background. */
  glows?: { cx: number; cy: number; r: number; color: string; opacity: number }[];
  fontFamily: string;
}

export interface RenderOptions {
  theme: string;
  hide: ReadonlySet<Section>;
  /** How many languages to list (1–6). */
  langsCount: number;
  hideBorder: boolean;
  /** Corner radius in px. */
  radius: number;
  /** Per-colour overrides, hex without `#`, validated by the caller. */
  colors: Partial<{
    background: string;
    title: string;
    text: string;
    muted: string;
    icon: string;
    border: string;
  }>;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  theme: "light",
  hide: new Set<Section>(),
  langsCount: 4,
  hideBorder: false,
  radius: 12,
  colors: {},
};
