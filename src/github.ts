import type { LanguageShare, RepoData } from "./core/types.js";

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
}

interface ApiRepo {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  pushed_at: string | null;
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

function describeRateLimit(resetAt?: number): string {
  if (!resetAt) return "GitHub API rate limit exceeded. Try again later.";
  const minutes = Math.max(1, Math.ceil((resetAt * 1000 - Date.now()) / 60_000));
  return `GitHub API rate limit exceeded. Resets in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

async function getJson<T>(url: string, opts: FetchRepoOptions): Promise<T> {
  const doFetch = opts.fetch ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "readme-badge-cards",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await doFetch(url, { headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 8000) });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubError("network", timedOut ? "Timed out while contacting the GitHub API." : "Could not reach the GitHub API.");
  }

  if (res.ok) {
    try {
      return (await res.json()) as T;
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

/** Fetches everything a card needs for `owner/name` using the GitHub REST API. */
export async function fetchRepoData(repo: string, opts: FetchRepoOptions = {}): Promise<RepoData> {
  const base = (opts.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const [owner, name] = repo.split("/") as [string, string];
  const path = `${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const [info, languages] = await Promise.all([
    getJson<ApiRepo>(path, opts),
    getJson<Record<string, number>>(`${path}/languages`, opts).catch((err: unknown) => {
      // Languages are a nice-to-have; a repo without them still gets a card —
      // but rate limits / auth errors must surface.
      if (err instanceof GitHubError && (err.kind === "rate_limited" || err.kind === "unauthorized" || err.kind === "not_found")) throw err;
      return {} as Record<string, number>;
    }),
  ]);

  return {
    fullName: info.full_name,
    description: info.description,
    stars: info.stargazers_count,
    forks: info.forks_count,
    openIssues: info.open_issues_count,
    languages: languagesToShares(languages),
    pushedAt: info.pushed_at,
  };
}
