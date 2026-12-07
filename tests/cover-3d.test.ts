import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCoverMesh,
  cameraBasis,
  COVER_CAMERA,
  COVER_LIGHT,
  dot,
  projectMesh,
  projectPoint,
  shadeFactor,
  sub,
  WORLD_X,
  type CoverMesh,
} from "../src/core/cover-mesh.js";
import { drawMesh, palette3d, renderCover3dCard } from "../src/core/cover-3d-render.js";
import { coverArcFromRepoData, coverBottomBands, CARD_WIDTH_COVER, CARD_HEIGHT_COVER } from "../src/core/cover-render.js";
import { resolveTheme } from "../src/core/themes.js";
import { buildCoverArc, daysBetween, findMaxReleaseGap } from "../src/core/cover.js";
import { chooseCoverSceneMode, easeOutCubic } from "../src/core/cover-scene-mode.js";
import type { RepoData } from "../src/core/types.js";

const DATA = "previews/v0.7-cover-3d/data";
function live(slug: string): { data: RepoData; now: Date } {
  const j = JSON.parse(readFileSync(`${DATA}/${slug}.json`, "utf8"));
  return { data: j.data as RepoData, now: new Date(j.snapshotAt) };
}
const roles = (m: CoverMesh) => new Set(m.faces.map((f) => f.role));

describe("perspective camera / projection", () => {
  const b = cameraBasis();
  it("has an orthonormal basis matching three.js lookAt", () => {
    expect(Math.abs(dot(b.xAxis, b.yAxis))).toBeLessThan(1e-9);
    expect(Math.abs(dot(b.xAxis, b.zAxis))).toBeLessThan(1e-9);
    expect(b.xAxis[0]).toBeGreaterThan(0.9); // time runs left → right on screen
  });
  it("projects the target to the centre and is truly perspective", () => {
    const c = projectPoint(COVER_CAMERA.target, b);
    expect(Math.abs(c.x)).toBeLessThan(1e-9);
    expect(Math.abs(c.y)).toBeLessThan(1e-9);
    // Same world width appears smaller farther away (not orthographic / oblique).
    const near = projectPoint([60, 0, 0], b).x - projectPoint([40, 0, 0], b).x;
    const far = projectPoint([60, 0, -18], b).x - projectPoint([40, 0, -18], b).x;
    expect(near).toBeGreaterThan(far * 1.05);
    expect(projectPoint([50, 10, -9], b).y).toBeLessThan(0); // up is up (screen y down)
  });
  it("lights tops brighter than fronts, and fronts brighter than faces turned away", () => {
    expect(shadeFactor([0, 1, 0])).toBeGreaterThan(shadeFactor([0, 0, 1]));
    expect(shadeFactor([0, 0, 1])).toBeGreaterThan(shadeFactor([1, 0, 0]));
    expect(dot(COVER_LIGHT, COVER_LIGHT)).toBeCloseTo(1, 6);
  });
  it("culls back faces and sorts far → near (painter's algorithm)", () => {
    const { data, now } = live("clsx");
    const mesh = buildCoverMesh(coverArcFromRepoData(data, now), now);
    const pf = projectMesh(mesh);
    expect(pf.length).toBeGreaterThan(10);
    expect(pf.length).toBeLessThan(mesh.faces.length);
    for (let i = 1; i < pf.length; i++) expect(pf[i - 1]!.depth).toBeGreaterThanOrEqual(pf[i]!.depth);
    for (const f of pf) {
      const c = f.face.pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / f.face.pts.length) as [number, number, number];
      expect(dot(f.face.normal, sub(COVER_CAMERA.eye, c))).toBeGreaterThan(0);
    }
  });
});

describe("cover mesh geometry per structure (live samples)", () => {
  it("marked → volume plateau with baseline stratum, columns on the deck, no turning point", () => {
    const { data, now } = live("marked");
    const arc = coverArcFromRepoData(data, now);
    expect(arc.structure).toBe("volume");
    const m = buildCoverMesh(arc, now);
    const r = roles(m);
    expect(r.has("baseline")).toBe(true);
    expect(r.has("column-lit")).toBe(true);
    expect(r.has("field")).toBe(false);
    expect(r.has("chasm")).toBe(false);
    expect(m.turning).toEqual({});
    // Growth deck rises with cumulative stars (baseline is a flat stratum underneath).
    const tops = m.faces.filter((f) => f.role === "deck" && f.normal[1] > 0.5);
    const yAt = (x: number) => {
      const hit = tops
        .map((f) => {
          const xs = f.pts.map((p) => p[0]);
          const ys = f.pts.map((p) => p[1]);
          return { x0: Math.min(...xs), x1: Math.max(...xs), y: ys.reduce((a, b) => a + b, 0) / ys.length };
        })
        .filter((t) => x >= t.x0 && x <= t.x1)
        .sort((a, b) => a.x0 - b.x0)[0];
      return hit?.y ?? 0;
    };
    expect(yAt(90) - yAt(10)).toBeGreaterThan(8);
    const mid = yAt(50);
    expect(mid).toBeGreaterThan(yAt(10));
    expect(yAt(90)).toBeGreaterThan(mid);
  });

  it("clsx → split: plateau, then the quiet field sinks below it right after the last release", () => {
    const { data, now } = live("clsx");
    const arc = coverArcFromRepoData(data, now);
    expect(arc.structure).toBe("split");
    expect(arc.transition).toBe(true);
    const m = buildCoverMesh(arc, now);
    expect(m.turning.cutX).toBeDefined();
    const field = m.faces.filter((f) => f.role === "field");
    const deck = m.faces.filter((f) => f.role === "deck");
    expect(field.length).toBeGreaterThan(0);
    const fieldMaxY = Math.max(...field.flatMap((f) => f.pts.map((p) => p[1])));
    const deckMinTop = Math.min(...deck.filter((f) => f.normal[1] > 0.5).flatMap((f) => f.pts.map((p) => p[1])));
    expect(fieldMaxY).toBeLessThan(deckMinTop); // drop into the quiet
    expect(Math.min(...field.flatMap((f) => f.pts.map((p) => p[0])))).toBeCloseTo(m.turning.cutX!, 6);
    expect(Math.max(...deck.flatMap((f) => f.pts.map((p) => p[0])))).toBeCloseTo(m.turning.cutX!, 6);
  });

  it("debug → severed: a real chasm — no ground spans the cut, gap is day-proportional", () => {
    const { data, now } = live("debug");
    const arc = coverArcFromRepoData(data, now);
    expect(arc.structure).toBe("severed");
    const m = buildCoverMesh(arc, now);
    const { gapLeftX, gapRightX } = m.turning;
    expect(gapRightX! - gapLeftX!).toBeGreaterThan(5);
    for (const f of m.faces.filter((f) => f.role === "deck")) {
      const xs = f.pts.map((p) => p[0]);
      expect(Math.min(...xs) >= gapRightX! - 1e-6 || Math.max(...xs) <= gapLeftX! + 1e-6).toBe(true);
    }
    expect(roles(m).has("chasm")).toBe(true);
    const gap = findMaxReleaseGap(arc.releases);
    expect(gap.days).toBe(806);
    const span = daysBetween(arc.releases[0]!.date, arc.releases[arc.releases.length - 1]!.date);
    const worldGap = gapRightX! - gapLeftX! + 0.8 * 2 + 1.1; // edges are padded by 0.8 and the block width
    expect(worldGap / WORLD_X).toBeGreaterThan((gap.days / span) * 0.85);
  });

  it("maiden → a short ridge that only reaches ~half the axis", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    const arc = buildCoverArc({
      history: Array.from({ length: 16 }, (_, i) => ({ week: now.getTime() / 1000 - (16 - i) * 7 * 86400, total: 3 })),
      releases: [{ tag: "v0.1.0", date: "2026-10-01" }],
      currentStars: 60,
      now,
    });
    expect(arc.structure).toBe("maiden");
    const m = buildCoverMesh(arc, now);
    expect(Math.max(...m.faces.flatMap((f) => f.pts.map((p) => p[0])))).toBeLessThanOrEqual(WORLD_X * 0.55 + 1e-6);
    expect(roles(m)).toEqual(new Set(["ridge"]));
  });

  it("incomplete history never grows a field / chasm or a transition", () => {
    const { data, now } = live("marked");
    const sparse: RepoData = { ...data, starHistory: [], starHistoryStatus: "timeout", coverReleases: [{ tag: "v0.1.0", date: "2021-03-01" }, { tag: "v0.1.1", date: "2021-03-04" }] };
    const arc = coverArcFromRepoData(sparse, now);
    expect(arc.structure).toBe("volume");
    expect(arc.transition).toBe(false);
    expect(arc.sentence).not.toMatch(/Still shipping/);
    const m = buildCoverMesh(arc, now);
    expect(roles(m).has("field")).toBe(false);
    expect(roles(m).has("chasm")).toBe(false);
    const svg = renderCover3dCard(sparse, { layout: "cover" }, now);
    expect(svg).toContain("STAR HISTORY INCOMPLETE");
  });
});

describe("3D static frame (README / OG still)", () => {
  const num = (s: string, attr: string) => Number(new RegExp(`${attr}="([-\\d.]+)"`).exec(s)![1]);
  const polysMinY = (svg: string) =>
    Math.min(...[...svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].flatMap((m) => m[1]!.split(" ").map((p) => Number(p.split(",")[1]))));

  for (const slug of ["marked", "clsx", "debug"]) {
    it(`${slug}: computed 3D polygons, absolute dates, caption band clear of axis labels`, () => {
      const { data, now } = live(slug);
      const svg = renderCover3dCard(data, { layout: "cover" }, now);
      expect(svg).toContain('data-rbc-3d="1"');
      expect((svg.match(/<polygon/g) ?? []).length).toBeGreaterThan(20);
      expect(svg).not.toMatch(/\bago\b|yesterday|last (week|month|year)/i);
      expect(svg).toMatch(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
      const { captionTop } = coverBottomBands(CARD_WIDTH_COVER, CARD_HEIGHT_COVER, { axisLabels: true });
      for (const m of svg.matchAll(/<text data-rbc-role="axis"[^>]*>/g)) expect(num(m[0], "y")).toBeLessThan(captionTop);
      for (const m of svg.matchAll(/<text data-rbc-role="caption"[^>]*>/g)) expect(num(m[0], "y")).toBeGreaterThan(captionTop);
      expect(svg).toContain('data-rbc-lookat="1"');
    });
  }

  it("marked: NOW label sits above all geometry (does not overlap the plateau columns)", () => {
    const { data, now } = live("marked");
    for (const layout of ["cover", "cover-og"] as const) {
      const svg = renderCover3dCard(data, { layout }, now);
      const nowTag = /<text[^>]*data-rbc-label="look-at"[^>]*>([^<]+)</.exec(svg)!;
      expect(nowTag[1]).toMatch(/^NOW · v\d/);
      expect(num(nowTag[0], "y") + 3).toBeLessThan(polysMinY(svg));
    }
  });

  it("clsx: last-release turning point, shipped span and quiet field are on the frame", () => {
    const { data, now } = live("clsx");
    const svg = renderCover3dCard(data, { layout: "cover-og" }, now);
    expect(svg).toMatch(/LAST RELEASE · v2\.1\.1 · Apr 23, 2024/);
    expect(svg).toMatch(/SHIPPED · v1\.0\.1 → v2\.1\.1/);
    expect(svg).toContain("QUIET FIELD");
    expect(svg).toContain("Used to ship, then quiet since v2.1.1 on Apr 23, 2024.");
  });

  it("debug: 806-day cut with both-side versions + dates; labels do not collide", () => {
    const { data, now } = live("debug");
    for (const layout of ["cover", "cover-og"] as const) {
      const svg = renderCover3dCard(data, { layout }, now);
      expect(svg).toContain("806-DAY CUT");
      expect(svg).toMatch(/4\.3\.4 · Mar 17, 2022/);
      expect(svg).toMatch(/4\.3\.5 · May 31, 2024/);
      const from = /data-rbc-label="gap-from"[^>]*/.exec(svg)![0];
      const to = /data-rbc-label="gap-to"[^>]*/.exec(svg)![0];
      expect(num(from, "x")).toBeLessThan(num(to, "x"));
    }
  });

  it("renders cheaply (well inside the hosted budget)", () => {
    const { data, now } = live("marked");
    const t = performance.now();
    for (let i = 0; i < 10; i++) renderCover3dCard(data, { layout: "cover-og" }, now);
    expect((performance.now() - t) / 10).toBeLessThan(150);
  });

  it("year label x matches the projected terrain point at that year (within 2px)", () => {
    for (const slug of ["marked", "clsx"] as const) {
      const { data, now } = live(slug);
      const svg = renderCover3dCard(data, { layout: "cover" }, now);
      const arc = coverArcFromRepoData(data, now);
      const mesh = buildCoverMesh(arc, now);
      const bands = coverBottomBands(CARD_WIDTH_COVER, CARD_HEIGHT_COVER, { axisLabels: true });
      const plot = { x0: bands.padX, x1: CARD_WIDTH_COVER - bands.padX, y0: 124, y1: bands.plotBottom };
      const { toScreen } = drawMesh(mesh, palette3d(arc.structure, resolveTheme("dark")), plot);
      expect(mesh.years.length).toBeGreaterThan(3);
      for (const yt of mesh.years) {
        const tag = new RegExp(`data-rbc-year="${yt.year}"[^>]*x="([-\\d.]+)"`).exec(svg);
        expect(tag, `${slug} ${yt.year}`).toBeTruthy();
        expect(Math.abs(Number(tag![1]) - toScreen(yt.at).x)).toBeLessThan(2);
      }
    }
  });
});

describe("landing / share scene mode", () => {
  it("falls back to the static still for reduced motion, no WebGL, or forced", () => {
    expect(chooseCoverSceneMode({ reducedMotion: true, webgl: true }).mode).toBe("static");
    expect(chooseCoverSceneMode({ reducedMotion: false, webgl: false })).toEqual({ mode: "static", reason: "no-webgl" });
    expect(chooseCoverSceneMode({ reducedMotion: false, webgl: true, forceStatic: true }).reason).toBe("forced");
    expect(chooseCoverSceneMode({ reducedMotion: false, webgl: true })).toEqual({ mode: "scene", reason: "ok" });
  });
  it("easing ends at the still (progress 1 = README frame)", () => {
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(5)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
  });
  it("three.js is only reachable from src/scene (never API / Action / core)", () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    for (const f of walk("src").filter((f) => f.endsWith(".ts") && !f.startsWith(join("src", "scene")))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/from ["']three/);
    }
  });
});
