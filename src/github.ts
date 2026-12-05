import type { Contributor, LanguageShare, RepoData, StarWeek } from "./core/types.js";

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
/** GitHub history endpoint max per_page. */
export const HISTORY_PER_PAGE_MAX = 30;
/** Soft deadline for the whole history fetch; on timeout we omit the sparkline. */
export const HISTORY_TIMEOUT_MS = 4_000;
/** Default timeout for non-history requests. */
export const DEFAULT_TIMEOUT_MS = 10_000;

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
  }>;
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

async function getJson<T>(
  url: string,
  opts: FetchRepoOptions,
  apiVersion = "2022-11-28",
  timeoutMs?: number,
): Promise<{ data: T; url: string }> {
  const doFetch = opts.fetch ?? fetch;
  const headers = authHeaders(opts, apiVersion);
  const ms = timeoutMs ?? opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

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
 * Returns `[]` on timeout, rate limit, or any error — callers omit the sparkline.
 */
export async function fetchStarHistory(
  path: string,
  weeks: number,
  opts: FetchRepoOptions = {},
): Promise<StarWeek[]> {
  const plan = historyPagePlan(weeks);
  const budget = opts.historyTimeoutMs ?? HISTORY_TIMEOUT_MS;
  const started = Date.now();
  const all: ApiHistoryWeek[] = [];

  for (let page = 1; page <= plan.pages; page++) {
    const remaining = budget - (Date.now() - started);
    if (remaining <= 50) break;
    const { data } = await getJson<ApiHistoryWeek[]>(
      `${path}/stargazers/history?per_page=${plan.perPage}&page=${page}`,
      opts,
      "2026-03-10",
      Math.min(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, remaining),
    );
    if (!Array.isArray(data) || data.length === 0) break;
    all.push(...data);
    if (data.length < plan.perPage) break;
  }
  return normaliseStarHistory(all, plan.weeks);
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
  let res: Response;
  try {
    res = await doFetch(`${base}/graphql`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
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

/** Fetches everything a story card needs for `owner/name` using the GitHub REST (+ GraphQL counts) API. */
export async function fetchRepoData(repo: string, opts: FetchRepoOptions = {}): Promise<RepoData> {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const [reqOwner, reqName] = repo.split("/") as [string, string];
  const requestedPath = `${base}/repos/${encodeURIComponent(reqOwner)}/${encodeURIComponent(reqName)}`;
  const weeks = Math.max(1, Math.min(52, Math.round(opts.sparklineWeeks ?? 26)));
  const contribN = Math.max(1, Math.min(12, Math.round(opts.contributorsCount ?? 5)));
  const include = {
    languages: opts.include?.languages !== false,
    history: opts.include?.history !== false,
    contributors: opts.include?.contributors !== false,
    release: opts.include?.release !== false,
    counts: opts.include?.counts !== false,
  };

  const { data: info } = await getJson<ApiRepo>(requestedPath, opts);
  const canonical = info.full_name;
  const redirected = canonical.toLowerCase() !== repo.toLowerCase();
  const [owner, name] = canonical.split("/") as [string, string];
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const languagesP = include.languages
    ? softOptional(getJson<Record<string, number>>(`${path}/languages`, opts).then((r) => r.data), {} as Record<string, number>)
    : Promise.resolve({} as Record<string, number>);

  const historyP = include.history
    ? softOptional(fetchStarHistory(path, weeks, opts), [] as StarWeek[])
    : Promise.resolve([] as StarWeek[]);

  const contributorsP = include.contributors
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

  const releaseP = include.release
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

  const countsP = include.counts
    ? softOptional(fetchOpenCounts(owner, name, opts), null as OpenCounts | null)
    : Promise.resolve(null as OpenCounts | null);

  const [languages, starHistory, contributors, latestRelease, counts] = await Promise.all([
    languagesP,
    historyP,
    contributorsP,
    releaseP,
    countsP,
  ]);

  const license = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : null;

  return {
    fullName: canonical,
    requestedName: `${reqOwner}/${reqName}`,
    redirected,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    // Prefer GraphQL split counts; fall back to REST combined count for issues only.
    openIssues: counts ? counts.openIssues : info.open_issues_count,
    openPulls: counts ? counts.openPulls : undefined,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at,
    license,
    latestRelease,
    contributors,
    starHistory,
  };
}
