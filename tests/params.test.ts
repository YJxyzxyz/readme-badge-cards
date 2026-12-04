import { describe, expect, it } from "vitest";
import { ParamError, parseCardRequest, parseOptions, parseRepo } from "../src/params.js";

describe("parseRepo", () => {
  it("accepts owner/name", () => {
    expect(parseRepo("facebook/react")).toBe("facebook/react");
    expect(parseRepo("a.b-c_d/e.f")).toBe("a.b-c_d/e.f");
  });
  it.each([undefined, "", "react", "a/b/c", "a b/c", "../etc/passwd", "a/<b>"])("rejects %j", (input) => {
    expect(() => parseRepo(input)).toThrow(ParamError);
  });
});

describe("parseOptions", () => {
  it("has sensible defaults", () => {
    const o = parseOptions(new URLSearchParams());
    expect(o.theme).toBe("light");
    expect(o.hide.size).toBe(0);
    expect(o.langsCount).toBe(4);
    expect(o.hideBorder).toBe(false);
  });
  it("parses hide, theme, numbers and colours", () => {
    const o = parseOptions(new URLSearchParams("theme=Dark&hide=issues, forks&langs_count=99&hide_border=true&radius=-3&bg_color=0d1117"));
    expect(o.theme).toBe("dark");
    expect([...o.hide].sort()).toEqual(["forks", "issues"]);
    expect(o.langsCount).toBe(6);
    expect(o.hideBorder).toBe(true);
    expect(o.radius).toBe(0);
    expect(o.colors.background).toBe("#0d1117");
  });
  it("rejects unknown hide values and bad colours", () => {
    expect(() => parseOptions(new URLSearchParams("hide=bogus"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("bg_color=notacolor"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("langs_count=abc"))).toThrow(ParamError);
  });
  it("accepts plain objects (Vercel-style query)", () => {
    expect(parseOptions({ theme: ["aurora", "x"], hide: "stars" }).theme).toBe("aurora");
  });
});

describe("parseCardRequest", () => {
  it("clamps cache_seconds", () => {
    expect(parseCardRequest(new URLSearchParams("repo=a/b&cache_seconds=1")).cacheSeconds).toBe(1800);
    expect(parseCardRequest(new URLSearchParams("repo=a/b&cache_seconds=99999999")).cacheSeconds).toBe(172_800);
    expect(parseCardRequest(new URLSearchParams("repo=a/b")).cacheSeconds).toBe(14_400);
  });
});
