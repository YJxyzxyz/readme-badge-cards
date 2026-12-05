import { Resvg } from "@resvg/resvg-js";
import { handleCardRequest } from "./service.js";
import type { ServiceDeps } from "./service.js";

export interface BinaryCardResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

export interface PngDeps extends ServiceDeps {
  /** Test injection — throws to simulate a rasteriser failure. */
  rasterize?: (svg: string) => Buffer;
}

function cacheHeader(maxAge: number, sMaxAge: number, swr = 0): string {
  return `public, max-age=${maxAge}, s-maxage=${sMaxAge}${swr ? `, stale-while-revalidate=${swr}` : ""}`;
}

const PNG_BASE_HEADERS = {
  "Content-Type": "image/png",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "X-RBC-Requested, X-RBC-Canonical, X-RBC-Redirected",
};

/**
 * Same as handleCardRequest, then rasterises to PNG.
 * Prefer `layout=wrapped-og` for share/OG unfurls on X / Slack (they do not unfurl SVG).
 * Rasteriser failures return HTTP 500 (plain text) — never a 200 1×1 pixel, which
 * would unfurl as a blank preview on X / Slack.
 */
export async function handleCardPngRequest(
  query: URLSearchParams | Record<string, string | string[] | undefined>,
  deps: PngDeps = {},
): Promise<BinaryCardResponse> {
  const svgRes = await handleCardRequest(query, deps);
  try {
    const png = deps.rasterize
      ? deps.rasterize(svgRes.body)
      : new Resvg(svgRes.body, {
          fitTo: { mode: "original" },
          font: {
            loadSystemFonts: true,
            defaultFontFamily: "Liberation Sans",
            sansSerifFamily: "Liberation Sans",
            monospaceFamily: "Liberation Mono",
          },
        })
          .render()
          .asPng();
    const headers: Record<string, string> = {
      ...PNG_BASE_HEADERS,
      "Cache-Control": svgRes.headers["Cache-Control"] ?? cacheHeader(14_400, 14_400, 86_400),
    };
    for (const k of ["X-RBC-Requested", "X-RBC-Canonical", "X-RBC-Redirected"] as const) {
      if (svgRes.headers[k]) headers[k] = svgRes.headers[k]!;
    }
    return { status: 200, headers, body: Buffer.from(png) };
  } catch {
    return {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
      body: Buffer.from("Could not render PNG."),
    };
  }
}
