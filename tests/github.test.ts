import { describe, expect, it, vi } from "vitest";
import { fetchRepoData, GitHubError, languagesToShares } from "../src/github.js";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

const repoBody = {
  full_name: "octo/cat",
  description: "desc",
  stargazers_count: 10,
  forks_count: 2,
  open_issues_count: 3,
  pushed_at: "2026-01-01T00:00:00Z",
};

function routedFetch(routes: Record<string, () => Response>) {
  return vi.fn(async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    const handler = routes[path];
    if (!handler) throw new Error(`unexpected ${path}`);
    return handler();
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

describe("fetchRepoData", () => {
  it("maps API data and sends the token", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({ TypeScript: 750, CSS: 250 }),
    });
    const data = await fetchRepoData("octo/cat", { token: "t0ken", fetch: fetchMock });
    expect(data).toMatchObject({ fullName: "octo/cat", stars: 10, forks: 2, openIssues: 3, description: "desc" });
    expect(data.languages[0]).toEqual({ name: "TypeScript", percent: 75 });
    const init = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t0ken");
  });

  it("does not send an Authorization header without a token", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => json({}),
    });
    await fetchRepoData("octo/cat", { fetch: fetchMock });
    const init = (fetchMock as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("survives a failing languages endpoint", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => json(repoBody),
      "/repos/octo/cat/languages": () => new Response("boom", { status: 500 }),
    });
    const data = await fetchRepoData("octo/cat", { fetch: fetchMock });
    expect(data.languages).toEqual([]);
  });

  it("maps 404 to not_found", async () => {
    const fetchMock = routedFetch({
      "/repos/octo/cat": () => new Response("{}", { status: 404 }),
      "/repos/octo/cat/languages": () => new Response("{}", { status: 404 }),
    });
    await expect(fetchRepoData("octo/cat", { fetch: fetchMock })).rejects.toMatchObject({ kind: "not_found" });
  });

  it("detects primary and secondary rate limits", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    const limited = () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": limited, "/repos/octo/cat/languages": limited }) }),
    ).rejects.toMatchObject({ kind: "rate_limited" });

    const tooMany = () => new Response("{}", { status: 429 });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": tooMany, "/repos/octo/cat/languages": tooMany }) }),
    ).rejects.toMatchObject({ kind: "rate_limited" });
  });

  it("maps 401 to unauthorized and network failures to network", async () => {
    const unauth = () => new Response("{}", { status: 401 });
    await expect(
      fetchRepoData("octo/cat", { fetch: routedFetch({ "/repos/octo/cat": unauth, "/repos/octo/cat/languages": unauth }) }),
    ).rejects.toMatchObject({ kind: "unauthorized" });

    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchRepoData("octo/cat", { fetch: failing })).rejects.toBeInstanceOf(GitHubError);
    await expect(fetchRepoData("octo/cat", { fetch: failing })).rejects.toMatchObject({ kind: "network" });
  });
});
