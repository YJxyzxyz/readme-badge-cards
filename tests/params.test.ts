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
    expect(o.show.size).toBe(0);
    expect(o.langsCount).toBe(4);
    expect(o.hideBorder).toBe(false);
    expect(o.titleMode).toBe("canonical");
    expect(o.layout).toBe("default");
    expect(o.sparklineWeeks).toBe(26);
    expect(o.contributorsCount).toBe(5);
  });
  it("parses hide, show, theme, layout, title_mode, numbers and colours", () => {
    const o = parseOptions(
      new URLSearchParams(
        "theme=Dark&layout=hero&title_mode=both&hide=issues,forks,sparkline,prs&show=contributors&langs_count=99&sparkline_weeks=52&contributors_count=8&hide_border=true&radius=-3&bg_color=0d1117",
      ),
    );
    expect(o.theme).toBe("dark");
    expect(o.layout).toBe("hero");
    expect(o.titleMode).toBe("both");
    expect([...o.hide].sort()).toEqual(["forks", "issues", "prs", "sparkline"]);
    expect([...o.show]).toEqual(["contributors"]);
    expect(o.langsCount).toBe(6);
    expect(o.sparklineWeeks).toBe(52);
    expect(o.contributorsCount).toBe(8);
    expect(o.hideBorder).toBe(true);
    expect(o.radius).toBe(0);
    expect(o.colors.background).toBe("#0d1117");
  });
  it("rejects unknown hide/show values, bad colours and bad enums", () => {
    expect(() => parseOptions(new URLSearchParams("hide=bogus"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("show=nope"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("bg_color=notacolor"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("langs_count=abc"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("title_mode=alias"))).toThrow(ParamError);
    expect(() => parseOptions(new URLSearchParams("layout=ultrawide"))).toThrow(ParamError);
  });
  it("accepts plain objects (Vercel-style query)", () => {
    expect(parseOptions({ theme: ["aurora", "x"], hide: "stars" }).theme).toBe("aurora");
  });
  it("accepts layout=wrapped, wrapped-og and year", () => {
    expect(parseOptions(new URLSearchParams("layout=wrapped&year=2024")).layout).toBe("wrapped");
    expect(parseOptions(new URLSearchParams("layout=wrapped-og")).layout).toBe("wrapped-og");
    expect(parseOptions(new URLSearchParams("year=1999")).year).toBe(2008);
  });
});

describe("parseCardRequest", () => {
  it("clamps cache_seconds", () => {
    expect(parseCardRequest(new URLSearchParams("repo=a/b&cache_seconds=1")).cacheSeconds).toBe(1800);
    expect(parseCardRequest(new URLSearchParams("repo=a/b&cache_seconds=99999999")).cacheSeconds).toBe(172_800);
    expect(parseCardRequest(new URLSearchParams("repo=a/b")).cacheSeconds).toBe(14_400);
  });
});
