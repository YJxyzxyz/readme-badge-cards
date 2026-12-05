import type { CardResponse } from "./service.js";

function cacheHeader(maxAge: number, sMaxAge: number, swr = 0): string {
  return `public, max-age=${maxAge}, s-maxage=${sMaxAge}${swr ? `, stale-while-revalidate=${swr}` : ""}`;
}

function firstParam(
  query: URLSearchParams | Record<string, string | string[] | undefined>,
  key: string,
): string {
  if (query instanceof URLSearchParams) return (query.get(key) ?? "").trim();
  const raw = query[key];
  if (Array.isArray(raw)) return (raw[0] ?? "").trim();
  return (raw ?? "").trim();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveShareLayouts(layoutRaw: string): { pngLayout: string; svgLayout: string; kind: "cover" | "wrapped" } {
  const layout = (layoutRaw || "cover-og").toLowerCase();
  if (layout === "wrapped" || layout === "wrapped-og") {
    return { pngLayout: "wrapped-og", svgLayout: "wrapped", kind: "wrapped" };
  }
  return { pngLayout: "cover-og", svgLayout: "cover", kind: "cover" };
}


const SAMPLE_COVER_STRUCTURE: Record<string, "volume" | "split" | "severed" | "maiden"> = {
  "markedjs/marked": "volume",
  "lukeed/clsx": "split",
  "debug-js/debug": "severed",
};

function resolveCoverStructure(
  repo: string,
  structureRaw: string,
): "volume" | "split" | "severed" | "maiden" {
  const raw = structureRaw.toLowerCase();
  if (raw === "volume" || raw === "split" || raw === "severed" || raw === "maiden") return raw;
  return SAMPLE_COVER_STRUCTURE[repo.toLowerCase()] ?? "volume";
}

/**
 * HTML share page with og:image / Twitter card meta pointing at the PNG endpoint.
 * Crawlers (X, Slack, …) need server-rendered meta — not client-side JS.
 */
export function handleSharePageRequest(
  query: URLSearchParams | Record<string, string | string[] | undefined>,
  opts: { origin?: string } = {},
): CardResponse {
  const origin = (opts.origin ?? "https://readme-badge-cards.vercel.app").replace(/\/$/, "");
  const repo = firstParam(query, "repo") || "owner/name";
  const theme = firstParam(query, "theme") || "dark";
  const year = firstParam(query, "year");
  const titleMode = firstParam(query, "title_mode") || "canonical";
  const { pngLayout, svgLayout, kind } = resolveShareLayouts(firstParam(query, "layout"));
  const coverStructure = kind === "cover" ? resolveCoverStructure(repo, firstParam(query, "structure")) : "volume";

  const pngParams = new URLSearchParams({
    repo,
    theme,
    layout: pngLayout,
    title_mode: titleMode,
  });
  if (year) pngParams.set("year", year);
  const svgParams = new URLSearchParams({
    repo,
    theme,
    layout: svgLayout,
    title_mode: titleMode,
  });
  if (year) svgParams.set("year", year);

  const pngUrl = `${origin}/api/card.png?${pngParams.toString()}`;
  const shareQs = new URLSearchParams({ repo, theme, title_mode: titleMode, layout: pngLayout });
  if (year) shareQs.set("year", year);
  if (kind === "cover") shareQs.set("structure", coverStructure);
  const shareUrl = `${origin}/share?${shareQs.toString()}`;
  const svgUrl = `${origin}/api/card?${svgParams.toString()}`;
  const githubUrl = `https://github.com/${repo}`;
  const title =
    kind === "wrapped"
      ? `${repo} · Repo Wrapped ${year || "this year"}`
      : `${repo} · Project cover`;
  const description =
    kind === "wrapped"
      ? `Year-end project story for ${repo} — shareable Repo Wrapped card.`
      : `Project cover for ${repo} — the repository’s own arc shape, shareable as PNG.`;

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(shareUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeHtml(pngUrl)}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(pngUrl)}" />
  <style>
    :root { color-scheme: light dark; --bg:#070b14; --fg:#e6edf3; --muted:#8b949e; --accent:#67e8f9; --card:#0e1524; --line:#243044; }
    body { margin:0; font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; background:var(--bg); color:var(--fg); }
    main { max-width: 920px; margin: 0 auto; padding: 40px 20px 72px; }
    .eyebrow { font:12px/1 ui-monospace,Menlo,monospace; letter-spacing:.16em; text-transform:uppercase; color:var(--muted); margin:0 0 10px; }
    h1 { font-size: 26px; margin: 0 0 8px; }
    p { color: var(--muted); }
    .stage { margin: 24px 0; padding: 16px; border:1px dashed var(--line); border-radius:16px; background:var(--card); text-align:center; overflow:hidden; }
    .cover-stage { opacity:0; transform:translateY(18px); }
    .cover-stage img { max-width:100%; height:auto; border-radius:10px; display:block; margin:0 auto; }
    /* Structure-specific performances (same rule as the landing — not one shared fade). */
    .cover-stage[data-structure="volume"] { animation: volume-rise 1.15s cubic-bezier(.2,.8,.2,1) .05s forwards; }
    .cover-stage[data-structure="split"] { animation: split-reveal 1.2s cubic-bezier(.2,.8,.2,1) .18s forwards; }
    .cover-stage[data-structure="severed"] { animation: severed-cut 1.35s cubic-bezier(.2,.8,.2,1) .3s forwards; }
    .cover-stage[data-structure="maiden"] { animation: volume-rise 1.15s cubic-bezier(.2,.8,.2,1) .05s forwards; }
    .cover-stage[data-structure="volume"] img { transform-origin: 50% 100%; animation: volume-deck 1.3s cubic-bezier(.2,.8,.2,1) .05s both; }
    .cover-stage[data-structure="split"] img { clip-path: inset(0 55% 0 0); animation: split-fill 1.25s cubic-bezier(.2,.8,.2,1) .18s forwards; }
    .cover-stage[data-structure="severed"] img { animation: severed-chain 1.4s cubic-bezier(.2,.8,.2,1) .3s both; }
    .cover-stage[data-structure="maiden"] img { transform-origin: 0 100%; animation: volume-deck 1.2s cubic-bezier(.2,.8,.2,1) .05s both; }
    .stage-wrapped img { max-width:100%; height:auto; border-radius:10px; opacity:0; transform:translateY(16px) scale(.985); animation:cover-in 1s cubic-bezier(.2,.8,.2,1) .18s forwards; }
    @keyframes cover-in { to { opacity:1; transform:none; } }
    @keyframes volume-rise { to { opacity:1; transform:none; } }
    @keyframes volume-deck { from { transform: scaleY(.86); filter: brightness(.85); } to { transform:none; filter:none; } }
    @keyframes split-reveal { to { opacity:1; transform:none; } }
    @keyframes split-fill { to { clip-path: inset(0 0 0 0); } }
    @keyframes severed-cut { 0% { opacity:0; transform: translateY(18px); } 60% { opacity:1; transform:none; } 100% { opacity:1; transform:none; } }
    @keyframes severed-chain {
      0% { filter: brightness(.7); transform: scaleX(.97); }
      55% { filter: brightness(1); transform: scaleX(1); }
      70% { filter: contrast(1.05); }
      100% { filter: none; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      .cover-stage, .cover-stage img, .stage-wrapped img { animation:none !important; opacity:1 !important; transform:none !important; clip-path:none !important; filter:none !important; }
    }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
    pre { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:12px; overflow:auto; }
    a { color: var(--accent); }
    .row { display:flex; gap:8px; align-items:flex-start; margin: 8px 0 20px; }
    .row pre { flex:1; margin:0; }
    button { font:inherit; font-weight:600; border:0; border-radius:8px; padding:8px 12px; background:var(--accent); color:#041018; cursor:pointer; }
  </style>
</head>
<body>
<main>
  <p class="eyebrow">${kind === "cover" ? "Project cover" : "Repo Wrapped"}</p>
  <h1>${escapeHtml(title)}</h1>
  <p>${
    kind === "cover"
      ? "Copy the share link for X / Slack (PNG Open Graph). README Markdown uses the static SVG cover."
      : "Copy the share link for X / Slack (PNG Open Graph). README Markdown still uses the SVG Wrapped card."
  }</p>
  <div class="stage ${kind === "cover" ? "cover-stage" : "stage-wrapped"}"${kind === "cover" ? ` data-structure="${coverStructure}"` : ""}><img src="${escapeHtml(pngUrl)}" width="1200" height="630" alt="${escapeHtml(title)}" /></div>
  <h2 style="font-size:15px;margin:20px 0 8px">Share URL (unfurls as PNG)</h2>
  <div class="row"><pre id="share">${escapeHtml(shareUrl)}</pre><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('share').textContent)">Copy</button></div>
  <h2 style="font-size:15px;margin:20px 0 8px">Direct PNG</h2>
  <div class="row"><pre id="png">${escapeHtml(pngUrl)}</pre><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('png').textContent)">Copy</button></div>
  <h2 style="font-size:15px;margin:20px 0 8px">README Markdown (SVG)</h2>
  <pre>[![${escapeHtml(kind === "cover" ? "Project cover" : "Repo Wrapped")}](${escapeHtml(svgUrl)}](${escapeHtml(githubUrl)})</pre>
  <p style="margin-top:28px"><a href="${escapeHtml(githubUrl)}">View repository</a> · <a href="${escapeHtml(origin)}/">Preview studio</a> · <a href="https://github.com/YJxyzxyz/readme-badge-cards">readme-badge-cards</a></p>
</main>
</body>
</html>
`;

  return {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cacheHeader(300, 3_600, 86_400),
      "Access-Control-Allow-Origin": "*",
    },
    body,
  };
}
