import { describe, expect, it } from "vitest";
import {
  buildCoverArc,
  buildCumulative,
  classifyCoverStructure,
  classifyCoverStructureDetailed,
  hasPriorShipping,
  daysBetween,
  findMaxReleaseGap,
  placeReleaseXs,
  type CoverRelease,
} from "../src/core/cover.js";
import { renderCoverCard, isCoverLayout, coverBottomBands, annotationBox, staggerAnnotationYs, CARD_WIDTH_COVER, CARD_HEIGHT_COVER, CARD_WIDTH_COVER_OG, CARD_HEIGHT_COVER_OG } from "../src/core/cover-render.js";
import { renderCard } from "../src/core/render.js";
import { parseOptions } from "../src/params.js";
import type { RepoData, StarWeek } from "../src/core/types.js";

function weeksFrom(startIso: string, totals: number[]): StarWeek[] {
  const start = Date.parse(startIso) / 1000;
  return totals.map((total, i) => ({ week: start + i * 7 * 86400, total }));
}

describe("cover data helpers", () => {
  it("builds cumulative with pre-window baseline (deck starts high)", () => {
    const history = weeksFrom("2020-01-12T00:00:00Z", [10, 20, 30]);
    const { baseline, cumulative } = buildCumulative(history, 10_060);
    expect(baseline).toBe(10_000);
    expect(cumulative[0]).toBe(10_010);
    expect(cumulative[2]).toBe(10_060);
  });

  it("classifies long silence after last release as split when prior shipping exists", () => {
    const releases: CoverRelease[] = [
      { tag: "v1.0.0", date: "2019-01-11" },
      { tag: "v1.1.0", date: "2020-02-03" },
      { tag: "v2.1.1", date: "2024-04-23" },
    ];
    const history = weeksFrom("2020-01-12T00:00:00Z", Array(100).fill(5));
    const detailed = classifyCoverStructureDetailed(releases, history, 9000, new Date("2026-12-05T00:00:00Z"));
    expect(detailed.structure).toBe("split");
    expect(detailed.transition).toBe(true);
    expect(hasPriorShipping(releases)).toBe(true);
  });

  it("does not invent a split transition without prior shipping evidence", () => {
    // One early dump + long quiet — looks quiet, but no shipping span.
    const releases: CoverRelease[] = [
      { tag: "v0.1.0", date: "2024-01-01" },
      { tag: "v0.1.1", date: "2024-01-08" },
    ];
    const detailed = classifyCoverStructureDetailed(releases, [], 8000, new Date("2026-12-05T00:00:00Z"), {
      historyIncomplete: true,
    });
    expect(detailed.structure).not.toBe("split");
    expect(detailed.transition).toBe(false);
  });

  it("does not say Still shipping after a year of silence with fewer than 3 releases", () => {
    const releases: CoverRelease[] = [
      { tag: "v0.1.0", date: "2021-03-01" },
      { tag: "v0.1.1", date: "2021-03-04" },
    ];
    const arc = buildCoverArc({
      history: [],
      releases,
      currentStars: 4200,
      now: new Date("2026-12-05T00:00:00Z"),
      historyIncomplete: true,
    });
    expect(arc.structure).toBe("volume");
    expect(arc.transition).toBe(false);
    expect(arc.sentence).toBe(
      "Last release v0.1.1 on Mar 4, 2021; only 2 releases, too few to call it a transition. Star history incomplete.",
    );
    expect(arc.sentence).not.toMatch(/Still shipping/);
  });

  it("does not say Still shipping after a year of silence when 3+ releases span under 180 days", () => {
    const releases: CoverRelease[] = [
      { tag: "v0.1.0", date: "2024-01-01" },
      { tag: "v0.1.1", date: "2024-01-15" },
      { tag: "v0.2.0", date: "2024-03-01" },
    ];
    const arc = buildCoverArc({
      history: [],
      releases,
      currentStars: 8000,
      now: new Date("2026-12-05T00:00:00Z"),
      historyIncomplete: true,
    });
    expect(arc.structure).toBe("volume");
    expect(arc.transition).toBe(false);
    expect(hasPriorShipping(releases)).toBe(false);
    expect(daysBetween("2024-01-01", "2024-03-01")).toBe(60);
    expect(arc.sentence).toBe(
      "Last release v0.2.0 on Mar 1, 2024; releases spanned only 60 days, too short to call it a transition. Star history incomplete.",
    );
    expect(arc.sentence).not.toMatch(/Still shipping/);
  });

  it("does not invent a transition from incomplete history alone", () => {
    // Incomplete history + trailing quiet but only two close releases → not split.
    const releases: CoverRelease[] = [
      { tag: "v1.0.0", date: "2023-06-01" },
      { tag: "v1.0.1", date: "2023-06-15" },
    ];
    const detailed = classifyCoverStructureDetailed(releases, [], 1200, new Date("2026-12-05T00:00:00Z"), {
      historyIncomplete: true,
    });
    expect(detailed.transition).toBe(false);
    expect(detailed.structure).not.toBe("maiden"); // incomplete must not force maiden
  });

  it("clsx-shaped continuous shipping → long silence is a verified transition", () => {
    const releases: CoverRelease[] = [
      { tag: "v1.0.1", date: "2019-01-11" },
      { tag: "v2.0.0", date: "2023-07-16" },
      { tag: "v2.1.1", date: "2024-04-23" },
    ];
    const detailed = classifyCoverStructureDetailed(
      releases,
      weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(15)),
      9852,
      new Date("2026-12-05T00:00:00Z"),
    );
    expect(detailed.structure).toBe("split");
    expect(detailed.transition).toBe(true);
    const arc = buildCoverArc({
      history: weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(15)),
      releases,
      currentStars: 9852,
      now: new Date("2026-12-05T00:00:00Z"),
    });
    expect(arc.sentence).toMatch(/Used to ship, then quiet since/i);
    expect(arc.sentence).toMatch(/Apr 23, 2024|2024/);
    expect(arc.sentence.toLowerCase()).not.toMatch(/\d+ days ago/);
  });

  it("marked stays volume with no false turning point", () => {
    // Dense continuous shipping (no ≥365d internal hole) ending recently → volume.
    const more: CoverRelease[] = [
      { tag: "v0.3.7", date: "2017-12-01" },
      { tag: "v1.0.0", date: "2018-06-01" },
      { tag: "v2.0.0", date: "2019-01-15" },
      { tag: "v3.0.0", date: "2019-09-01" },
      { tag: "v4.0.0", date: "2020-03-01" },
      { tag: "v5.0.0", date: "2020-11-01" },
      { tag: "v6.0.0", date: "2021-05-01" },
      { tag: "v8.0.0", date: "2021-11-01" },
      { tag: "v10.0.0", date: "2022-06-01" },
      { tag: "v12.0.0", date: "2023-01-01" },
      { tag: "v14.0.0", date: "2023-08-01" },
      { tag: "v15.0.0", date: "2024-03-01" },
      { tag: "v16.0.0", date: "2024-10-01" },
      { tag: "v17.0.0", date: "2025-05-01" },
      { tag: "v18.0.0", date: "2026-01-15" },
      { tag: "v18.4.0", date: "2026-11-30" },
    ];
    const detailed = classifyCoverStructureDetailed(
      more,
      weeksFrom("2020-01-12T00:00:00Z", Array(100).fill(40)),
      37342,
      new Date("2026-12-05T00:00:00Z"),
    );
    expect(detailed.structure).toBe("volume");
    expect(detailed.transition).toBe(false);
    const arc = buildCoverArc({
      history: weeksFrom("2020-01-12T00:00:00Z", Array(100).fill(40)),
      releases: more,
      currentStars: 37342,
      now: new Date("2026-12-05T00:00:00Z"),
    });
    expect(arc.sentence).toMatch(/Still shipping/);
    expect(arc.turningFrom).toBeUndefined();
  });

  it("classifies a long mid-history release gap as severed", () => {
    const releases: CoverRelease[] = [
      { tag: "2.3.0", date: "2016-11-07" },
      { tag: "3.1.0", date: "2017-09-26" },
      { tag: "4.1.1", date: "2018-12-22" },
      { tag: "4.3.0", date: "2020-09-22" },
      { tag: "4.3.4", date: "2022-03-17" },
      { tag: "4.3.5", date: "2024-05-31" },
      { tag: "4.4.3", date: "2025-09-13" },
    ];
    const history = weeksFrom("2020-01-12T00:00:00Z", Array(100).fill(3));
    const s = classifyCoverStructure(releases, history, 11000, new Date("2026-12-05T00:00:00Z"));
    expect(s).toBe("severed");
  });

  it("uses absolute dates in sentences (no relative sketch tone)", () => {
    const arc = buildCoverArc({
      history: weeksFrom("2020-01-12T00:00:00Z", Array(52).fill(40)),
      releases: [
        { tag: "v1.0.0", date: "2021-01-01" },
        { tag: "v18.4.0", date: "2026-11-30" },
      ],
      currentStars: 30000,
      now: new Date("2026-12-05T00:00:00Z"),
    });
    expect(arc.sentence).toMatch(/Nov 30, 2026|2026/);
    expect(arc.sentence.toLowerCase()).not.toContain("five days before");
    expect(arc.sentence.toLowerCase()).not.toMatch(/\d+ days without/);
  });

  it("finds the 806-day gap between releases", () => {
    const gap = findMaxReleaseGap([
      { tag: "4.3.4", date: "2022-03-17" },
      { tag: "4.3.5", date: "2024-05-31" },
    ]);
    expect(gap.days).toBe(daysBetween("2022-03-17", "2024-05-31"));
    expect(gap.days).toBe(806);
  });

  it("keeps same block width and does not eat later quiet gaps when packing same-day releases", () => {
    // Dense same-day cluster early, then a long quiet, then sparse later releases.
    const dates = [
      "2016-12-14",
      "2016-12-14",
      "2016-12-14",
      "2016-12-14",
      "2022-03-17",
      "2024-05-31",
      "2024-07-27",
      "2025-09-13",
    ];
    const t0 = Date.parse("2016-12-14T00:00:00Z") / 1000;
    const t1 = Date.parse("2025-09-13T00:00:00Z") / 1000;
    const xs = placeReleaseXs(dates, 70, 1130, t0, t1, 8);
    expect(xs).toHaveLength(dates.length);
    // Gap between 2022-03-17 and 2024-05-31 must remain large (day-proportional).
    const iA = 4;
    const iB = 5;
    const gapPx = xs[iB]! - (xs[iA]! + 8);
    const calendarGapPx =
      ((Date.parse("2024-05-31T00:00:00Z") / 1000 - Date.parse("2022-03-17T00:00:00Z") / 1000) / (t1 - t0)) * (1130 - 70);
    // Allow small tolerance; packing must not collapse this toward zero.
    expect(gapPx).toBeGreaterThan(calendarGapPx * 0.85);
  });
});

describe("cover render", () => {
  const base: RepoData = {
    fullName: "markedjs/marked",
    stars: 37342,
    forks: 1,
    languages: [],
    starHistory: weeksFrom(
      "2020-01-12T00:00:00Z",
      Array.from({ length: 100 }, () => 40),
    ),
    coverReleases: [
      { tag: "v0.3.7", date: "2017-12-01" },
      { tag: "v18.0.0", date: "2026-01-15" },
      { tag: "v18.4.0", date: "2026-11-30" },
    ],
    latestRelease: "v18.4.0",
  };

  it("accepts cover layouts in params", () => {
    expect(parseOptions({ layout: "cover" }).layout).toBe("cover");
    expect(parseOptions({ layout: "cover-og" }).layout).toBe("cover-og");
    expect(isCoverLayout("cover")).toBe(true);
    expect(isCoverLayout("default")).toBe(false);
  });

  it("renders a static cover SVG without animation elements for README/OG", () => {
    const svg = renderCard(base, { layout: "cover", theme: "dark" }, new Date("2026-12-05T00:00:00Z"));
    expect(svg).toContain("<svg");
    expect(svg).toContain("markedjs/marked");
    expect(svg).toContain("data-rbc-cover");
    expect(svg.toLowerCase()).not.toContain("<animate");
    expect(svg.toLowerCase()).not.toContain("smil");
    expect(svg).not.toMatch(/animation:/i);
  });

  it("renders cover-og at 1200×630", () => {
    const svg = renderCoverCard(base, { layout: "cover-og", theme: "dark" }, new Date("2026-12-05T00:00:00Z"));
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="630"');
  });

  it("split cover shows a quiet field for long silence", () => {
    const data: RepoData = {
      ...base,
      fullName: "lukeed/clsx",
      stars: 9852,
      coverReleases: [
        { tag: "v1.0.1", date: "2019-01-11" },
        { tag: "v2.0.0", date: "2023-07-16" },
        { tag: "v2.1.1", date: "2024-04-23" },
      ],
      starHistory: weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(15)),
    };
    const svg = renderCoverCard(data, { layout: "cover" }, new Date("2026-12-05T00:00:00Z"));
    expect(svg).toContain("QUIET FIELD");
    expect(svg).toContain("SPLIT");
    expect(svg).toContain("TRANSITION");
    expect(svg).toContain("LAST RELEASE");
    expect(svg).toMatch(/SHIPPED/);
    expect(svg).toMatch(/Used to ship, then quiet/i);
  });

  it("severed cover draws a day-cut label for a long gap", () => {
    const data: RepoData = {
      ...base,
      fullName: "debug-js/debug",
      stars: 11470,
      coverReleases: [
        { tag: "2.3.0", date: "2016-11-07" },
        { tag: "3.1.0", date: "2017-09-26" },
        { tag: "4.1.1", date: "2018-12-22" },
        { tag: "4.3.0", date: "2020-09-22" },
        { tag: "4.3.4", date: "2022-03-17" },
        { tag: "4.3.5", date: "2024-05-31" },
        { tag: "4.4.3", date: "2025-09-13" },
      ],
      starHistory: weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(8)),
    };
    const svg = renderCoverCard(data, { layout: "cover" }, new Date("2026-12-05T00:00:00Z"));
    expect(svg).toContain("SEVERED");
    expect(svg).toContain("806-DAY CUT");
    // All release blocks share width="8"
    const widths = [...svg.matchAll(/width="8"/g)];
    expect(widths.length).toBeGreaterThanOrEqual(7);
  });

  it("split still draws cutoff + quiet field when star history is empty", () => {
    const data: RepoData = {
      ...base,
      fullName: "lukeed/clsx",
      stars: 9852,
      starHistory: [],
      starHistoryStatus: "empty",
      coverReleases: [
        { tag: "v1.0.1", date: "2019-01-11" },
        { tag: "v2.0.0", date: "2023-07-16" },
        { tag: "v2.1.1", date: "2024-04-23" },
      ],
    };
    const svg = renderCoverCard(data, { layout: "cover" }, new Date("2026-12-05T00:00:00Z"));
    expect(svg).toContain("QUIET FIELD");
    expect(svg).toContain("SPLIT");
    expect(svg).not.toContain("Not enough star history");
  });

  it("does not reclassify truncated history as maiden when releases say volume", () => {
    // Frequent shipping — no year-long hole — so structure is volume even with empty history.
    const releases: CoverRelease[] = [
      { tag: "v10.0.0", date: "2025-01-01" },
      { tag: "v11.0.0", date: "2025-03-01" },
      { tag: "v12.0.0", date: "2025-05-01" },
      { tag: "v13.0.0", date: "2025-07-01" },
      { tag: "v14.0.0", date: "2025-09-01" },
      { tag: "v15.0.0", date: "2026-01-15" },
      { tag: "v16.0.0", date: "2026-11-15" },
    ];
    const s = classifyCoverStructure(releases, [], 30000, new Date("2026-12-05T00:00:00Z"), {
      historyIncomplete: true,
    });
    expect(s).toBe("volume");
    expect(s).not.toBe("maiden");
  });

  it("keeps split when history is empty/incomplete (does not fall to maiden)", () => {
    const releases: CoverRelease[] = [
      { tag: "v1.0.1", date: "2019-01-11" },
      { tag: "v2.0.0", date: "2023-07-16" },
      { tag: "v2.1.1", date: "2024-04-23" },
    ];
    const s = classifyCoverStructure(releases, [], 9000, new Date("2026-12-05T00:00:00Z"), {
      historyIncomplete: true,
    });
    expect(s).toBe("split");
  });

  it("wraps long severed sentences instead of clipping", () => {
    const data: RepoData = {
      ...base,
      fullName: "debug-js/debug",
      stars: 11470,
      coverReleases: [
        { tag: "2.3.0", date: "2016-11-07" },
        { tag: "3.1.0", date: "2017-09-26" },
        { tag: "4.1.1", date: "2018-12-22" },
        { tag: "4.3.0", date: "2020-09-22" },
        { tag: "4.3.4", date: "2022-03-17" },
        { tag: "4.3.5", date: "2024-05-31" },
        { tag: "4.4.3", date: "2025-09-13" },
      ],
      starHistory: weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(8)),
    };
    const svg = renderCoverCard(data, { layout: "cover" }, new Date("2026-12-05T00:00:00Z"));
    // Multi-line wrap via sentenceBlock — long absolute-date sentence stays fully present.
    expect(svg).toMatch(/Mar 17, 2022/);
    expect(svg).toMatch(/May 31, 2024/);
    const captions = [...svg.matchAll(/<text data-rbc-role="caption"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
    expect(captions.length).toBeGreaterThanOrEqual(2);
    expect(captions.join(" ")).toContain("Mar 17, 2022");
    expect(captions.join(" ")).toContain("May 31, 2024");
    for (const line of captions) {
      expect(line).not.toMatch(/,\s*$/);
      expect(line).not.toMatch(/^\d{4}/);
    }
    const textTags = [...svg.matchAll(/<text [^>]*font-weight="600"/g)];
    expect(textTags.length).toBeGreaterThanOrEqual(2);
  });


  it("keeps caption band below axis/year baselines (no shared baseline)", () => {
    // Layout rule at README 840, OG 1200, and a compact 495-wide frame.
    for (const [w, h] of [
      [CARD_WIDTH_COVER, CARD_HEIGHT_COVER],
      [CARD_WIDTH_COVER_OG, CARD_HEIGHT_COVER_OG],
      [495, 280],
    ] as const) {
      const bands = coverBottomBands(w, h, { axisLabels: true });
      expect(bands.axisBaseline).not.toBeNull();
      expect(bands.captionBaseline).toBeGreaterThan(bands.axisBaseline! + 20);
      expect(bands.plotBottom).toBeLessThan(bands.captionTop);
      expect(bands.axisBaseline!).toBeLessThan(bands.captionTop);
    }

    const data: RepoData = {
      ...base,
      fullName: "markedjs/marked",
      stars: 37342,
      coverReleases: [
        { tag: "v0.3.7", date: "2017-12-01" },
        { tag: "v18.0.0", date: "2026-01-15" },
        { tag: "v18.4.0", date: "2026-11-30" },
      ],
      starHistory: weeksFrom(
        "2020-01-12T00:00:00Z",
        Array.from({ length: 100 }, () => 40),
      ),
    };
    const svg = renderCoverCard(data, { layout: "cover" }, new Date("2026-12-05T00:00:00Z"));
    const axisYs = [...svg.matchAll(/data-rbc-role="axis"[^>]*\by="([0-9.]+)"/g)].map((m) => Number(m[1]));
    const captionYs = [...svg.matchAll(/data-rbc-role="caption"[^>]*\by="([0-9.]+)"/g)].map((m) => Number(m[1]));
    expect(axisYs.length).toBeGreaterThan(0);
    expect(captionYs.length).toBeGreaterThan(0);
    expect(Math.min(...captionYs)).toBeGreaterThan(Math.max(...axisYs) + 20);
    expect(svg).toMatch(/Still shipping/);
  });

  it("staggers severed gap-to and last-release labels so they do not collide", () => {
    const data: RepoData = {
      ...base,
      fullName: "debug-js/debug",
      stars: 11470,
      coverReleases: [
        { tag: "2.3.0", date: "2016-11-07" },
        { tag: "3.1.0", date: "2017-09-26" },
        { tag: "4.1.1", date: "2018-12-22" },
        { tag: "4.3.0", date: "2020-09-22" },
        { tag: "4.3.4", date: "2022-03-17" },
        { tag: "4.3.5", date: "2024-05-31" },
        { tag: "4.4.3", date: "2025-09-13" },
      ],
      starHistory: weeksFrom("2020-01-12T00:00:00Z", Array(120).fill(8)),
    };

    const parseLabel = (svg: string, name: string) => {
      const re = new RegExp(`<text[^>]*data-rbc-label="${name}"[^>]*>[^<]+</text>`);
      const tag = svg.match(re)?.[0];
      expect(tag, name).toBeTruthy();
      const x = Number(tag!.match(/ x="([0-9.]+)"/)?.[1]);
      const y = Number(tag!.match(/ y="([0-9.]+)"/)?.[1]);
      const anchor = (tag!.match(/text-anchor="(start|middle|end)"/)?.[1] ?? "start") as "start" | "middle" | "end";
      const text = tag!.replace(/<[^>]+>/g, "");
      return { x, y, text, anchor, fontSize: 11 };
    };

    const boxesOverlap = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) =>
      a.x0 < b.x1 + 2 && a.x1 + 2 > b.x0 && a.y0 < b.y1 + 2 && a.y1 + 2 > b.y0;

    for (const layout of ["cover", "cover-og"] as const) {
      const svg = renderCoverCard(data, { layout }, new Date("2026-12-05T00:00:00Z"));
      expect(svg).toContain("806-DAY CUT");
      const from = parseLabel(svg, "gap-from");
      const to = parseLabel(svg, "gap-to");
      const last = parseLabel(svg, "last-release");
      expect(to.text).toMatch(/4\.3\.5/);
      expect(last.text).toMatch(/4\.4\.3/);
      expect(Math.abs(to.y - last.y)).toBeGreaterThanOrEqual(16);
      const labels = [from, to, last];
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          expect(boxesOverlap(annotationBox(labels[i]!), annotationBox(labels[j]!))).toBe(false);
        }
      }
      const height = layout === "cover-og" ? CARD_HEIGHT_COVER_OG : CARD_HEIGHT_COVER;
      const bands = coverBottomBands(layout === "cover-og" ? CARD_WIDTH_COVER_OG : CARD_WIDTH_COVER, height, { axisLabels: true });
      for (const lab of labels) {
        expect(lab.y).toBeLessThan(bands.captionTop);
      }
    }

    // Compact 495-wide collision case (same labels, tighter axis).
    const tight = staggerAnnotationYs(
      [
        { x: 280, y: 208, text: "4.3.4 · Mar 17, 2022", anchor: "end", fontSize: 11 },
        { x: 320, y: 208, text: "4.3.5 · May 31, 2024", anchor: "start", fontSize: 11 },
        { x: 467, y: 208, text: "last 4.4.3 · Sep 13, 2025", anchor: "end", fontSize: 11 },
      ],
      { minBaseline: 200, maxBaseline: 236, lineGap: 20 },
    );
    expect(Math.abs(tight[1]! - tight[2]!)).toBeGreaterThanOrEqual(18);
    const compact = [
      { x: 280, y: tight[0]!, text: "4.3.4 · Mar 17, 2022", anchor: "end" as const, fontSize: 11 },
      { x: 320, y: tight[1]!, text: "4.3.5 · May 31, 2024", anchor: "start" as const, fontSize: 11 },
      { x: 467, y: tight[2]!, text: "last 4.4.3 · Sep 13, 2025", anchor: "end" as const, fontSize: 11 },
    ];
    expect(boxesOverlap(annotationBox(compact[1]!), annotationBox(compact[2]!))).toBe(false);
  });

});
