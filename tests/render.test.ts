import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { renderCard, renderErrorCard, themeNames, resolveTheme, normalizeHex } from "../src/core/index.js";
import type { RepoData } from "../src/core/index.js";
import { fixtureBigRepo, fixtureQuietRepo, fixtureRepo, FIXTURE_NOW } from "../scripts/fixtures.js";

const rasterise = (svg: string) => new Resvg(svg).render();

describe("renderCard", () => {
  it("is pure: same input gives byte-identical output", () => {
    expect(renderCard(fixtureRepo, { theme: "dark" }, FIXTURE_NOW)).toBe(renderCard(fixtureRepo, { theme: "dark" }, FIXTURE_NOW));
  });

  it("contains the repo data", () => {
    const svg = renderCard(fixtureRepo, {}, FIXTURE_NOW);
    expect(svg).toContain("YJxyzxyz/readme-badge-cards");
    expect(svg).toContain("1.3k");
    expect(svg).toContain(">96<");
    expect(svg).toContain("TypeScript 78.4%");
    expect(svg).toContain("Pushed 2 days ago");
    expect(svg).toContain("Beautiful, themeable SVG repo cards");
  });

  it.each(themeNames)("renders a valid, rasterisable SVG with the %s theme", (theme) => {
    const svg = renderCard(fixtureBigRepo, { theme }, FIXTURE_NOW);
    expect(svg.startsWith("<svg ")).toBe(true);
    const img = rasterise(svg);
    expect(img.width).toBe(495);
    expect(img.height).toBeGreaterThan(100);
  });

  it("escapes hostile input", () => {
    const evil: RepoData = {
      ...fixtureRepo,
      fullName: `a/<img onerror="x">`,
      description: `</text><script>alert(1)</script>`,
      languages: [{ name: `"><script>`, percent: 100 }],
    };
    const svg = renderCard(evil, {}, FIXTURE_NOW);
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("<img");
    rasterise(svg);
  });

  it("honours `hide`", () => {
    const svg = renderCard(fixtureRepo, { hide: new Set(["description", "languages", "issues", "activity"]) }, FIXTURE_NOW);
    expect(svg).not.toContain("Beautiful");
    expect(svg).not.toContain("TypeScript");
    expect(svg).not.toContain("Pushed");
    expect(svg).toContain("1.3k");
  });

  it("makes the card shorter when sections are hidden", () => {
    const height = (svg: string) => Number(/height="(\d+)"/.exec(svg)![1]);
    const full = height(renderCard(fixtureRepo, {}, FIXTURE_NOW));
    const slim = height(renderCard(fixtureRepo, { hide: new Set(["description", "languages"]) }, FIXTURE_NOW));
    expect(slim).toBeLessThan(full);
  });

  it("copes with empty repos (no languages, no description, no activity)", () => {
    const svg = renderCard({ fullName: "a/b", stars: 0, forks: 0, languages: [] }, {}, FIXTURE_NOW);
    expect(rasterise(svg).width).toBe(495);
  });

  it("limits the language legend to langsCount and adds an 'Other' bar segment", () => {
    const svg = renderCard(fixtureBigRepo, { langsCount: 2 }, FIXTURE_NOW);
    expect(svg).toContain("JavaScript");
    expect(svg).toContain("TypeScript");
    expect(svg).not.toContain("HTML 5.2%");
    expect(svg).toContain("#6e7681"); // “Other” segment
  });

  it("applies colour overrides and hide-border", () => {
    const svg = renderCard(fixtureRepo, { colors: { background: "#123456", title: "ff00ff" }, hideBorder: true }, FIXTURE_NOW);
    expect(svg).toContain("#123456");
    expect(svg).toContain("#ff00ff");
    expect(svg).not.toContain('fill="none" stroke');
  });

  it("uses a gradient for the aurora theme", () => {
    expect(renderCard(fixtureRepo, { theme: "aurora" }, FIXTURE_NOW)).toContain("linearGradient");
  });

  it("falls back to the light theme for unknown names", () => {
    expect(resolveTheme("does-not-exist").name).toBe("light");
  });

  it("renders the quiet fixture (null description, no languages)", () => {
    const svg = renderCard(fixtureQuietRepo, { theme: "minimal" }, FIXTURE_NOW);
    expect(svg).toContain("Pushed 2 years ago");
  });
});

describe("renderErrorCard", () => {
  it("renders a rasterisable card with title and escaped message", () => {
    const svg = renderErrorCard("Oops <b>", "Something & more", { theme: "dark" });
    expect(svg).toContain("Oops &lt;b&gt;");
    expect(svg).toContain("Something &amp; more");
    rasterise(svg);
  });
});

describe("normalizeHex", () => {
  it.each([
    ["fff", "#fff"],
    ["#0969DA", "#0969da"],
    ["12345678", "#12345678"],
  ])("%s → %s", (input, expected) => expect(normalizeHex(input)).toBe(expected));
  it.each(["", "xyz", "12345", "#12", "red;"])("rejects %j", (input) => expect(normalizeHex(input)).toBeUndefined());
});
