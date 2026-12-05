import { isWrappedLayout, renderCard, renderErrorCard } from "./core/render.js";
import type { RenderOptions } from "./core/types.js";
import { fetchRepoData, GitHubError, STATS_RETRY_BUDGET_MS, WRAPPED_TOTAL_BUDGET_MS } from "./github.js";
import type { FetchRepoOptions } from "./github.js";
import { ParamError, parseCardRequest, parseOptions } from "./params.js";

export interface CardResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface ServiceDeps {
  token?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

const BASE_HEADERS = {
  "Content-Type": "image/svg+xml; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  // Avatars are embedded as data: URIs; keep https: for any remaining assets.
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:;",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "X-RBC-Requested, X-RBC-Canonical, X-RBC-Redirected",
};

function cacheHeader(maxAge: number, sMaxAge: number, swr = 0): string {
  return `public, max-age=${maxAge}, s-maxage=${sMaxAge}${swr ? `, stale-while-revalidate=${swr}` : ""}`;
}

function errorResponse(title: string, message: string, options: Partial<RenderOptions>, sMaxAge: number): CardResponse {
  // Error cards are served with HTTP 200 on purpose: GitHub's image proxy (camo) shows a
  // broken-image icon for non-2xx responses, which hides the helpful message.
  return {
    status: 200,
    headers: { ...BASE_HEADERS, "Cache-Control": cacheHeader(60, sMaxAge) },
    body: renderErrorCard(title, message, options),
  };
}

/**
 * Handles one hosted-API request: parses the query, fetches data, renders SVG.
 * Never throws — every failure becomes an error card.
 */
export async function handleCardRequest(
  query: URLSearchParams | Record<string, string | string[] | undefined>,
  deps: ServiceDeps = {},
): Promise<CardResponse> {
  let themeForErrors: Partial<RenderOptions> = {};
  try {
    themeForErrors = safeThemeOptions(query);
    const request = parseCardRequest(query);
    const now = deps.now?.() ?? new Date();
    const wrapped = isWrappedLayout(request.options.layout);
    const year = request.options.year ?? now.getUTCFullYear();
    const fetchOptions: FetchRepoOptions = {
      token: deps.token,
      fetch: deps.fetch,
      sparklineWeeks: wrapped ? Math.max(request.options.sparklineWeeks, 52) : request.options.sparklineWeeks,
      contributorsCount: request.options.contributorsCount,
      year,
      deadlineMs: wrapped ? Date.now() + WRAPPED_TOTAL_BUDGET_MS : undefined,
      statsRetryBudgetMs: wrapped ? STATS_RETRY_BUDGET_MS : undefined,
      include: {
        history: wrapped || !request.options.hide.has("sparkline"),
        contributors: wrapped || !request.options.hide.has("contributors"),
        release: !wrapped && !request.options.hide.has("release"),
        languages: !wrapped && !request.options.hide.has("languages"),
        counts: !wrapped && (!request.options.hide.has("issues") || !request.options.hide.has("prs")),
        wrapped,
      },
    };
    const data = await fetchRepoData(request.repo, fetchOptions);
    const svg = renderCard(data, { ...request.options, year }, now);
    return {
      status: 200,
      headers: {
        ...BASE_HEADERS,
        "Cache-Control": cacheHeader(request.cacheSeconds, request.cacheSeconds, 86_400),
        "X-RBC-Requested": data.requestedName ?? request.repo,
        "X-RBC-Canonical": data.fullName,
        "X-RBC-Redirected": data.redirected ? "true" : "false",
      },
      body: svg,
    };
  } catch (err) {
    if (err instanceof ParamError) return errorResponse("Invalid request", err.message, themeForErrors, 300);
    if (err instanceof GitHubError) {
      const titles = {
        not_found: "Repository not found",
        rate_limited: "Rate limit exceeded",
        unauthorized: "GitHub access error",
        network: "GitHub unreachable",
        unknown: "Something went wrong",
      } as const;
      const sMaxAge = err.kind === "not_found" ? 600 : err.kind === "rate_limited" ? 300 : 60;
      return errorResponse(titles[err.kind], err.message, themeForErrors, sMaxAge);
    }
    return errorResponse("Something went wrong", "Unexpected error while rendering the card.", themeForErrors, 60);
  }
}

/** Best-effort theme options so that error cards match the requested look. */
function safeThemeOptions(query: URLSearchParams | Record<string, string | string[] | undefined>): Partial<RenderOptions> {
  try {
    const { theme, colors, radius, hideBorder, layout } = parseOptions(query);
    return { theme, colors, radius, hideBorder, layout };
  } catch {
    return {};
  }
}
