import type { ActivityWeek, Contributor, LanguageShare, RepoData, StarHistoryStatus, StarWeek, WrappedYearData } from "./core/types.js";
import {
  analyseContributorsForYear,
  clampYear,
  crossedStarMilestone,
  filterWeeksForYear,
  pickBusiestWeek,
  sundayOf,
  summariseStarsForYear,
  weekBelongsToYear,
} from "./core/year.js";

export type GitHubErrorKind = "not_found" | "rate_limited" | "unauthorized" | "network" | "unknown";

export class GitHubError extends Error {
  override name = "GitHubError";
  constructor(
    public readonly kind: GitHubErrorKind,
    message: string,
    public readonly status?: number,
    /** Epoch seconds at which the rate limit resets, if known. */
    public readonly resetAt?: number,
  ) {
    super(message);
  }
}

/** Max pages of stargazers/history we will ever request (API max 30 weeks/page). */
export const MAX_HISTORY_PAGES = 2;
/** Cover layouts may walk further back (soft-fail if truncated). */
export const COVER_HISTORY_PAGES_MAX = 12;
/** Max weeks of star history for project cover. */
export const COVER_HISTORY_WEEKS_MAX = 360;
/** Soft deadline for cover history fetch. */
export const COVER_HISTORY_TIMEOUT_MS = 8_500;
/** Shared wall-clock budget for one cover card on the hosted API. */
export const COVER_TOTAL_BUDGET_MS = 9_500;
/** GitHub history endpoint max per_page. */
export const HISTORY_PER_PAGE_MAX = 30;
/** Soft deadline for the whole history fetch; on timeout we omit the sparkline. */
export const HISTORY_TIMEOUT_MS = 4_000;
/** Default timeout for non-history requests. */
export const DEFAULT_TIMEOUT_MS = 10_000;
/**
 * Shared wall-clock budget for one Wrapped card on the hosted API.
 * Leaves headroom under Vercel's ~10s function limit for cold start + SVG render.
 */
export const WRAPPED_TOTAL_BUDGET_MS = 8_000;
/**
 * Wider wall-clock budget for the GitHub Action (no 10s function cap).
 * Lets first-run `stats/*` 202 retries be more patient.
 */
export const WRAPPED_ACTION_BUDGET_MS = 25_000;
/** Cap for all stats 202 backoff sleeps combined (hosted / default). */
export const STATS_RETRY_BUDGET_MS = 2_200;
/** More generous 202 sleep cap on the Action path (per stats endpoint). */
export const STATS_RETRY_ACTION_BUDGET_MS = 8_000;

export interface FetchRepoOptions {
  /** GitHub token. Optional, but without one the API allows only 60 requests/hour per IP. */
  token?: string;
  /** Injection point for tests. */
  fetch?: typeof fetch;
  apiBase?: string;
  /** Timeout for ordinary REST/GraphQL calls (ms). */
  timeoutMs?: number;
  /** Soft deadline for star-history fetch (ms). Default HISTORY_TIMEOUT_MS. */
  historyTimeoutMs?: number;
  /** Weeks of star history to fetch (1–52). Default 26. */
  sparklineWeeks?: number;
  /** Max contributors to fetch (1–12). Default 5. */
  contributorsCount?: number;
  /**
   * Which optional story blocks to fetch. Defaults to all.
   * Hard failures on the main repo endpoint still throw; optional endpoints soft-fail
   * (including rate limits / timeouts) so the rest of the card still renders.
   */
  include?: Partial<{
    languages: boolean;
    history: boolean;
    contributors: boolean;
    release: boolean;
    counts: boolean;
    /** Year-scoped Wrapped stats (releases/search/commit activity/year contributors). */
    wrapped: boolean;
    /** Project cover: long star history + full release list. */
    cover: boolean;
  }>;
  /** Calendar year for Wrapped stats. Default: current UTC year. */
  year?: number;
  /** Test injection for stats 202 backoff sleeps. */
  sleep?: (ms: number) => Promise<void>;
  /**
   * Absolute deadline (epoch ms). Every Wrapped network call (history, releases,
   * Search, stats retries) is clipped to the remaining time.
   */
  deadlineMs?: number;
  /** Max 202 backoff sleep (ms) per ledger. Default STATS_RETRY_BUDGET_MS. */
  statsRetryBudgetMs?: number;
}

interface ApiRepo {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  pushed_at: string | null;
  license?: { spdx_id?: string | null; name?: string | null } | null;
}

interface ApiHistoryWeek {
  week: number;
  total: number;
  days?: number[];
}

interface ApiContributor {
  login?: string;
  avatar_url?: string;
  type?: string;
}

interface ApiRelease {
  tag_name?: string;
}

/** Turns a `{ language: bytes }` map into percentages sorted descending. */
export function languagesToShares(bytes: Record<string, number>): LanguageShare[] {
  const entries = Object.entries(bytes).filter(([, n]) => Number.isFinite(n) && n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return [];
  return entries
    .map(([name, n]) => ({ name, percent: (n / total) * 100 }))
    .sort((a, b) => b.percent - a.percent);
}

/** Normalise history pages (API is newest-first) into oldest→newest, capped. */
export function normaliseStarHistory(weeks: ApiHistoryWeek[], maxWeeks: number): StarWeek[] {
  const clean = weeks
    .filter((w) => w && Number.isFinite(w.week) && Number.isFinite(w.total))
    .map((w) => ({ week: w.week, total: Math.max(0, w.total) }));
  return clean.slice(0, maxWeeks).reverse();
}

/** How many history pages we need for `weeks` (hard-capped). */
export function historyPagePlan(weeks: number): { weeks: number; perPage: number; pages: number } {
  const w = Math.max(1, Math.min(52, Math.round(weeks)));
  const perPage = Math.min(HISTORY_PER_PAGE_MAX, w);
  const pages = Math.min(MAX_HISTORY_PAGES, Math.ceil(w / perPage));
  return { weeks: w, perPage, pages };
}

/** Page plan for project cover (allows a longer window than sparkline cards). */
export function coverHistoryPagePlan(weeks: number): { weeks: number; perPage: number; pages: number } {
  const w = Math.max(1, Math.min(COVER_HISTORY_WEEKS_MAX, Math.round(weeks)));
  const perPage = HISTORY_PER_PAGE_MAX;
  const pages = Math.min(COVER_HISTORY_PAGES_MAX, Math.ceil(w / perPage));
  return { weeks: w, perPage, pages };
}

function describeRateLimit(resetAt?: number): string {
  if (!resetAt) return "GitHub API rate limit exceeded. Try again later.";
  const minutes = Math.max(1, Math.ceil((resetAt * 1000 - Date.now()) / 60_000));
  return `GitHub API rate limit exceeded. Resets in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

function authHeaders(opts: FetchRepoOptions, apiVersion: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "readme-badge-cards",
    "X-GitHub-Api-Version": apiVersion,
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return headers;
}

/** Remaining time until `deadlineMs`, or `undefined` when no deadline is set. */
export function remainingDeadlineMs(opts: FetchRepoOptions): number | undefined {
  if (opts.deadlineMs === undefined) return undefined;
  return opts.deadlineMs - Date.now();
}

/**
 * Per-request timeout clipped to the remaining Wrapped deadline.
 * Returns 0 when the deadline has already been spent.
 */
export function requestTimeoutMs(opts: FetchRepoOptions, fallback = DEFAULT_TIMEOUT_MS): number {
  const left = remainingDeadlineMs(opts);
  if (left === undefined) return fallback;
  return Math.max(0, Math.min(fallback, left));
}

function statsSleepBudget(opts: FetchRepoOptions): number {
  return opts.statsRetryBudgetMs ?? STATS_RETRY_BUDGET_MS;
}

/** True when the caller opted into the generous Action retry budget. */
export function isActionStatsBudget(opts: FetchRepoOptions): boolean {
  return statsSleepBudget(opts) >= STATS_RETRY_ACTION_BUDGET_MS;
}

/** 202 backoff steps for this path (hosted stays short; Action can fill its sleep cap). */
export function statsRetryDelays(opts: FetchRepoOptions): readonly number[] {
  return isActionStatsBudget(opts) ? STATS_RETRY_ACTION_DELAYS_MS : STATS_RETRY_DELAYS_MS;
}

async function getJson<T>(
  url: string,
  opts: FetchRepoOptions,
  apiVersion = "2022-11-28",
  timeoutMs?: number,
): Promise<{ data: T; url: string }> {
  const doFetch = opts.fetch ?? fetch;
  const headers = authHeaders(opts, apiVersion);
  const ms = requestTimeoutMs(opts, timeoutMs ?? opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (ms < 80) {
    throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  }

  let res: Response;
  try {
    res = await doFetch(url, { headers, signal: AbortSignal.timeout(ms), redirect: "follow" });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }

  if (res.ok) {
    try {
      return { data: (await res.json()) as T, url: res.url || url };
    } catch {
      throw new GitHubError("unknown", "GitHub returned an unreadable response.", res.status);
    }
  }

  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = Number(res.headers.get("x-ratelimit-reset")) || undefined;
  if (res.status === 429 || (res.status === 403 && (remaining === "0" || res.headers.has("retry-after")))) {
    throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
  }
  if (res.status === 404) throw new GitHubError("not_found", "Repository not found. Check the spelling, or make sure it is public.", 404);
  if (res.status === 401) throw new GitHubError("unauthorized", "The configured GitHub token was rejected (401).", 401);
  if (res.status === 403) throw new GitHubError("unauthorized", "Access to this repository is forbidden (403).", 403);
  throw new GitHubError("unknown", `GitHub API returned HTTP ${res.status}.`, res.status);
}

/** Soft-fail for optional blocks: never fails the whole card (including rate limits). */
async function softOptional<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

/**
 * Fetches star history with hard bounds on pages and a soft deadline.
 * Returns `[]` on timeout, rate limit, or any error — callers show an unavailable placeholder.
 */
/** Star-history fetch result. `truncated` means the wall clock cut the crawl mid-way. */
export interface StarHistoryFetchResult {
  weeks: StarWeek[];
  /** True when pages were dropped because the timeout/deadline fired after some data arrived. */
  truncated: boolean;
}

export async function fetchStarHistoryResult(
  path: string,
  weeks: number,
  opts: FetchRepoOptions = {},
): Promise<StarHistoryFetchResult> {
  const plan = weeks > 52 || opts.include?.cover ? coverHistoryPagePlan(weeks) : historyPagePlan(weeks);
  const left = remainingDeadlineMs(opts);
  const budget = Math.min(opts.historyTimeoutMs ?? HISTORY_TIMEOUT_MS, left ?? Infinity);
  const started = Date.now();
  const all: ApiHistoryWeek[] = [];
  let abortedForTime = false;

  for (let page = 1; page <= plan.pages; page++) {
    const remaining = budget - (Date.now() - started);
    if (remaining <= 80) {
      abortedForTime = true;
      break;
    }
    try {
      const { data } = await getJson<ApiHistoryWeek[]>(
        `${path}/stargazers/history?per_page=${plan.perPage}&page=${page}`,
        opts,
        "2026-03-10",
        Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, remaining),
      );
      if (!Array.isArray(data) || data.length === 0) break;
      all.push(...data);
      if (data.length < plan.perPage) break;
    } catch (err) {
      // Keep any pages already collected so a late timeout does not erase the deck.
      if (all.length > 0) {
        abortedForTime = true;
        break;
      }
      throw err;
    }
  }
  const history = normaliseStarHistory(all, plan.weeks);
  if (history.length < 2 && (abortedForTime || all.length === 0)) {
    // Only hard-fail when we truly have nothing usable for a sparkline/deck.
    if (abortedForTime) throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  }
  // Mid-fetch timeout with partial weeks is truncated — never pretend the crawl finished.
  return { weeks: history, truncated: abortedForTime };
}

export async function fetchStarHistory(
  path: string,
  weeks: number,
  opts: FetchRepoOptions = {},
): Promise<StarWeek[]> {
  const { weeks: history } = await fetchStarHistoryResult(path, weeks, opts);
  return history;
}

interface OpenCounts {
  openIssues: number;
  openPulls: number;
}

/**
 * One GraphQL round-trip for true open issue / open PR counts.
 * Cheaper and more accurate than REST `open_issues_count` (which mixes both).
 */
export async function fetchOpenCounts(
  owner: string,
  name: string,
  opts: FetchRepoOptions = {},
): Promise<OpenCounts> {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const doFetch = opts.fetch ?? fetch;
  const headers = {
    ...authHeaders(opts, "2022-11-28"),
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const body = JSON.stringify({
    query:
      "query($o:String!,$n:String!){repository(owner:$o,name:$n){issues(states:OPEN){totalCount} pullRequests(states:OPEN){totalCount}}}",
    variables: { o: owner, n: name },
  });
  const gqlTimeout = requestTimeoutMs(opts, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (gqlTimeout < 80) throw new GitHubError("network", "Timed out while contacting the GitHub API.");
  let res: Response;
  try {
    res = await doFetch(`${base}/graphql`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(gqlTimeout),
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }
  if (!res.ok) {
    if (res.status === 401) throw new GitHubError("unauthorized", "The configured GitHub token was rejected (401).", 401);
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) || undefined;
      throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
    }
    throw new GitHubError("unknown", `GitHub GraphQL returned HTTP ${res.status}.`, res.status);
  }
  const json = (await res.json()) as {
    data?: { repository?: { issues?: { totalCount?: number }; pullRequests?: { totalCount?: number } } | null };
    errors?: unknown[];
  };
  const repo = json.data?.repository;
  if (!repo) throw new GitHubError("unknown", "GitHub GraphQL returned no repository counts.");
  return {
    openIssues: Math.max(0, repo.issues?.totalCount ?? 0),
    openPulls: Math.max(0, repo.pullRequests?.totalCount ?? 0),
  };
}


interface ApiReleaseListItem {
  tag_name?: string;
  published_at?: string | null;
  created_at?: string | null;
  draft?: boolean;
}

interface ApiCommitActivityWeek {
  week: number;
  total: number;
  days?: number[];
}

interface ApiStatsContributor {
  author?: { login?: string | null; avatar_url?: string | null; type?: string | null } | null;
  total?: number;
  weeks?: { w?: number; a?: number; d?: number; c?: number }[];
}

interface SearchCountBody {
  total_count?: number;
}

/** Hosted 202 backoff — short, stays inside the 2.2s / 8s API budget. */
export const STATS_RETRY_DELAYS_MS = [350, 700, 1200] as const;
/**
 * Action 202 backoff — longer and more attempts so a first run can wait out
 * GitHub computing stats (sum 8s, clipped by remaining deadline).
 */
export const STATS_RETRY_ACTION_DELAYS_MS = [1_000, 2_000, 2_500, 2_500] as const;

async function sleep(ms: number, opts: FetchRepoOptions): Promise<void> {
  if (ms <= 0) return;
  if (opts.sleep) {
    await opts.sleep(ms);
    return;
  }
  await new Promise<void>((r) => setTimeout(r, ms));
}

function remainingMs(opts: FetchRepoOptions, startedAt: number, spentSleep = 0): number {
  if (opts.deadlineMs !== undefined) return opts.deadlineMs - Date.now();
  return statsSleepBudget(opts) - spentSleep - (Date.now() - startedAt);
}

/**
 * GET a GitHub stats endpoint with budget-aware retries on 202 (computing).
 * Returns null if still not ready or time is up — never hangs the card.
 */
export async function fetchStatsJson<T>(
  url: string,
  opts: FetchRepoOptions = {},
  /** Shared mutable sleep ledger so multiple stats calls share one retry budget. */
  sleepLedger?: { spent: number },
): Promise<T | null> {
  const doFetch = opts.fetch ?? fetch;
  const headers = authHeaders(opts, "2022-11-28");
  const started = Date.now();
  const ledger = sleepLedger ?? { spent: 0 };
  const delays = statsRetryDelays(opts);
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const left = remainingMs(opts, started, ledger.spent);
    if (left < 80) return null;
    const reqTimeout = Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, Math.max(80, left));
    let res: Response;
    try {
      res = await doFetch(url, { headers, signal: AbortSignal.timeout(reqTimeout), redirect: "follow" });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
    }
    if (res.status === 202) {
      if (attempt >= delays.length) return null;
      const want = delays[attempt]!;
      const room = Math.min(want, remainingMs(opts, started, ledger.spent) - 50, statsSleepBudget(opts) - ledger.spent);
      if (room < 50) return null;
      ledger.spent += room;
      await sleep(room, opts);
      continue;
    }
    if (!res.ok) {
      const remaining = res.headers.get("x-ratelimit-remaining");
      const reset = Number(res.headers.get("x-ratelimit-reset")) || undefined;
      if (res.status === 429 || (res.status === 403 && (remaining === "0" || res.headers.has("retry-after")))) {
        throw new GitHubError("rate_limited", describeRateLimit(reset), res.status, reset);
      }
      if (res.status === 404) return null;
      throw new GitHubError("unknown", `GitHub API returned HTTP ${res.status}.`, res.status);
    }
    try {
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export interface ReleasesYearResult {
  count: number;
  /** Sundays belonging to `year` that had a release. */
  weeks: number[];
  /** True when listing shows no older release than `year` (first release(s) this year). */
  firstReleaseThisYear: boolean;
}

/** Count releases published in `year` (soft-bounded pagination, newest first). */
export async function fetchReleasesInYear(
  path: string,
  year: number,
  opts: FetchRepoOptions = {},
): Promise<ReleasesYearResult> {
  let count = 0;
  const weekSet = new Set<number>();
  let page = 1;
  const maxPages = 5;
  let sawOlder = false;
  let shortPage = false;
  while (page <= maxPages) {
    const { data } = await getJson<ApiReleaseListItem[]>(
      `${path}/releases?per_page=30&page=${page}`,
      opts,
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
        const sun = sundayOf(Math.floor(ts / 1000));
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
  // firstReleaseThisYear only when the list ends with no older release (exhausted).
  return {
    count,
    weeks: [...weekSet].sort((a, b) => a - b),
    firstReleaseThisYear: count > 0 && !sawOlder && shortPage,
  };
}

/** Search API total_count for issues or PRs opened in `year`. */
export async function fetchOpenedCount(
  owner: string,
  name: string,
  year: number,
  kind: "issue" | "pr",
  opts: FetchRepoOptions = {},
): Promise<number> {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const q = `repo:${owner}/${name} type:${kind} created:${year}-01-01..${year}-12-31`;
  const { data } = await getJson<SearchCountBody>(
    `${base}/search/issues?q=${encodeURIComponent(q)}&per_page=1`,
    opts,
  );
  return Math.max(0, data.total_count ?? 0);
}

/**
 * Last ~52 weeks of commit activity.
 * Retries briefly on 202; soft-empty if still computing.
 */
export async function fetchCommitActivity(
  path: string,
  opts: FetchRepoOptions = {},
  sleepLedger?: { spent: number },
): Promise<ActivityWeek[]> {
  const data = await fetchStatsJson<ApiCommitActivityWeek[]>(`${path}/stats/commit_activity`, opts, sleepLedger);
  if (!Array.isArray(data)) return [];
  return data
    .filter((w) => w && Number.isFinite(w.week) && Number.isFinite(w.total))
    .map((w) => ({ week: w.week, total: Math.max(0, w.total) }));
}

/**
 * Year contributor breakdown from `stats/contributors`.
 * Returns `null` when the endpoint is unavailable (202 after budget, errors) —
 * never a fake 0/0 split.
 */
export async function fetchYearContributors(
  path: string,
  year: number,
  limit: number,
  opts: FetchRepoOptions = {},
  sleepLedger?: { spent: number },
): Promise<ReturnType<typeof analyseContributorsForYear> | null> {
  const data = await fetchStatsJson<ApiStatsContributor[]>(`${path}/stats/contributors`, opts, sleepLedger);
  if (!Array.isArray(data)) return null;
  const rows = data
    .filter((row) => row?.author?.login && row.author.type !== "Bot")
    .map((row) => ({
      login: row.author!.login!,
      avatarUrl: row.author!.avatar_url ?? undefined,
      total: Number.isFinite(row.total) ? Math.max(0, row.total!) : undefined,
      weeks: (row.weeks ?? [])
        .filter((w) => w && Number.isFinite(w.w))
        .map((w) => ({ w: w.w!, c: Math.max(0, w.c ?? 0) })),
    }));
  return analyseContributorsForYear(rows, year, limit);
}

/** Assemble WrappedYearData from optional endpoints (all soft-fail upstream). */
export async function fetchWrappedYearData(
  path: string,
  owner: string,
  name: string,
  year: number,
  currentStars: number,
  starHistory: StarWeek[],
  opts: FetchRepoOptions = {},
): Promise<WrappedYearData> {
  const y = clampYear(year);
  const contribN = Math.max(1, Math.min(12, Math.round(opts.contributorsCount ?? 5)));

  // Hosted: share one 2.2s sleep ledger across both stats calls.
  // Action: independent ledgers so each endpoint can use the full 8s wait (in parallel).
  const sleepLedger = isActionStatsBudget(opts) ? undefined : { spent: 0 };
  const releasesP = softOptional(fetchReleasesInYear(path, y, opts), null as ReleasesYearResult | null);
  const issuesP = softOptional(fetchOpenedCount(owner, name, y, "issue", opts), undefined as number | undefined);
  const pullsP = softOptional(fetchOpenedCount(owner, name, y, "pr", opts), undefined as number | undefined);
  const activityP = softOptional(fetchCommitActivity(path, opts, sleepLedger), [] as ActivityWeek[]);
  const yearContribP = softOptional(fetchYearContributors(path, y, contribN, opts, sleepLedger), null);

  const [releases, issuesOpened, pullsOpened, commitActivity, contribBreak] = await Promise.all([
    releasesP,
    issuesP,
    pullsP,
    activityP,
    yearContribP,
  ]);

  const starSummary = summariseStarsForYear(starHistory, y, currentStars);
  const commitWeeks = filterWeeksForYear(commitActivity, y);
  const busiestWeek = pickBusiestWeek(commitActivity, y);
  const starMilestone = crossedStarMilestone(starSummary.starsAtYearStart, currentStars);

  const wrapped: WrappedYearData = { year: y, ...starSummary };
  if (releases) {
    wrapped.releasesCount = releases.count;
    if (releases.firstReleaseThisYear) wrapped.firstReleaseThisYear = true;
    if (releases.weeks.length) wrapped.releaseWeeks = releases.weeks;
  }
  if (issuesOpened !== undefined) wrapped.issuesOpened = issuesOpened;
  if (pullsOpened !== undefined) wrapped.pullsOpened = pullsOpened;
  if (commitWeeks.length) wrapped.commitWeeks = commitWeeks;
  if (busiestWeek) wrapped.busiestWeek = busiestWeek;
  if (contribBreak?.reliable) {
    wrapped.contributorSplitReliable = true;
    wrapped.newcomersCount = contribBreak.newcomers;
    wrapped.returningCount = contribBreak.returning;
    wrapped.newcomersPercent = contribBreak.newcomersPercent;
    if (contribBreak.ranked.length) wrapped.topContributors = contribBreak.ranked;
  } else if (contribBreak) {
    // Got data but classification unreliable — omit counts, keep optional ranked privately unused.
    wrapped.contributorSplitReliable = false;
  }
  if (starMilestone !== undefined) wrapped.starMilestone = starMilestone;
  return wrapped;
}


const AVATAR_FETCH_TIMEOUT_MS = 1_500;
/** Soft size cap so SVG cards stay reasonable for README embeds. */
const AVATAR_MAX_BYTES = 48_000;

/**
 * Fetch an avatar and return a self-contained `data:` URI.
 * Soft-fails (undefined) on timeout / non-image / oversized — renderer falls back to initials.
 * External `https://` avatar URLs break under GitHub Camo / README hotlink rules.
 */
export async function embedAvatarDataUri(
  url: string | undefined,
  opts: FetchRepoOptions = {},
): Promise<string | undefined> {
  if (!url) return undefined;
  if (url.startsWith("data:")) return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has("s")) u.searchParams.set("s", "64");
    const doFetch = opts.fetch ?? fetch;
    const left = remainingDeadlineMs(opts);
    const ms = Math.min(AVATAR_FETCH_TIMEOUT_MS, left ?? AVATAR_FETCH_TIMEOUT_MS, opts.timeoutMs ?? AVATAR_FETCH_TIMEOUT_MS);
    if (ms < 80) return undefined;
    // Never attach the GitHub token: avatars live on a different host and
    // `redirect: follow` must not forward credentials.
    const res = await doFetch(u.toString(), {
      headers: { Accept: "image/*" },
      signal: AbortSignal.timeout(ms),
      redirect: "follow",
    });
    if (!res.ok) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > AVATAR_MAX_BYTES) return undefined;
    const ctype = (res.headers.get("content-type") ?? "image/png").split(";")[0]!.trim().toLowerCase();
    if (!ctype.startsWith("image/")) return undefined;
    return `data:${ctype};base64,${buf.toString("base64")}`;
  } catch {
    return undefined;
  }
}

async function embedContributorAvatars(
  contributors: Contributor[],
  opts: FetchRepoOptions,
): Promise<Contributor[]> {
  if (contributors.length === 0) return contributors;
  return Promise.all(
    contributors.map(async (c) => ({
      login: c.login,
      contributions: c.contributions,
      avatarUrl: await embedAvatarDataUri(c.avatarUrl, opts),
    })),
  );
}


export function starHistoryStatusFromError(err: unknown): Exclude<StarHistoryStatus, "ok" | "empty"> {
  if (err instanceof GitHubError) {
    if (err.kind === "rate_limited") return "rate_limited";
    if (err.kind === "network") return "timeout";
  }
  return "unavailable";
}

async function loadStarHistory(
  path: string,
  weeks: number,
  opts: FetchRepoOptions,
): Promise<{ weeks: StarWeek[]; status: StarHistoryStatus }> {
  try {
    const { weeks: data, truncated } = await fetchStarHistoryResult(path, weeks, opts);
    // Partial crawl after a mid-fetch timeout is incomplete — never status "ok".
    if (truncated) return { weeks: data, status: "timeout" };
    return { weeks: data, status: data.length >= 2 ? "ok" : "empty" };
  } catch (err) {
    return { weeks: [], status: starHistoryStatusFromError(err) };
  }
}


/** Fetch published releases (non-draft), oldest → newest, soft-bounded pages. */
export async function fetchCoverReleases(
  path: string,
  opts: FetchRepoOptions = {},
  maxPages = 5,
): Promise<{ tag: string; date: string }[]> {
  const out: { tag: string; date: string }[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const left = remainingDeadlineMs(opts);
    if (left !== undefined && left < 80) break;
    const { data } = await getJson<ApiReleaseListItem[]>(
      `${path}/releases?per_page=100&page=${page}`,
      opts,
      "2022-11-28",
      requestTimeoutMs(opts, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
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
  // API is newest-first; reverse to oldest → newest and de-dupe tag+date.
  out.reverse();
  const seen = new Set<string>();
  const unique: { tag: string; date: string }[] = [];
  for (const r of out) {
    const key = `${r.tag}@${r.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique;
}

/** Fetches everything a story card needs for `owner/name` using the GitHub REST (+ GraphQL counts) API. */
export async function fetchRepoData(repo: string, opts: FetchRepoOptions = {}): Promise<RepoData> {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const [reqOwner, reqName] = repo.split("/") as [string, string];
  const requestedPath = `${base}/repos/${encodeURIComponent(reqOwner)}/${encodeURIComponent(reqName)}`;
  const wantWrapped = opts.include?.wrapped === true;
  const wantCover = opts.include?.cover === true;
  const weeks = Math.max(
    1,
    Math.min(
      wantCover ? COVER_HISTORY_WEEKS_MAX : 52,
      Math.round(opts.sparklineWeeks ?? (wantCover ? COVER_HISTORY_WEEKS_MAX : wantWrapped ? 52 : 26)),
    ),
  );
  const contribN = Math.max(1, Math.min(12, Math.round(opts.contributorsCount ?? 5)));
  const year = clampYear(opts.year ?? new Date().getUTCFullYear());
  const include = {
    languages: opts.include?.languages !== false && !wantCover,
    history: opts.include?.history !== false || wantWrapped || wantCover,
    contributors: opts.include?.contributors !== false && !wantCover,
    release: (opts.include?.release !== false && !wantWrapped) || wantCover,
    counts: opts.include?.counts !== false && !wantCover && !wantWrapped,
    wrapped: wantWrapped,
    cover: wantCover,
  };

  const { data: info } = await getJson<ApiRepo>(requestedPath, opts);
  const canonical = info.full_name;
  const redirected = canonical.toLowerCase() !== repo.toLowerCase();
  const [owner, name] = canonical.split("/") as [string, string];
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const languagesP = include.languages
    ? softOptional(getJson<Record<string, number>>(`${path}/languages`, opts).then((r) => r.data), {} as Record<string, number>)
    : Promise.resolve({} as Record<string, number>);

  const historyOpts: FetchRepoOptions =
    (include.wrapped || include.cover) && opts.deadlineMs
      ? {
          ...opts,
          include: { ...opts.include, cover: include.cover },
          historyTimeoutMs: Math.max(
            500,
            Math.min(
              opts.historyTimeoutMs ?? (include.cover ? COVER_HISTORY_TIMEOUT_MS : HISTORY_TIMEOUT_MS),
              opts.deadlineMs - Date.now() - 2_500,
            ),
          ),
        }
      : { ...opts, include: { ...opts.include, cover: include.cover } };
  const historyP = include.history
    ? loadStarHistory(path, weeks, historyOpts)
    : Promise.resolve({ weeks: [] as StarWeek[], status: undefined as StarHistoryStatus | undefined });

  const contributorsP = include.contributors && !include.wrapped
    ? softOptional(
        getJson<ApiContributor[]>(`${path}/contributors?per_page=${contribN}&anon=false`, opts).then(({ data }) => {
          if (!Array.isArray(data)) return [] as Contributor[];
          return data
            .filter((c) => c && c.login && c.type !== "Bot")
            .slice(0, contribN)
            .map((c) => ({ login: c.login!, avatarUrl: c.avatar_url }));
        }),
        [] as Contributor[],
      )
    : Promise.resolve([] as Contributor[]);

  const releaseP = include.release && !include.wrapped
    ? softOptional(
        getJson<ApiRelease>(`${path}/releases/latest`, opts)
          .then(({ data }) => data.tag_name ?? null)
          .catch((err: unknown) => {
            if (err instanceof GitHubError && err.kind === "not_found") return null;
            throw err;
          }),
        null as string | null,
      )
    : Promise.resolve(null as string | null);

  const countsP = include.counts && !include.wrapped
    ? softOptional(fetchOpenCounts(owner, name, opts), null as OpenCounts | null)
    : Promise.resolve(null as OpenCounts | null);

  const [languages, historyResult, contributors, latestRelease, counts] = await Promise.all([
    languagesP,
    historyP,
    contributorsP,
    releaseP,
    countsP,
  ]);
  const starHistory = historyResult.weeks;
  const starHistoryStatus = historyResult.status;

  // Cover releases after history so the deck/shape gets first claim on the wall clock.
  const coverReleases = include.cover
    ? await softOptional(fetchCoverReleases(path, historyOpts), [] as { tag: string; date: string }[])
    : [];

  const wrapped = include.wrapped
    ? await softOptional(
        fetchWrappedYearData(path, owner, name, year, info.stargazers_count, starHistory, opts),
        { year } as WrappedYearData,
      )
    : undefined;

  const license = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : null;

  // Embed avatars as data: URIs so README / Camo proxies do not show cracked images.
  const embeddedContributors = include.contributors && !include.wrapped
    ? await embedContributorAvatars(contributors, opts)
    : contributors;

  return {
    fullName: canonical,
    requestedName: `${reqOwner}/${reqName}`,
    redirected,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    // Only GraphQL split counts — never label REST open_issues_count (issues+PRs) as “issues”.
    openIssues: counts ? counts.openIssues : undefined,
    openPulls: counts ? counts.openPulls : undefined,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at,
    license,
    latestRelease: latestRelease ?? (coverReleases.length ? coverReleases[coverReleases.length - 1]!.tag : null),
    contributors: embeddedContributors,
    starHistory,
    starHistoryStatus,
    wrapped,
    coverReleases: include.cover ? coverReleases : undefined,
  };
}
