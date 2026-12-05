import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileNameForRepo, readInputs, run } from "../src/action/run.js";

const okFetch = (async (url: string | URL | Request) => {
  const u = String(url);
  if (u.includes("/graphql")) {
    return new Response(JSON.stringify({ data: { repository: { issues: { totalCount: 0 }, pullRequests: { totalCount: 0 } } } }), { status: 200 });
  }
  const path = new URL(u).pathname;
  if (path.endsWith("/languages")) return new Response(JSON.stringify({ Go: 10 }), { status: 200 });
  if (path.includes("/stargazers/history")) return new Response(JSON.stringify([]), { status: 200 });
  if (path.endsWith("/contributors")) return new Response(JSON.stringify([]), { status: 200 });
  if (path.endsWith("/releases/latest")) return new Response("{}", { status: 404 });
  if (path.endsWith("/releases")) return new Response(JSON.stringify([]), { status: 200 });
  if (path.startsWith("/search/issues")) return new Response(JSON.stringify({ total_count: 0 }), { status: 200 });
  if (path.endsWith("/stats/commit_activity") || path.endsWith("/stats/contributors")) return new Response(JSON.stringify([]), { status: 200 });
  return new Response(
    JSON.stringify({
      full_name: path.replace("/repos/", ""),
      description: "x",
      stargazers_count: 1,
      forks_count: 0,
      open_issues_count: 0,
      pushed_at: null,
      license: { spdx_id: "MIT" },
    }),
    { status: 200 },
  );
}) as unknown as typeof fetch;

describe("action", () => {
  it("builds file names that distinguish layout and year", () => {
    expect(fileNameForRepo("octo/cat")).toBe("octo__cat.svg");
    expect(fileNameForRepo("octo/cat", { layout: "wrapped", year: 2026 })).toBe("octo__cat__wrapped-2026.svg");
    expect(fileNameForRepo("octo/cat", { layout: "wrapped-og", year: 2026 })).toBe("octo__cat__wrapped-og-2026.svg");
    expect(fileNameForRepo("octo/cat", { layout: "cover" })).toBe("octo__cat__cover.svg");
    expect(fileNameForRepo("octo/cat", { layout: "cover-og" })).toBe("octo__cat__cover-og.svg");
  });

  it("reads inputs from INPUT_* variables including story options", () => {
    const inputs = readInputs({
      INPUT_REPOS: "a/b, c/d\ne/f",
      INPUT_THEME: "aurora",
      INPUT_LAYOUT: "compact",
      INPUT_TITLE_MODE: "both",
      INPUT_YEAR: "2025",
      INPUT_SHOW: "contributors",
      INPUT_OPTIONS: "?hide_border=true",
      "INPUT_OUTPUT-DIR": "out",
      INPUT_COMMIT: "false",
    });
    expect(inputs.repos).toEqual(["a/b", "c/d", "e/f"]);
    expect(inputs.outputDir).toBe("out");
    expect(inputs.commit).toBe(false);
    expect(inputs.query.get("theme")).toBe("aurora");
    expect(inputs.query.get("layout")).toBe("compact");
    expect(inputs.query.get("title_mode")).toBe("both");
    expect(inputs.query.get("year")).toBe("2025");
    expect(inputs.query.get("show")).toBe("contributors");
    expect(inputs.query.get("hide_border")).toBe("true");
  });

  it("requires repos and validates them", () => {
    expect(() => readInputs({})).toThrow();
    expect(() => readInputs({ INPUT_REPOS: "not-a-repo" })).toThrow();
  });

  it("renders every repo to disk and commits only when something changed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rbc-"));
    const calls: string[][] = [];
    const written = await run(
      { INPUT_REPOS: "a/b,c/d", INPUT_THEME: "dark", GITHUB_WORKSPACE: dir, INPUT_TOKEN: "x" },
      {
        fetch: okFetch,
        log: () => {},
        git: (args) => {
          calls.push(args);
          return args[0] === "status" ? " A cards/a__b.svg\n" : "";
        },
      },
    );
    expect(written).toHaveLength(2);
    expect(readdirSync(join(dir, "cards")).sort()).toEqual(["a__b.svg", "c__d.svg"]);
    expect(readFileSync(written[0]!, "utf8")).toContain("#0d1117");
    expect(calls.map((c) => c.find((a) => ["add", "commit", "push"].includes(a)))).toContain("commit");
    expect(calls.some((c) => c[0] === "push")).toBe(true);
  });

  it("skips the commit when nothing changed or commit=false", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rbc-"));
    const calls: string[][] = [];
    await run(
      { INPUT_REPOS: "a/b", GITHUB_WORKSPACE: dir },
      { fetch: okFetch, log: () => {}, git: (args) => (calls.push(args), "") },
    );
    expect(calls.some((c) => c.includes("commit"))).toBe(false);

    const calls2: string[][] = [];
    await run(
      { INPUT_REPOS: "a/b", INPUT_COMMIT: "false", GITHUB_WORKSPACE: dir },
      { fetch: okFetch, log: () => {}, git: (args) => (calls2.push(args), "") },
    );
    expect(calls2).toHaveLength(0);
  });

  it("emits both wrapped and wrapped-og SVGs in a single Wrapped run", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rbc-wrap-"));
    const written = await run(
      {
        INPUT_REPOS: "a/b",
        INPUT_LAYOUT: "wrapped",
        INPUT_YEAR: "2026",
        INPUT_COMMIT: "false",
        GITHUB_WORKSPACE: dir,
        INPUT_TOKEN: "x",
      },
      { fetch: okFetch, log: () => {}, now: () => new Date("2026-12-04T00:00:00Z") },
    );
    expect(written).toHaveLength(2);
    expect(readdirSync(join(dir, "cards")).sort()).toEqual([
      "a__b__wrapped-2026.svg",
      "a__b__wrapped-og-2026.svg",
    ]);
    expect(readFileSync(written[0]!, "utf8")).toContain("REPO WRAPPED");
    expect(readFileSync(written[1]!, "utf8")).toContain("REPO WRAPPED");
  });
});
