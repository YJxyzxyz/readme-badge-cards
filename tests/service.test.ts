import { describe, expect, it } from "vitest";
import { handleCardRequest } from "../src/service.js";
import { handleCardPngRequest } from "../src/png.js";
import { handleSharePageRequest } from "../src/share-page.js";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, ...init });

const okFetch = (async (url: string | URL | Request) => {
  const u = String(url);
  if (u.includes("/graphql")) {
    return json({ data: { repository: { issues: { totalCount: 2 }, pullRequests: { totalCount: 1 } } } });
  }
  const path = new URL(u).pathname;
  if (path.endsWith("/languages")) return json({ TypeScript: 100 });
  if (path.includes("/stargazers/history")) return json([{ week: 100, total: 2 }, { week: 200, total: 3 }]);
  if (path.endsWith("/contributors")) return json([{ login: "a", type: "User", avatar_url: "https://example.com/a.png" }]);
  if (path.endsWith("/releases/latest")) return json({ tag_name: "v1" });
  if (path.endsWith("/releases")) return json([{ tag_name: "v1", published_at: "2026-02-01T00:00:00Z", draft: false }]);
  if (path.startsWith("/search/issues")) return json({ total_count: 4 });
  if (path.endsWith("/stats/commit_activity")) return json([{ week: Date.UTC(2026, 5, 7) / 1000, total: 9 }]);
  if (path.endsWith("/stats/contributors")) return json([]);
  return json({
    full_name: "octo/cat",
    description: "A cat",
    stargazers_count: 5,
    forks_count: 1,
    open_issues_count: 9,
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
    expect(res.headers["X-RBC-Canonical"]).toBe("octo/cat");
    expect(res.headers["X-RBC-Redirected"]).toBe("false");
    expect(res.body).toContain("octo/cat");
    expect(res.body).toContain("#0d1117");
    expect(res.body).toContain("MIT");
    expect(res.body).toContain("2 issues");
    expect(res.body).toContain("1 PR");
  });

  it("answers invalid input with a short-lived error card", async () => {
    const res = await handleCardRequest(new URLSearchParams("repo=nope"), { fetch: okFetch });
    expect(res.status).toBe(200);
    expect(res.body).toContain("Invalid request");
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

  it("renders Repo Wrapped for layout=wrapped", async () => {
    const res = await handleCardRequest(new URLSearchParams("repo=octo/cat&layout=wrapped&theme=aurora&year=2026"), {
      fetch: okFetch,
      now,
    });
    expect(res.status).toBe(200);
    expect(res.body).toContain("REPO WRAPPED");
    expect(res.body).toContain("2026");
    expect(res.body).toContain("octo/cat");
  });
});

describe("handleCardPngRequest / share page", () => {
  it("rasterises a wrapped-og card to PNG", async () => {
    const res = await handleCardPngRequest(
      new URLSearchParams("repo=octo/cat&layout=wrapped-og&theme=aurora&year=2026"),
      { fetch: okFetch, now },
    );
    expect(res.status).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/png");
    expect(res.body.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(res.body.byteLength).toBeGreaterThan(1_000);
  });

  it("returns HTTP 500 (not a 200 1×1 PNG) when rasterising fails", async () => {
    const res = await handleCardPngRequest(
      new URLSearchParams("repo=octo/cat&layout=wrapped-og&theme=aurora&year=2026"),
      {
        fetch: okFetch,
        now,
        rasterize: () => {
          throw new Error("resvg missing");
        },
      },
    );
    expect(res.status).toBe(500);
    expect(res.status).not.toBe(200);
    expect(res.headers["Content-Type"]).toContain("text/plain");
    expect(res.body.toString("utf8")).toContain("Could not render PNG.");
    // Classic 1×1 PNG signature+payload must not be returned as a "success".
    expect(res.body.byteLength).toBeGreaterThan(1);
    expect(res.body.subarray(0, 8).toString("hex")).not.toBe("89504e470d0a1a0a");
  });

  it("builds a share page with og:image pointing at the PNG endpoint (cover by default)", () => {
    const res = handleSharePageRequest(new URLSearchParams("repo=octo/cat&theme=aurora"));
    expect(res.status).toBe(200);
    expect(res.headers["Content-Type"]).toContain("text/html");
    expect(res.body).toContain('property="og:image"');
    expect(res.body).toContain("/api/card.png?");
    expect(res.body).toContain("layout=cover-og");
    expect(res.body).toContain("repo=octo%2Fcat");
    expect(res.body).toContain('name="twitter:card" content="summary_large_image"');
    // og:image is server-rendered — not injected by client JS
    expect(res.body.indexOf('property="og:image"')).toBeLessThan(res.body.indexOf("<body"));
  });

  it("uses structure-specific cover shape motion on the share page (not whole-card wipe)", () => {
    const split = handleSharePageRequest(new URLSearchParams("repo=lukeed/clsx&layout=cover-og"));
    expect(split.body).toContain('data-structure="split"');
    expect(split.body).toContain("data-rbc-inline-svg");
    expect(split.body).toContain("prefers-reduced-motion");
    expect(split.body).toContain("field-open");
    expect(split.body).toContain("deck-rise");
    expect(split.body).toContain("gap-cut");
    expect(split.body).toContain(".rbc-field");
    expect(split.body).toContain(".rbc-deck");
    expect(split.body).toContain(".rbc-gap");

    const severed = handleSharePageRequest(new URLSearchParams("repo=debug-js/debug&structure=severed"));
    expect(severed.body).toContain('data-structure="severed"');
    expect(severed.body).toContain("gap-cut");

    const volume = handleSharePageRequest(new URLSearchParams("repo=markedjs/marked&layout=cover"));
    expect(volume.body).toContain('data-structure="volume"');
    expect(volume.body).toContain("cols-grow");
  });

  it("keeps Wrapped share pages when layout=wrapped is requested", () => {
    const res = handleSharePageRequest(new URLSearchParams("repo=octo/cat&theme=aurora&year=2026&layout=wrapped"));
    expect(res.body).toContain("layout=wrapped-og");
    expect(res.body).toContain("Repo Wrapped");
  });
});
