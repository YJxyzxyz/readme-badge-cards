import { describe, expect, it, vi } from "vitest";
import { fetchRepoData, GitHubError, languagesToShares, normaliseStarHistory } from "../src/github.js";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

const repoBody = {
  full_name: "octo/cat",
  description: "desc",
  stargazers_count: 10,
  forks_count: 2,
  open_issues_count: 3,
  pushed_at: "2026-01-01T00:00:00Z",
  license: { spdx_id: "MIT" },
};

function routedFetch(routes: Record<string, (url: string) => Response>) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    const path = new URL(u).pathname + (new URL(u).search || "");
    const pathOnly = new URL(u).pathname;
    const handler = routes[path] ?? routes[pathOnly];
    if (!handler) throw new Error(`unexpected ${path}`);
    return handler(u);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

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

describe("normaliseStarHistory", () => {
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
});

describe("fetchRepoData", () => {
  it("maps API data, story fields, and sends the token", async () => {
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
    });
    const data = await fetchRepoData("octo/cat", { token: "t0ken", fetch: fetchMock, sparklineWeeks: 26 });
    expect(data).toMatchObject({
      fullName: "octo/cat",
      requestedName: "octo/cat",
      redirected: false,
      stars: 10,
      forks: 2,
      openIssues: 3,
      description: "desc",
      license: "MIT",
      latestRelease: "v1.0.0",
    });
    expect(data.languages[0]).toEqual({ name: "TypeScript", percent: 75 });
    expect(data.starHistory).toEqual([
      { week: 100, total: 2 },
      { week: 200, total: 4 },
    ]);
    expect(data.contributors).toEqual([{ login: "alice", avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4" }]);
    const init = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t0ken");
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
    });
    const data = await fetchRepoData("facebook/react", { fetch: fetchMock });
    expect(data.fullName).toBe("react/react");
    expect(data.requestedName).toBe("facebook/react");
    expect(data.redirected).toBe(true);
    expect(data.latestRelease).toBeNull();
  });

  it("does not send an Authorization header without a token", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({}),
      "/repos/octo/cat/stargazers/history": () => json([]),
      "/repos/octo/cat/contributors": () => json([]),
      "/repos/octo/cat/releases/latest": () => new Response("{}", { status: 404 }),
    });
    await fetchRepoData("octo/cat", { fetch: fetchMock });
    const init = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("survives a failing languages endpoint", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => new Response("boom", { status: 500 }),
      "/repos/octo/cat/stargazers/history": () => json([]),
      "/repos/octo/cat/contributors": () => json([]),
      "/repos/octo/cat/releases/latest": () => new Response("{}", { status: 404 }),
    });
    const data = await fetchRepoData("octo/cat", { fetch: fetchMock });
    expect(data.languages).toEqual([]);
  });

  it("maps 404 to not_found", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => new Response("{}", { status: 404 }),
    });
    await expect(fetchRepoData("octo/cat", { fetch: fetchMock })).rejects.toMatchObject({ kind: "not_found" });
  });

  it("detects primary and secondary rate limits", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    const limited = () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": limited }) }),
    ).rejects.toMatchObject({ kind: "rate_limited" });

    const tooMany = () => new Response("{}", { status: 429 });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": tooMany }) }),
    ).rejects.toMatchObject({ kind: "rate_limited" });
  });

  it("maps 401 to unauthorized and network failures to network", async () => {
    const unauth = () => new Response("{}", { status: 401 });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": unauth }) }),
    ).rejects.toMatchObject({ kind: "unauthorized" });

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
      include: { languages: false, history: false, contributors: false, release: false },
    });
    expect(data.languages).toEqual([]);
    expect(data.starHistory).toEqual([]);
    expect(data.contributors).toEqual([]);
    expect(data.latestRelease).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
