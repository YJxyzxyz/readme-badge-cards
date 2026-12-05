import { describe, expect, it } from "vitest";
import { handleCardRequest } from "../src/service.js";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, ...init });

const okFetch = (async (url: string | URL | Request) => {
  const path = new URL(String(url)).pathname;
  if (path.endsWith("/languages")) return json({ TypeScript: 100 });
  if (path.includes("/stargazers/history")) return json([{ week: 100, total: 2 }, { week: 200, total: 3 }]);
  if (path.endsWith("/contributors")) return json([{ login: "a", type: "User", avatar_url: "https://example.com/a.png" }]);
  if (path.endsWith("/releases/latest")) return json({ tag_name: "v1" });
  return json({
    full_name: "octo/cat",
    description: "A cat",
    stargazers_count: 5,
    forks_count: 1,
    open_issues_count: 0,
    pushed_at: "2026-12-01T00:00:00Z",
    license: { spdx_id: "MIT" },
  });
}) as unknown as typeof fetch;

const now = () => new Date("2026-12-04T00:00:00Z");

describe("handleCardRequest", () => {
  it("returns an SVG card with caching and redirect headers", async () => {
    const res = await handleCardRequest(new URLSearchParams("repo=octo/cat&theme=dark"), { fetch: okFetch, now });
    expect(res.status).toBe(200);
    expect(res.headers["Content-Type"]).toContain("image/svg+xml");
    expect(res.headers["Cache-Control"]).toContain("s-maxage=14400");
    expect(res.headers["Cache-Control"]).toContain("stale-while-revalidate");
    expect(res.headers["X-RBC-Canonical"]).toBe("octo/cat");
    expect(res.headers["X-RBC-Redirected"]).toBe("false");
    expect(res.body).toContain("octo/cat");
    expect(res.body).toContain("#0d1117");
    expect(res.body).toContain("MIT");
  });

  it("answers invalid input with a short-lived error card", async () => {
    const res = await handleCardRequest(new URLSearchParams("repo=nope"), { fetch: okFetch });
    expect(res.status).toBe(200);
    expect(res.body).toContain("Invalid request");
    expect(res.headers["Cache-Control"]).toContain("max-age=60");
  });

  it("answers missing repos with an error card in the requested theme", async () => {
    const notFound = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    const res = await handleCardRequest(new URLSearchParams("repo=octo/missing&theme=dark"), { fetch: notFound });
    expect(res.body).toContain("Repository not found");
    expect(res.body).toContain("#0d1117");
  });

  it("answers rate limits with an error card", async () => {
    const limited = (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch;
    const res = await handleCardRequest(new URLSearchParams("repo=octo/cat"), { fetch: limited });
    expect(res.body).toContain("Rate limit exceeded");
  });

  it("never throws on unexpected failures", async () => {
    const broken = (async () => {
      throw new Error("kaboom");
    }) as unknown as typeof fetch;
    const res = await handleCardRequest(new URLSearchParams("repo=octo/cat"), { fetch: broken });
    expect(res.status).toBe(200);
    expect(res.body).toContain("<svg");
  });
});
