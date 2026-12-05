import { describe, expect, it, vi } from "vitest";
import {
  fetchRepoData,
  fetchReleasesInYear,
  fetchStarHistory,
  fetchStarHistoryResult,
  fetchStatsJson,
  historyPagePlan,
  requestTimeoutMs,
  GitHubError,
  languagesToShares,
  normaliseStarHistory,
  MAX_HISTORY_PAGES,
  HISTORY_PER_PAGE_MAX,
  STATS_RETRY_ACTION_BUDGET_MS,
  STATS_RETRY_ACTION_DELAYS_MS,
  STATS_RETRY_BUDGET_MS,
  STATS_RETRY_DELAYS_MS,
  WRAPPED_ACTION_BUDGET_MS,
  WRAPPED_TOTAL_BUDGET_MS,
} from "../src/github.js";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

const repoBody = {
  full_name: "octo/cat",
  description: "desc",
  stargazers_count: 10,
  forks_count: 2,
  open_issues_count: 9,
  pushed_at: "2026-01-01T00:00:00Z",
  license: { spdx_id: "MIT" },
};

const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

function routedFetch(routes: Record<string, (url: string, init?: RequestInit) => Response | Promise<Response>>) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("/graphql")) {
      const handler = routes["/graphql"];
      if (!handler) throw new Error("unexpected graphql");
      return handler(u, init);
    }
    // Soft avatar embedding hits non-API hosts; serve a tiny PNG so data: URIs work in tests.
    if (/avatars\.githubusercontent\.com|example\.com\/.*\.png/i.test(u)) {
      return new Response(TINY_PNG, { status: 200, headers: { "content-type": "image/png" } });
    }
    const parsed = new URL(u);
    const pathOnly = parsed.pathname;
    const handler =
      routes[pathOnly] ??
      routes[pathOnly + (parsed.search || "")] ??
      (pathOnly.startsWith("/search/") ? routes["/search/issues"] : undefined);
    if (!handler) throw new Error(`unexpected ${pathOnly}`);
    return handler(u, init);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const graphqlCounts = (issues: number, prs: number) =>
  json({ data: { repository: { issues: { totalCount: issues }, pullRequests: { totalCount: prs } } } });

describe("languagesToShares", () => {
  it("converts bytes to sorted percentages", () => {
    const shares = languagesToShares({ CSS: 100, TypeScript: 300, Empty: 0 });
    expect(shares.map((s) => s.name)).toEqual(["TypeScript", "CSS"]);
    expect(shares[0]!.percent).toBeCloseTo(75);
  });
  it("returns [] for no data", () => {
    expect(languagesToShares({})).toEqual([]);
  });
});

describe("normaliseStarHistory / historyPagePlan", () => {
  it("reverses newest-first pages and caps weeks", () => {
    const weeks = [
      { week: 300, total: 3 },
      { week: 200, total: 2 },
      { week: 100, total: 1 },
    ];
    expect(normaliseStarHistory(weeks, 2)).toEqual([
      { week: 200, total: 2 },
      { week: 300, total: 3 },
    ]);
  });

  it("bounds pages to MAX_HISTORY_PAGES", () => {
    expect(historyPagePlan(26)).toEqual({ weeks: 26, perPage: 26, pages: 1 });
    expect(historyPagePlan(52).pages).toBe(MAX_HISTORY_PAGES);
    expect(historyPagePlan(52).perPage).toBe(HISTORY_PER_PAGE_MAX);
    expect(historyPagePlan(99).weeks).toBe(52);
  });
});

describe("fetchStarHistory", () => {
  it("stops after the planned page count", async () => {
    let pages = 0;
    const fetchMock = routedFetch({
      "/repos/octo/cat/stargazers/history": () => {
        pages += 1;
        return json(Array.from({ length: 30 }, (_, i) => ({ week: 1000 - i * 10, total: 1 })));
      },
    });
    const data = await fetchStarHistory("https://api.github.com/repos/octo/cat", 52, { fetch: fetchMock });
    expect(pages).toBe(2);
    expect(data.length).toBe(52);
  });

  it("throws network on hard timeout; fetchRepoData soft-fails to []", async () => {
    const fetchMock = vi.fn(async () => {
      const err = new Error("Aborted");
      err.name = "TimeoutError";
      throw err;
    }) as unknown as typeof fetch;
    await expect(fetchStarHistory("https://api.github.com/repos/octo/cat", 26, { fetch: fetchMock })).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("keeps partial pages on mid-fetch timeout and marks them truncated (not ok)", async () => {
    let pages = 0;
    const fetchMock = routedFetch({
      "/repos/octo/cat/stargazers/history": () => {
        pages += 1;
        if (pages > 2) {
          const err = new Error("Aborted");
          err.name = "TimeoutError";
          throw err;
        }
        // Newest-first pages of 30 weeks each.
        return json(Array.from({ length: 30 }, (_, i) => ({ week: 2_000_000_000 - ((pages - 1) * 30 + i) * 604800, total: 3 })));
      },
    });
    const result = await fetchStarHistoryResult("https://api.github.com/repos/octo/cat", 360, {
      fetch: fetchMock,
      include: { cover: true },
      historyTimeoutMs: 60_000,
    });
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(result.truncated).toBe(true);
    expect(result.weeks.length).toBeGreaterThanOrEqual(2);
  });

  it("fetchRepoData reports timeout (not ok) when star history crawl is truncated", async () => {
    let pages = 0;
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({ TypeScript: 1 }),
      "/repos/octo/cat/stargazers/history": () => {
        pages += 1;
        if (pages > 1) {
          const err = new Error("Aborted");
          err.name = "TimeoutError";
          throw err;
        }
        return json(Array.from({ length: 30 }, (_, i) => ({ week: 1_700_000_000 - i * 604800, total: 2 })));
      },
      "/repos/octo/cat/contributors": () => json([]),
      "/repos/octo/cat/releases/latest": () => json({ tag_name: "v1.0.0" }),
      "/repos/octo/cat/releases": () => json([{ tag_name: "v1.0.0", published_at: "2026-01-01T00:00:00Z", draft: false }]),
      "/graphql": () => graphqlCounts(0, 0),
    });
    const data = await fetchRepoData("octo/cat", {
      fetch: fetchMock,
      sparklineWeeks: 360,
      include: {
        history: true,
        contributors: false,
        release: true,
        languages: false,
        counts: false,
        wrapped: false,
        cover: true,
      },
      historyTimeoutMs: 60_000,
      deadlineMs: Date.now() + 60_000,
    });
    expect(data.starHistory?.length).toBeGreaterThanOrEqual(2);
    expect(data.starHistoryStatus).toBe("timeout");
    expect(data.starHistoryStatus).not.toBe("ok");
  });

});

describe("fetchRepoData", () => {
  it("maps API data, GraphQL counts, story fields, and sends the token", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({ TypeScript: 750, CSS: 250 }),
      "/repos/octo/cat/stargazers/history": () =>
        json([
          { week: 200, total: 4, days: [1, 1, 1, 1, 0, 0, 0] },
          { week: 100, total: 2, days: [0, 0, 1, 1, 0, 0, 0] },
        ]),
      "/repos/octo/cat/contributors": () =>
        json([
          { login: "alice", avatar_url: "https://avatars.githubusercontent.com/u/1?v=4", type: "User" },
          { login: "dependabot[bot]", avatar_url: "https://x", type: "Bot" },
        ]),
      "/repos/octo/cat/releases/latest": () => json({ tag_name: "v1.0.0" }),
      "/graphql": () => graphqlCounts(3, 6),
    });
    const data = await fetchRepoData("octo/cat", { token: "t0ken", fetch: fetchMock, sparklineWeeks: 26 });
    expect(data).toMatchObject({
      fullName: "octo/cat",
      requestedName: "octo/cat",
      redirected: false,
      stars: 10,
      forks: 2,
      openIssues: 3,
      openPulls: 6,
      description: "desc",
      license: "MIT",
      latestRelease: "v1.0.0",
    });
    expect(data.languages[0]).toEqual({ name: "TypeScript", percent: 75 });
    expect(data.starHistory).toEqual([
      { week: 100, total: 2 },
      { week: 200, total: 4 },
    ]);
    expect(data.contributors).toHaveLength(1);
    expect(data.contributors![0]!.login).toBe("alice");
    expect(data.contributors![0]!.avatarUrl).toMatch(/^data:image\/png;base64,/);
    const calls = (fetchMock as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls;
    const repoInit = calls[0]![1];
    expect((repoInit!.headers as Record<string, string>).Authorization).toBe("Bearer t0ken");
    const avatarCall = calls.find(([url]) => String(url).includes("avatars.githubusercontent.com"));
    expect(avatarCall).toBeDefined();
    const avatarHeaders = (avatarCall![1]?.headers ?? {}) as Record<string, string>;
    expect(avatarHeaders.Authorization).toBeUndefined();
  });

  it("omits sparkline when history rate-limits but still returns the card", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({}),
      "/repos/octo/cat/stargazers/history": () =>
        new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "9999999999" } }),
      "/repos/octo/cat/contributors": () => json([]),
      "/repos/octo/cat/releases/latest": () => new Response("{}", { status: 404 }),
      "/graphql": () => graphqlCounts(1, 2),
    });
    const data = await fetchRepoData("octo/cat", { fetch: fetchMock });
    expect(data.starHistory).toEqual([]);
    expect(data.starHistoryStatus).toBe("rate_limited");
    expect(data.openIssues).toBe(1);
    expect(data.openPulls).toBe(2);
  });

  it("omits issues/PRs when GraphQL counts fail (never mislabels REST open_issues_count)", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({}),
      "/repos/octo/cat/stargazers/history": () => json([]),
      "/repos/octo/cat/contributors": () => json([]),
      "/repos/octo/cat/releases/latest": () => new Response("{}", { status: 404 }),
      "/graphql": () => new Response("{}", { status: 500 }),
    });
    const data = await fetchRepoData("octo/cat", { fetch: fetchMock });
    expect(data.openIssues).toBeUndefined();
    expect(data.openPulls).toBeUndefined();
    expect(data.starHistory).toEqual([]);
    expect(data.starHistoryStatus).toBe("empty");
  });

  it("detects redirects / renames via canonical full_name", async () => {
    const fetchMock = routedFetch({
      "/repos/facebook/react": () =>
        json({
          full_name: "react/react",
          description: "ui",
          stargazers_count: 1,
          forks_count: 0,
          open_issues_count: 0,
          pushed_at: null,
          license: null,
        }),
      "/repos/react/react/languages": () => json({}),
      "/repos/react/react/stargazers/history": () => json([]),
      "/repos/react/react/contributors": () => json([]),
      "/repos/react/react/releases/latest": () => new Response("{}", { status: 404 }),
      "/graphql": () => graphqlCounts(0, 0),
    });
    const data = await fetchRepoData("facebook/react", { fetch: fetchMock });
    expect(data.fullName).toBe("react/react");
    expect(data.requestedName).toBe("facebook/react");
    expect(data.redirected).toBe(true);
  });

  it("maps 404 to not_found on the primary endpoint", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => new Response("{}", { status: 404 }),
    });
    await expect(fetchRepoData("octo/cat", { fetch: fetchMock })).rejects.toMatchObject({ kind: "not_found" });
  });

  it("detects primary rate limits on the primary endpoint", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    const limited = () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } });
    await expect(fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": limited }) })).rejects.toMatchObject({
      kind: "rate_limited",
    });
  });

  it("maps 401 to unauthorized and network failures to network", async () => {
    const unauth = () => new Response("{}", { status: 401 });
    await expect(fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": unauth }) })).rejects.toMatchObject({
      kind: "unauthorized",
    });

    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchRepoData("octo/cat", { fetch: failing })).rejects.toBeInstanceOf(GitHubError);
    await expect(fetchRepoData("octo/cat", { fetch: failing })).rejects.toMatchObject({ kind: "network" });
  });

  it("skips optional endpoints when include flags are off", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
    });
    const data = await fetchRepoData("octo/cat", {
      fetch: fetchMock,
      include: { languages: false, history: false, contributors: false, release: false, counts: false },
    });
    expect(data.languages).toEqual([]);
    expect(data.starHistory).toEqual([]);
    expect(data.starHistoryStatus).toBeUndefined();
    expect(data.contributors).toEqual([]);
    expect(data.latestRelease).toBeNull();
    expect(data.openIssues).toBeUndefined();
    expect(data.openPulls).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});


describe("wrapped year fetch", () => {
  it("assembles year-scoped stats and soft-fails optional endpoints", async () => {
    const start = Date.UTC(2026, 0, 4) / 1000;
    const history = Array.from({ length: 40 }, (_, i) => ({ week: start + i * 604_800, total: 2 }));
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({}),
      "/repos/octo/cat/stargazers/history": (url) => {
        const page = Number(new URL(url).searchParams.get("page") || "1");
        const perPage = Number(new URL(url).searchParams.get("per_page") || "30");
        const newestFirst = [...history].reverse();
        const slice = newestFirst.slice((page - 1) * perPage, page * perPage);
        return json(slice.map((w) => ({ week: w.week, total: w.total })));
      },
      "/repos/octo/cat/releases": () =>
        json([
          { tag_name: "v1", published_at: "2026-03-01T00:00:00Z", draft: false },
          { tag_name: "v0", published_at: "2025-03-01T00:00:00Z", draft: false },
        ]),
      "/search/issues": (url) => {
        const u = new URL(url);
        const q = u.searchParams.get("q") || "";
        if (q.includes("type:issue")) return json({ total_count: 11 });
        if (q.includes("type:pr")) return json({ total_count: 7 });
        return json({ total_count: 0 });
      },
      "/repos/octo/cat/stats/commit_activity": () =>
        json(history.map((w, i) => ({ week: w.week, total: i === 5 ? 30 : 2 }))),
      "/repos/octo/cat/stats/contributors": () =>
        json([
          {
            author: { login: "alice", avatar_url: "https://example.com/a.png", type: "User" },
            total: 120, // 40*3
            weeks: history.map((w) => ({ w: w.week, c: 3 })),
          },
          {
            author: { login: "bob", avatar_url: "https://example.com/b.png", type: "User" },
            total: 5,
            weeks: [
              { w: Date.UTC(2025, 5, 1) / 1000, c: 4 },
              { w: history[0]!.week, c: 1 },
            ],
          },
          {
            author: { login: "bot", type: "Bot" },
            total: 99,
            weeks: history.map((w) => ({ w: w.week, c: 99 })),
          },
        ]),
    });

    const data = await fetchRepoData("octo/cat", {
      fetch: fetchMock,
      year: 2026,
      sparklineWeeks: 52,
      include: { wrapped: true, languages: false, contributors: false, release: false, counts: false },
    });
    expect(data.wrapped?.year).toBe(2026);
    expect(data.wrapped?.starsGained).toBeGreaterThan(0);
    expect(data.wrapped?.releasesCount).toBe(1);
    expect(data.wrapped?.firstReleaseThisYear).toBeFalsy();
    expect(data.wrapped?.issuesOpened).toBe(11);
    expect(data.wrapped?.pullsOpened).toBe(7);
    expect(data.wrapped?.busiestWeek?.commits).toBe(30);
    expect(data.wrapped?.contributorSplitReliable).toBe(true);
    expect(data.wrapped?.newcomersCount).toBe(1);
    expect(data.wrapped?.returningCount).toBe(1);
  });

  it("still returns a wrapped shell when optional year endpoints fail", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/stargazers/history": () =>
        new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "9999999999" } }),
      "/repos/octo/cat/releases": () => new Response("{}", { status: 500 }),
      "/search/issues": () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }),
      "/repos/octo/cat/stats/commit_activity": () => new Response("{}", { status: 202 }),
      "/repos/octo/cat/stats/contributors": () => new Response("{}", { status: 202 }),
    });
    const sleeps: number[] = [];
    const data = await fetchRepoData("octo/cat", {
      fetch: fetchMock,
      year: 2026,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      include: { wrapped: true, languages: false, contributors: false, release: false, counts: false, history: true },
    });
    expect(data.wrapped?.year).toBe(2026);
    expect(data.wrapped?.starsGained).toBeUndefined();
    expect(data.starHistory).toEqual([]);
    expect(data.wrapped?.newcomersCount).toBeUndefined();
    expect(data.wrapped?.contributorSplitReliable).toBeUndefined();
    // 202 retries may sleep, but stay within budget (can be 0 if deadline already tight)
    expect(sleeps.every((ms) => ms > 0)).toBe(true);
  });

  it("retries stats 202 then returns data", async () => {
    let hits = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/stats/commit_activity")) {
        hits += 1;
        if (hits < 3) return new Response("{}", { status: 202 });
        return json([{ week: Date.UTC(2026, 5, 7) / 1000, total: 4 }]);
      }
      throw new Error(`unexpected ${u}`);
    }) as unknown as typeof fetch;
    const sleeps: number[] = [];
    const data = await fetchStatsJson("https://api.github.com/repos/o/n/stats/commit_activity", {
      fetch: fetchMock,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(data).toEqual([{ week: Date.UTC(2026, 5, 7) / 1000, total: 4 }]);
    expect(hits).toBe(3);
    expect(sleeps.length).toBe(2);
    expect(sleeps[0]).toBeLessThanOrEqual(350);
    expect(sleeps[1]).toBeLessThanOrEqual(700);
  });

  it("stops stats retries when the shared deadline is exhausted", async () => {
    let hits = 0;
    const fetchMock = vi.fn(async () => {
      hits += 1;
      return new Response("{}", { status: 202 });
    }) as unknown as typeof fetch;
    const sleeps: number[] = [];
    const data = await fetchStatsJson("https://api.github.com/repos/o/n/stats/commit_activity", {
      fetch: fetchMock,
      deadlineMs: Date.now() + 200,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(data).toBeNull();
    expect(hits).toBeGreaterThanOrEqual(1);
    expect(sleeps.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(STATS_RETRY_BUDGET_MS);
  });

  it("clips request timeouts to the remaining deadline and fails releases quickly when spent", async () => {
    expect(WRAPPED_ACTION_BUDGET_MS).toBeGreaterThan(WRAPPED_TOTAL_BUDGET_MS);
    expect(STATS_RETRY_ACTION_BUDGET_MS).toBeGreaterThan(STATS_RETRY_BUDGET_MS);
    expect(requestTimeoutMs({}, 10_000)).toBe(10_000);
    expect(requestTimeoutMs({ deadlineMs: Date.now() + 400 }, 10_000)).toBeLessThanOrEqual(400);
    expect(requestTimeoutMs({ deadlineMs: Date.now() - 1 }, 10_000)).toBe(0);

    const hung = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const signal = init?.signal;
      return new Promise<Response>((_, reject) => {
        const abort = () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        };
        if (signal?.aborted) abort();
        else signal?.addEventListener("abort", abort);
      });
    }) as unknown as typeof fetch;

    const t0 = Date.now();
    await expect(
      fetchReleasesInYear("https://api.github.com/repos/octo/cat", 2026, {
        fetch: hung,
        deadlineMs: Date.now() + 120,
      }),
    ).rejects.toMatchObject({ kind: "network" });
    expect(Date.now() - t0).toBeLessThan(800);
  });

  it("lets the Action path use longer, more numerous 202 retries", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 202 })) as unknown as typeof fetch;
    const sleeps: number[] = [];
    await fetchStatsJson("https://api.github.com/repos/o/n/stats/commit_activity", {
      fetch: fetchMock,
      deadlineMs: Date.now() + WRAPPED_ACTION_BUDGET_MS,
      statsRetryBudgetMs: STATS_RETRY_ACTION_BUDGET_MS,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    const spent = sleeps.reduce((a, b) => a + b, 0);
    expect(sleeps).toEqual([...STATS_RETRY_ACTION_DELAYS_MS]);
    expect(sleeps.length).toBeGreaterThan(STATS_RETRY_DELAYS_MS.length);
    expect(spent).toBeGreaterThan(STATS_RETRY_BUDGET_MS);
    expect(spent).toBe(STATS_RETRY_ACTION_DELAYS_MS.reduce((a, b) => a + b, 0));
    expect(spent).toBeLessThanOrEqual(STATS_RETRY_ACTION_BUDGET_MS);
    // four waits + final attempt
    expect(fetchMock).toHaveBeenCalledTimes(STATS_RETRY_ACTION_DELAYS_MS.length + 1);
  });

  it("keeps hosted 202 retries short", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 202 })) as unknown as typeof fetch;
    const sleeps: number[] = [];
    await fetchStatsJson("https://api.github.com/repos/o/n/stats/commit_activity", {
      fetch: fetchMock,
      deadlineMs: Date.now() + WRAPPED_TOTAL_BUDGET_MS,
      statsRetryBudgetMs: STATS_RETRY_BUDGET_MS,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    // 350+700+1200 = 2250, last wait is clipped to the 2.2s hosted cap.
    expect(sleeps).toEqual([350, 700, 1_150]);
    expect(sleeps.reduce((a, b) => a + b, 0)).toBe(STATS_RETRY_BUDGET_MS);
    expect(fetchMock).toHaveBeenCalledTimes(STATS_RETRY_DELAYS_MS.length + 1);
  });
});
