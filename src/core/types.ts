/** A language slice of a repository. `percent` is in the range 0–100. */
export interface LanguageShare {
  name: string;
  percent: number;
  /** Optional hex colour (e.g. `#3178c6`). Falls back to a built-in palette. */
  color?: string;
}

export interface Contributor {
  login: string;
  /** Embedded `data:` URI (preferred) or omitted — renderer falls back to initials. */
  avatarUrl?: string;
  /** Optional commit/contribution count (Wrapped year scoping). */
  contributions?: number;
}

/** Why star history is missing or too short to draw a sparkline. */
export type StarHistoryStatus = "ok" | "empty" | "timeout" | "rate_limited" | "unavailable";

/** Weekly star totals from `GET /repos/{owner}/{repo}/stargazers/history`. */
export interface StarWeek {
  /** Unix timestamp of the week's Sunday (seconds). */
  week: number;
  /** Stars gained that week. */
  total: number;
}

/** One week of commit activity (from `stats/commit_activity`). */
export interface ActivityWeek {
  /** Unix timestamp of the week's Sunday (seconds). */
  week: number;
  /** Commits that week. */
  total: number;
}

/**
 * Year-scoped story for Repo Wrapped (`layout=wrapped`).
 * Every field except `year` is optional so soft-failures still render a card.
 */
export interface WrappedYearData {
  year: number;
  /** Stars gained during weeks assigned to `year` (Sunday-year exclusive). */
  starsGained?: number;
  /**
   * True when history includes the first Sunday of `year`
   * (oldest week on or before that Sunday).
   */
  starsGainedComplete?: boolean;
  /** Approximate star total at year start (`current − gained`) when complete. */
  starsAtYearStart?: number;
  /** Releases published in `year`. */
  releasesCount?: number;
  /** True when the repo's earliest release was published in `year`. */
  firstReleaseThisYear?: boolean;
  /** Unix Sundays (belonging to `year`) that had ≥1 release. */
  releaseWeeks?: number[];
  /** Issues *opened* in `year` (Search API; not open-now counts). */
  issuesOpened?: number;
  /** Pull requests *opened* in `year`. */
  pullsOpened?: number;
  /** Weekly commit totals belonging to `year`, oldest → newest. */
  commitWeeks?: ActivityWeek[];
  /** Peak commit week inside `year`. */
  busiestWeek?: { week: number; commits: number; label: string };
  /** Newcomers this year (no commits before `year`). Counts only — no leaderboard. */
  newcomersCount?: number;
  /** Returning contributors with commits in `year`. */
  returningCount?: number;
  /** Newcomers as percent of year-active contributors, 0–100. */
  newcomersPercent?: number;
  /**
   * False/undefined → do not show the newcomers/returning block and do not
   * pick the community-influx headline (classification unreliable or missing).
   */
  contributorSplitReliable?: boolean;
  /** Star milestone crossed this year (e.g. 1000), when known. */
  starMilestone?: number;
  /**
   * @deprecated Kept for older fixtures; Wrapped UI no longer shows a ranked list.
   * Prefer newcomers/returning counts.
   */
  topContributors?: Contributor[];
}

/** Everything the renderer needs to know about a repository. */
export interface RepoData {
  /** Canonical `owner/name` after following redirects. */
  fullName: string;
  /** The `owner/name` the caller asked for (may differ after a rename/transfer). */
  requestedName?: string;
  /** True when `requestedName` resolved to a different `fullName`. */
  redirected?: boolean;
  description?: string | null;
  stars: number;
  forks: number;
  /**
   * Open **issues** only (not PRs), when GraphQL split counts are available.
   * Omitted when GraphQL fails — never substitute REST `open_issues_count` (issues+PRs combined).
   */
  openIssues?: number;
  /** Open pull requests when GraphQL split counts are available. */
  openPulls?: number;
  /** Languages sorted by share, descending. */
  languages: LanguageShare[];
  /** ISO-8601 timestamp of the last push. */
  pushedAt?: string | null;
  /** SPDX id when known (e.g. `MIT`). */
  license?: string | null;
  /** Latest release tag (e.g. `v1.2.0`). */
  latestRelease?: string | null;
  /** Top contributors (most commits first). */
  contributors?: Contributor[];
  /**
   * Weekly star gains, **oldest → newest**, capped by `sparklineWeeks`.
   * Empty/omitted when history is unavailable — renderer shows a reason-specific placeholder.
   */
  starHistory?: StarWeek[];
  /**
   * Why the sparkline is missing or short. Omitted when history was not requested.
   * `empty` = fetch succeeded but there is not enough history to chart.
   */
  starHistoryStatus?: StarHistoryStatus;
  /** Year-scoped Wrapped payload (only populated for `layout=wrapped`). */
  wrapped?: WrappedYearData;
  /**
   * Published releases for project cover (`layout=cover`), oldest → newest.
   * Each date is a UTC calendar day (`YYYY-MM-DD`).
   */
  coverReleases?: { tag: string; date: string }[];
}

export type Section =
  | "description"
  | "stars"
  | "forks"
  | "issues"
  | "prs"
  | "languages"
  | "activity"
  | "sparkline"
  | "contributors"
  | "license"
  | "release";

export const ALL_SECTIONS: readonly Section[] = [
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
  "release",
] as const;

/** Sections that compact layout hides unless explicitly re-enabled with `show=`. */
export const COMPACT_DEFAULT_HIDE: readonly Section[] = ["contributors", "release", "prs"] as const;

/** Sections that wide layout hides unless `show=` re-enables them. */
export const WIDE_DEFAULT_HIDE: readonly Section[] = ["contributors"] as const;

export type TitleMode = "canonical" | "requested" | "both";
export type Layout = "default" | "compact" | "hero" | "wide" | "wrapped" | "wrapped-og" | "cover" | "cover-og";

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
  /** Accent used for the star sparkline (and similar story accents). */
  accent: string;
  /** Soft fill under the sparkline. */
  accentSoft: string;
}

export interface RenderOptions {
  theme: string;
  hide: ReadonlySet<Section>;
  /** Explicitly re-enable sections that a layout would otherwise hide. */
  show: ReadonlySet<Section>;
  /** How many languages to list (1–6). */
  langsCount: number;
  hideBorder: boolean;
  /** Corner radius in px. */
  radius: number;
  titleMode: TitleMode;
  layout: Layout;
  /** Weeks of star history to plot (1–52). */
  sparklineWeeks: number;
  /** Max contributor avatars (1–12). */
  contributorsCount: number;
  /**
   * Calendar year for Repo Wrapped (`layout=wrapped`).
   * `undefined` → use the year of `now` at render/fetch time.
   */
  year?: number;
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
  show: new Set<Section>(),
  langsCount: 4,
  hideBorder: false,
  radius: 12,
  titleMode: "canonical",
  layout: "default",
  sparklineWeeks: 26,
  contributorsCount: 5,
  year: undefined,
  colors: {},
};
