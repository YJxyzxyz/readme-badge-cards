import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import {
  renderCard,
  renderErrorCard,
  themeNames,
  resolveTheme,
  normalizeHex,
  resolveTitle,
  buildSparklineSeries,
  recentStarsFromHistory,
  CARD_WIDTH_COMPACT,
  CARD_WIDTH_DEFAULT,
  CARD_WIDTH_HERO,
  CARD_WIDTH_WIDE,
  pushedDateBlockWidth,
  pushedDateFitsOnStatsRow,
  statItemWidth,
  statRowGap,
  statsRowWidth,
} from "../src/core/index.js";
import type { RepoData } from "../src/core/index.js";
import { fixtureBigRepo, fixtureQuietRepo, fixtureRepo, FIXTURE_NOW } from "../scripts/fixtures.js";

const rasterise = (svg: string) => new Resvg(svg).render();

describe("renderCard", () => {
  it("is pure: same input gives byte-identical output", () => {
    expect(renderCard(fixtureRepo, { theme: "dark" }, FIXTURE_NOW)).toBe(renderCard(fixtureRepo, { theme: "dark" }, FIXTURE_NOW));
  });

  it("contains the repo data and story blocks", () => {
    const svg = renderCard(fixtureRepo, {}, FIXTURE_NOW);
    expect(svg).toContain("YJxyzxyz/readme-badge-cards");
    expect(svg).toContain("1.3k stars");
    expect(svg).toContain("96 forks");
    expect(svg).toContain("7 issues");
    expect(svg).toContain("3 PRs");
    expect(svg).toContain("TypeScript 78.4%");
    expect(svg).toContain("Pushed Dec 2, 2026");
    expect(svg).toContain("MIT");
    expect(svg).toContain("v0.2.0");
    expect(svg).toContain("stars · last ~4 weeks");
    expect(svg).toContain("Contributors");
  });

  it.each(themeNames)("renders a valid, rasterisable SVG with the %s theme", (theme) => {
    const svg = renderCard(fixtureBigRepo, { theme }, FIXTURE_NOW);
    expect(svg.startsWith("<svg ")).toBe(true);
    const img = rasterise(svg);
    expect(img.width).toBe(495);
    expect(img.height).toBeGreaterThan(100);
  });

  it("renders a narrower compact layout", () => {
    const svg = renderCard(fixtureRepo, { layout: "compact", theme: "dark" }, FIXTURE_NOW);
    expect(svg).toContain(`width="${CARD_WIDTH_COMPACT}"`);
    expect(rasterise(svg).width).toBe(CARD_WIDTH_COMPACT);
  });

  it("honours title_mode for redirected repos", () => {
    expect(renderCard(fixtureBigRepo, { titleMode: "canonical" }, FIXTURE_NOW)).toContain("react/react");
    expect(renderCard(fixtureBigRepo, { titleMode: "requested" }, FIXTURE_NOW)).toContain("facebook/react");
    const both = renderCard(fixtureBigRepo, { titleMode: "both" }, FIXTURE_NOW);
    expect(both).toContain("react/react");
    expect(both).toContain("was facebook/react");
  });

  it("escapes hostile input", () => {
    const evil: RepoData = {
      ...fixtureRepo,
      fullName: `a/<img onerror="x">`,
      description: `</text><script>alert(1)</script>`,
      languages: [{ name: `"><script>`, percent: 100 }],
      license: `MIT<script>`,
      latestRelease: `v1"</text>`,
      contributors: [{ login: `x<svg>` }],
    };
    const svg = renderCard(evil, {}, FIXTURE_NOW);
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("<img ");
    expect(svg).toContain("onerror=&quot;"); // attribute text is escaped, not executable
    rasterise(svg);
  });

  it("honours `hide` for story blocks", () => {
    const svg = renderCard(
      fixtureRepo,
      { hide: new Set(["description", "languages", "issues", "activity", "sparkline", "contributors", "license", "release"]) },
      FIXTURE_NOW,
    );
    expect(svg).not.toContain("Open-source project story");
    expect(svg).not.toContain("TypeScript");
    expect(svg).not.toContain("Pushed");
    expect(svg).not.toContain("stars · last");
    expect(svg).not.toContain("Contributors");
    expect(svg).not.toContain("MIT");
    expect(svg).not.toContain("v0.2.0");
    expect(svg).toContain("1.3k stars");
  });

  it("hides contributors/release in compact unless show= re-enables them", () => {
    const hidden = renderCard(fixtureRepo, { layout: "compact" }, FIXTURE_NOW);
    expect(hidden).not.toContain("Contributors");
    expect(hidden).not.toContain("v0.2.0");
    const shown = renderCard(fixtureRepo, { layout: "compact", show: new Set(["contributors", "release"]) }, FIXTURE_NOW);
    expect(shown).toContain("Contributors");
    expect(shown).toContain("v0.2.0");
  });

  it("makes the card shorter when sections are hidden", () => {
    const height = (svg: string) => Number(/height="(\d+)"/.exec(svg)![1]);
    const full = height(renderCard(fixtureRepo, {}, FIXTURE_NOW));
    const slim = height(renderCard(fixtureRepo, { hide: new Set(["description", "languages", "sparkline", "contributors"]) }, FIXTURE_NOW));
    expect(slim).toBeLessThan(full);
  });

  it("copes with empty repos (no languages, no description, no activity, no history)", () => {
    const svg = renderCard({ fullName: "a/b", stars: 0, forks: 0, languages: [] }, {}, FIXTURE_NOW);
    expect(rasterise(svg).width).toBe(495);
  });

  it("limits the language legend to langsCount and adds an 'Other' bar segment", () => {
    const svg = renderCard(fixtureBigRepo, { langsCount: 2 }, FIXTURE_NOW);
    expect(svg).toContain("JavaScript");
    expect(svg).toContain("TypeScript");
    expect(svg).not.toContain("HTML 5.2%");
    expect(svg).toContain("#6e7681");
  });

  it("applies colour overrides and hide-border", () => {
    const svg = renderCard(fixtureRepo, { colors: { background: "#123456", title: "ff00ff" }, hideBorder: true }, FIXTURE_NOW);
    expect(svg).toContain("#123456");
    expect(svg).toContain("#ff00ff");
    // Card chrome border omitted (sparkline / avatar rings may still stroke).
    expect(svg).not.toMatch(/width="494" height="\d+"[^>]*fill="none" stroke=/);
  });

  it("uses a gradient for the aurora theme and draws a sparkline", () => {
    const svg = renderCard(fixtureRepo, { theme: "aurora" }, FIXTURE_NOW);
    expect(svg).toContain("linearGradient");
    expect(svg).toContain("stroke-linecap=\"round\"");
  });

  it("falls back to the light theme for unknown names", () => {
    expect(resolveTheme("does-not-exist").name).toBe("light");
  });

  it("renders the quiet fixture (null description, no languages)", () => {
    const svg = renderCard(fixtureQuietRepo, { theme: "minimal" }, FIXTURE_NOW);
    expect(svg).toContain("Pushed Mar 1, 2024");
  });

  it("renders hero and wide layouts at their widths", () => {
    const hero = renderCard(fixtureRepo, { layout: "hero", theme: "aurora" }, FIXTURE_NOW);
    expect(hero).toContain(`width="${CARD_WIDTH_HERO}"`);
    expect(rasterise(hero).width).toBe(CARD_WIDTH_HERO);
    const wide = renderCard(fixtureBigRepo, { layout: "wide", theme: "dark" }, FIXTURE_NOW);
    expect(wide).toContain(`width="${CARD_WIDTH_WIDE}"`);
    expect(rasterise(wide).width).toBe(CARD_WIDTH_WIDE);
  });

  it("can hide prs independently of issues", () => {
    const svg = renderCard(fixtureRepo, { hide: new Set(["prs"]) }, FIXTURE_NOW);
    expect(svg).toContain("7 issues");
    expect(svg).not.toContain("3 PRs");
    const both = renderCard(fixtureRepo, {}, FIXTURE_NOW);
    expect(both).toContain("3 PRs");
  });

  it("shows an explicit unavailable sparkline when history is empty", () => {
    const svg = renderCard({ ...fixtureRepo, starHistory: [] }, {}, FIXTURE_NOW);
    expect(svg).toContain("Star growth unavailable");
    expect(svg).toContain("Not enough star history yet");
    expect(svg).not.toContain("timed out");
    expect(svg).not.toContain("rate-limited");
    expect(svg).not.toContain("stars · last ~4 weeks");
  });

  it("uses accurate sparkline copy for timeout vs rate-limit vs empty history", () => {
    const timeout = renderCard({ ...fixtureRepo, starHistory: [], starHistoryStatus: "timeout" }, {}, FIXTURE_NOW);
    expect(timeout).toContain("History timed out");
    expect(timeout).not.toContain("rate-limited");
    const limited = renderCard({ ...fixtureRepo, starHistory: [], starHistoryStatus: "rate_limited" }, {}, FIXTURE_NOW);
    expect(limited).toContain("History rate-limited");
    expect(limited).not.toContain("timed out");
    const other = renderCard({ ...fixtureRepo, starHistory: [], starHistoryStatus: "unavailable" }, {}, FIXTURE_NOW);
    expect(other).toContain("History unavailable");
    expect(other).not.toContain("rate-limited");
  });

  it("pluralises stat nouns when the count is 1", () => {
    const svg = renderCard(
      { ...fixtureRepo, stars: 1, forks: 1, openIssues: 1, openPulls: 1 },
      { hide: new Set(["activity"]) },
      FIXTURE_NOW,
    );
    expect(svg).toContain("1 star");
    expect(svg).toContain("1 fork");
    expect(svg).toContain("1 issue");
    expect(svg).toContain("1 PR");
    expect(svg).not.toContain("1 stars");
    expect(svg).not.toContain("1 forks");
    expect(svg).not.toContain("1 issues");
    expect(svg).not.toContain("1 PRs");
  });

  it("labels stats with nouns, not icon-only numbers", () => {
    const svg = renderCard(fixtureRepo, {}, FIXTURE_NOW);
    expect(svg).toContain("1.3k stars");
    expect(svg).toContain("96 forks");
    expect(svg).toContain("7 issues");
    expect(svg).toContain("3 PRs");
  });

  it("embeds data-URI avatars and falls back to initials otherwise", () => {
    const dataUri =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const withData = renderCard(
      { ...fixtureRepo, contributors: [{ login: "alice", avatarUrl: dataUri }] },
      {},
      FIXTURE_NOW,
    );
    expect(withData).toContain('href="data:image/png;base64,');
    const withHttp = renderCard(
      { ...fixtureRepo, contributors: [{ login: "alice", avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4" }] },
      {},
      FIXTURE_NOW,
    );
    expect(withHttp).not.toContain("avatars.githubusercontent.com");
    expect(withHttp).toContain(">A<");
  });
});


function textEl(svg: string, testId: string): string {
  const el = [...svg.matchAll(/<(?:text|circle)\b[^>]*>/g)].map((m) => m[0]).find((b) => b.includes(`data-testid="${testId}"`));
  if (!el) throw new Error(`missing ${testId}`);
  return el;
}
function numAttr(el: string, name: string): number {
  return Number(new RegExp(`${name}="([\\d.]+)"`).exec(el)?.[1]);
}
function textContent(svg: string, testId: string): string {
  const re = new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`);
  return re.exec(svg)?.[1] ?? "";
}

describe("stats row vs pushed date", () => {
  it("computes that default-width fixtures must wrap the date", () => {
    const labels = ["1.3k stars", "96 forks", "7 issues", "3 PRs"];
    const inner = CARD_WIDTH_DEFAULT - 24 * 2;
    expect(pushedDateFitsOnStatsRow(labels, "Pushed Dec 2, 2026", inner, false)).toBe(false);
    const big = ["231k stars", "47.3k forks", "909 issues", "808 PRs"];
    expect(pushedDateFitsOnStatsRow(big, "Pushed Dec 4, 2026", inner, false)).toBe(false);
    // Hero has room for the ordinary fixture.
    const heroInner = CARD_WIDTH_HERO - 28 * 2;
    expect(pushedDateFitsOnStatsRow(labels, "Pushed Dec 2, 2026", heroInner, false)).toBe(true);
  });

  it("wraps the pushed date to the next line on default-width cards (no x-overlap)", () => {
    for (const data of [fixtureRepo, fixtureBigRepo, fixtureQuietRepo]) {
      const svg = renderCard(data, { theme: "dark" }, FIXTURE_NOW);
      const date = textEl(svg, "pushed-date");
      expect(date).toContain('data-wrapped="true"');
      const dateY = numAttr(date, "y");
      const lastStat = textEl(svg, "stat-3");
      const lastY = numAttr(lastStat, "y");
      expect(dateY).toBeGreaterThan(lastY);
      // Wrapped date starts at the left pad, not under the last stat.
      expect(numAttr(date, "x")).toBeLessThan(numAttr(lastStat, "x"));
    }
  });

  it("keeps the date on the same row when the layout is wide enough, without overlapping", () => {
    const svg = renderCard(fixtureRepo, { layout: "hero", theme: "aurora" }, FIXTURE_NOW);
    const date = textEl(svg, "pushed-date");
    expect(date).toContain('data-wrapped="false"');
    const last = textEl(svg, "stat-3");
    expect(numAttr(date, "y")).toBe(numAttr(last, "y"));
    const lastRight = numAttr(last, "x") + statItemWidth("3 PRs", false) - 22; // x already after icon slot; width of label only
    const labelRight = numAttr(last, "x") + (statItemWidth("3 PRs", false) - 22);
    // date is text-anchor=end at x=width-PAD; its left edge is x - text width; dot extends 16px more
    const dateX = numAttr(date, "x");
    const dateLeft = dateX - pushedDateBlockWidth("Pushed Dec 2, 2026");
    expect(labelRight + statRowGap(false)).toBeLessThanOrEqual(dateLeft + 0.01);
  });

  it("wraps on compact when all four stats are shown", () => {
    const svg = renderCard(
      fixtureRepo,
      { layout: "compact", theme: "dark", show: new Set(["prs"]) },
      FIXTURE_NOW,
    );
    expect(textEl(svg, "pushed-date")).toContain('data-wrapped="true"');
    expect(numAttr(textEl(svg, "pushed-date"), "y")).toBeGreaterThan(numAttr(textEl(svg, "stat-3"), "y"));
  });

  it("keeps compact default (no PRs) on one row without overlap", () => {
    const svg = renderCard(fixtureRepo, { layout: "compact", theme: "dark" }, FIXTURE_NOW);
    const date = textEl(svg, "pushed-date");
    expect(date).toContain('data-wrapped="false"');
    expect(svg).not.toContain("3 PRs");
    const last = textEl(svg, "stat-2"); // issues is the last visible stat
    expect(numAttr(date, "y")).toBe(numAttr(last, "y"));
    const labelRight = numAttr(last, "x") + (statItemWidth("7 issues", true) - 18);
    const dateLeft = numAttr(date, "x") - pushedDateBlockWidth("Dec 2, 2026");
    expect(labelRight + statRowGap(true)).toBeLessThanOrEqual(dateLeft + 0.01);
  });

  it("reserves enough width that long counts (231k / 47.3k / 909 / 808) still wrap on default", () => {
    const inner = CARD_WIDTH_DEFAULT - 24 * 2;
    const labels = ["231k stars", "47.3k forks", "909 issues", "808 PRs"];
    expect(statsRowWidth(labels, false) + statRowGap(false) + pushedDateBlockWidth("Pushed Dec 4, 2026")).toBeGreaterThan(inner);
    const svg = renderCard(fixtureBigRepo, { theme: "dark" }, FIXTURE_NOW);
    expect(textContent(svg, "stat-0")).toBe("231k stars");
    expect(textContent(svg, "stat-3")).toBe("808 PRs");
    expect(textEl(svg, "pushed-date")).toContain('data-wrapped="true"');
  });
});

describe("resolveTitle / sparkline helpers", () => {
  it("resolves title modes", () => {
    expect(resolveTitle(fixtureBigRepo, "canonical")).toEqual({ title: "react/react" });
    expect(resolveTitle(fixtureBigRepo, "requested")).toEqual({ title: "facebook/react" });
    expect(resolveTitle(fixtureBigRepo, "both")).toEqual({ title: "react/react", subtitle: "was facebook/react" });
    expect(resolveTitle(fixtureRepo, "both")).toEqual({ title: "YJxyzxyz/readme-badge-cards" });
  });

  it("builds a scaled sparkline series and recent stars", () => {
    const series = buildSparklineSeries(fixtureRepo.starHistory!, fixtureRepo.stars);
    expect(series.length).toBe(fixtureRepo.starHistory!.length);
    expect(series[series.length - 1]).toBeCloseTo(fixtureRepo.stars, 5);
    expect(recentStarsFromHistory(fixtureRepo.starHistory!, 4)).toBeGreaterThan(0);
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
