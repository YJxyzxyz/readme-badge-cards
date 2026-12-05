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

export interface FetchRepoOptions {
  /** GitHub token. Optional, but without one the API allows only 60 requests/hour per IP. */
  token?: string;
  /** Injection point for tests. */
  fetch?: typeof fetch;
  apiBase?: string;
  timeoutMs?: number;
  /** Weeks of star history to fetch (1–52). Default 26. */
  sparklineWeeks?: number;
  /** Max contributors to fetch (1–12). Default 5. */
  contributorsCount?: number;
  /**
   * Which optional story blocks to fetch. Defaults to all.
   * Hard failures on the main repo endpoint still throw; optional endpoints soft-fail.
   */
  include?: Partial<{
    languages: boolean;
    history: boolean;
    contributors: boolean;
    release: boolean;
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
  // API returns newest first — take the most recent N, then oldest→newest for the sparkline.
  return clean.slice(0, maxWeeks).reverse();
}

function describeRateLimit(resetAt?: number): string {
  if (!resetAt) return "GitHub API rate limit exceeded. Try again later.";
  const minutes = Math.max(1, Math.ceil((resetAt * 1000 - Date.now()) / 60_000));
  return `GitHub API rate limit exceeded. Resets in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

async function getJson<T>(url: string, opts: FetchRepoOptions, apiVersion = "2022-11-28"): Promise<{ data: T; url: string }> {
  const doFetch = opts.fetch ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "readme-badge-cards",
    "X-GitHub-Api-Version": apiVersion,
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await doFetch(url, { headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000), redirect: "follow" });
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

async function soft<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof GitHubError && (err.kind === "rate_limited" || err.kind === "unauthorized")) throw err;
    return fallback;
  }
}

/** Fetches everything a story card needs for `owner/name` using the GitHub REST API. */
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
  };

  const { data: info } = await getJson<ApiRepo>(requestedPath, opts);
  const canonical = info.full_name;
  const redirected = canonical.toLowerCase() !== repo.toLowerCase();
  const [owner, name] = canonical.split("/") as [string, string];
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const languagesP = include.languages
    ? soft(
        getJson<Record<string, number>>(`${path}/languages`, opts).then((r) => r.data),
        {} as Record<string, number>,
      )
    : Promise.resolve({} as Record<string, number>);

  // One page is enough for ≤30 weeks; for 52 we may need a second page (per_page max 30).
  const historyP = include.history
    ? soft(
        (async () => {
          const perPage = Math.min(30, weeks);
          const pages = weeks <= 30 ? 1 : 2;
          const all: ApiHistoryWeek[] = [];
          for (let page = 1; page <= pages && all.length < weeks; page++) {
            const { data } = await getJson<ApiHistoryWeek[]>(
              `${path}/stargazers/history?per_page=${perPage}&page=${page}`,
              opts,
              "2026-03-10",
            );
            if (!Array.isArray(data) || data.length === 0) break;
            all.push(...data);
            if (data.length < perPage) break;
          }
          return normaliseStarHistory(all, weeks);
        })(),
        [] as StarWeek[],
      )
    : Promise.resolve([] as StarWeek[]);

  const contributorsP = include.contributors
    ? soft(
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
    ? soft(
        getJson<ApiRelease>(`${path}/releases/latest`, opts)
          .then(({ data }) => data.tag_name ?? null)
          .catch((err: unknown) => {
            if (err instanceof GitHubError && err.kind === "not_found") return null;
            throw err;
          }),
        null as string | null,
      )
    : Promise.resolve(null as string | null);

  const [languages, starHistory, contributors, latestRelease] = await Promise.all([
    languagesP,
    historyP,
    contributorsP,
    releaseP,
  ]);

  const license = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : null;

  return {
    fullName: canonical,
    requestedName: `${reqOwner}/${reqName}`,
    redirected,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    openIssues: info.open_issues_count,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at,
    license,
    latestRelease,
    contributors,
    starHistory,
  };
}
