import { describe, expect, it } from "vitest";
import { escapeXml, estimateWidth, formatCountLabel, formatNumber, formatUtcDate, timeAgo, truncate, wrapText, wrapTokens } from "../src/core/format.js";

describe("formatNumber", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1k"],
    [1234, "1.2k"],
    [12_500, "12.5k"],
    [231_400, "231k"],
    [1_200_000, "1.2M"],
    [-5, "0"],
    [Number.NaN, "0"],
  ])("%s → %s", (input, expected) => {
    expect(formatNumber(input)).toBe(expected);
  });
});

describe("formatCountLabel", () => {
  it("uses the singular only when the count is exactly 1", () => {
    expect(formatCountLabel(1, "issue", "issues")).toBe("1 issue");
    expect(formatCountLabel(1, "PR", "PRs")).toBe("1 PR");
    expect(formatCountLabel(1, "star", "stars")).toBe("1 star");
    expect(formatCountLabel(1, "fork", "forks")).toBe("1 fork");
  });
  it("uses the plural for 0 and for values other than 1", () => {
    expect(formatCountLabel(0, "issue", "issues")).toBe("0 issues");
    expect(formatCountLabel(2, "PR", "PRs")).toBe("2 PRs");
    expect(formatCountLabel(1284, "star", "stars")).toBe("1.3k stars");
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  it.each([
    ["2026-12-04T11:59:40Z", "just now"],
    ["2026-12-04T11:30:00Z", "30 minutes ago"],
    ["2026-12-04T11:00:00Z", "1 hour ago"],
    ["2026-12-02T12:00:00Z", "2 days ago"],
    ["2026-09-04T12:00:00Z", "3 months ago"],
    ["2024-12-04T12:00:00Z", "2 years ago"],
  ])("%s → %s", (iso, expected) => {
    expect(timeAgo(iso, now)).toBe(expected);
  });
  it("returns undefined for missing or invalid input", () => {
    expect(timeAgo(undefined, now)).toBeUndefined();
    expect(timeAgo("nope", now)).toBeUndefined();
  });
  it("never goes negative for future timestamps", () => {
    expect(timeAgo("2030-01-01T00:00:00Z", now)).toBe("just now");
  });
});

describe("formatUtcDate", () => {
  it("formats absolute UTC calendar dates for cache-safe cards", () => {
    expect(formatUtcDate("2026-12-02T09:30:00Z")).toBe("Dec 2, 2026");
    expect(formatUtcDate("2024-01-01T00:00:00Z")).toBe("Jan 1, 2024");
  });
  it("returns undefined for missing or invalid input", () => {
    expect(formatUtcDate(undefined)).toBeUndefined();
    expect(formatUtcDate("nope")).toBeUndefined();
  });
});

describe("escapeXml", () => {
  it("escapes markup and quotes", () => {
    expect(escapeXml(`<script>"a" & 'b'</script>`)).toBe("&lt;script&gt;&quot;a&quot; &amp; &apos;b&apos;&lt;/script&gt;");
  });
  it("strips illegal control characters", () => {
    expect(escapeXml("a\u0000b\u001Fc")).toBe("abc");
  });
});

describe("text measuring", () => {
  it("estimates wider text as wider", () => {
    expect(estimateWidth("WWWW", 14)).toBeGreaterThan(estimateWidth("iiii", 14));
    expect(estimateWidth("你好", 14)).toBe(28);
  });
  it("truncates with an ellipsis only when needed", () => {
    expect(truncate("short", 200, 14)).toBe("short");
    const t = truncate("a very long repository name that cannot possibly fit", 100, 14);
    expect(t.endsWith("…")).toBe(true);
    expect(estimateWidth(t, 14)).toBeLessThanOrEqual(100);
  });
  it("wraps into at most N lines and ellipsises the overflow", () => {
    const text = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua";
    const lines = wrapText(text, 200, 14, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith("…")).toBe(true);
    for (const l of lines) expect(estimateWidth(l, 14)).toBeLessThanOrEqual(200);
  });
  it("does not ellipsise text that fits", () => {
    expect(wrapText("fits fine", 400, 14, 2)).toEqual(["fits fine"]);
  });
  it("breaks long unspaced tokens", () => {
    const lines = wrapText("x".repeat(200), 100, 14, 3);
    expect(lines).toHaveLength(3);
  });

  it("keeps an absolute date (and its surrounding punctuation) as one wrap token", () => {
    expect(wrapTokens("Cut between 4.3.4 (Mar 17, 2022) and 4.3.5 (May 31, 2024).")).toEqual([
      "Cut", "between", "4.3.4", "(Mar 17, 2022)", "and", "4.3.5", "(May 31, 2024).",
    ]);
  });

  it("does not split a date like May 31, 2024 across wrap lines", () => {
    // Matches the 840px cover caption band: padX=48, usable=(840-96)*0.92, font 14 bold.
    const sentence =
      "Cut by silence: 806 days with no release between 4.3.4 (Mar 17, 2022) and 4.3.5 (May 31, 2024).";
    const lines = wrapText(sentence, Math.max(120, Math.floor((840 - 48 * 2) * 0.92)), 14, 3, true);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" | ")).toContain("Mar 17, 2022");
    expect(lines.join(" | ")).toContain("May 31, 2024");
    for (const line of lines) {
      expect(line).not.toMatch(/,\s*$/); // no hanging "May 31,"
      expect(line).not.toMatch(/^\d{4}/); // no orphan year at the start of a line
    }
  });
});
