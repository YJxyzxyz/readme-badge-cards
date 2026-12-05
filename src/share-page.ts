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
    .cover-stage.cover-shape-host { border-radius:10px; }
    .cover-stage img { max-width:100%; height:auto; border-radius:10px; display:block; margin:0 auto; }
    .stage-wrapped img { max-width:100%; height:auto; border-radius:10px; opacity:0; transform:translateY(16px) scale(.985); animation:cover-in 1s cubic-bezier(.2,.8,.2,1) .18s forwards; }
    @keyframes cover-in { to { opacity:1; transform:none; } }
    /* Frame fades in; the performance is inside the SVG shapes (not whole-card scale/wipe). */
    .cover-card, .cover-stage.cover-shape-host {
      opacity: 0;
      animation: frame-in .5s ease forwards;
    }
    .cover-card[data-structure="volume"] { animation-delay: .05s; }
    .cover-card[data-structure="split"], .cover-stage[data-structure="split"] { animation-delay: .12s; }
    .cover-card[data-structure="severed"], .cover-stage[data-structure="severed"] { animation-delay: .2s; }
    .cover-card svg, .cover-stage svg { width: 100%; height: auto; display: block; }
    @keyframes frame-in { to { opacity: 1; } }

    /* VOLUME — deck rises from the floor; release columns grow upward. */
    .cover-card[data-structure="volume"] .rbc-deck,
    .cover-stage[data-structure="volume"] .rbc-deck {
      transform-box: fill-box; transform-origin: 50% 100%;
      animation: deck-rise 1.15s cubic-bezier(.2,.8,.2,1) .08s both;
    }
    .cover-card[data-structure="volume"] .rbc-cols rect,
    .cover-stage[data-structure="volume"] .rbc-cols rect {
      transform-box: fill-box; transform-origin: 50% 100%;
      animation: cols-grow 1.05s cubic-bezier(.2,.8,.2,1) .35s both;
    }
    @keyframes deck-rise {
      from { transform: scaleY(0.12); opacity: .35; }
      to { transform: none; opacity: 1; }
    }
    @keyframes cols-grow {
      from { transform: scaleY(0); opacity: 0; }
      to { transform: none; opacity: 1; }
    }

    /* SPLIT — solid mass holds, quiet field opens to the right, cutoff drops. */
    .cover-card[data-structure="split"] .rbc-mass,
    .cover-card[data-structure="split"] .rbc-mass-stroke,
    .cover-stage[data-structure="split"] .rbc-mass,
    .cover-stage[data-structure="split"] .rbc-mass-stroke {
      transform-box: fill-box; transform-origin: 0 100%;
      animation: mass-hold 0.9s cubic-bezier(.2,.8,.2,1) .1s both;
    }
    .cover-card[data-structure="split"] .rbc-field,
    .cover-stage[data-structure="split"] .rbc-field {
      transform-box: fill-box; transform-origin: 0 50%;
      animation: field-open 1.2s cubic-bezier(.2,.8,.2,1) .28s both;
    }
    .cover-card[data-structure="split"] .rbc-cut,
    .cover-stage[data-structure="split"] .rbc-cut {
      stroke-dasharray: 600; stroke-dashoffset: 600;
      animation: cut-draw 0.85s ease .22s forwards;
    }
    @keyframes mass-hold {
      from { transform: scaleX(0.92); opacity: .5; }
      to { transform: none; opacity: 1; }
    }
    @keyframes field-open {
      from { transform: scaleX(0); opacity: 0; }
      to { transform: none; opacity: 1; }
    }
    @keyframes cut-draw { to { stroke-dashoffset: 0; } }

    /* SEVERED — chain present, gap cuts open between the two edges. */
    .cover-card[data-structure="severed"] .rbc-chain,
    .cover-stage[data-structure="severed"] .rbc-chain {
      animation: chain-settle 0.7s ease .08s both;
    }
    .cover-card[data-structure="severed"] .rbc-gap,
    .cover-stage[data-structure="severed"] .rbc-gap {
      transform-box: fill-box; transform-origin: 50% 50%;
      animation: gap-cut 1.15s cubic-bezier(.2,.8,.2,1) .28s both;
    }
    .cover-card[data-structure="severed"] .rbc-cut,
    .cover-stage[data-structure="severed"] .rbc-cut {
      stroke-dasharray: 400; stroke-dashoffset: 400;
      animation: cut-draw 0.9s ease .35s forwards;
    }
    .cover-card[data-structure="severed"] .rbc-gap-label,
    .cover-stage[data-structure="severed"] .rbc-gap-label {
      opacity: 0; animation: label-in .5s ease .7s forwards;
    }
    @keyframes chain-settle {
      from { opacity: .4; transform: translateY(6px); }
      to { opacity: 1; transform: none; }
    }
    @keyframes gap-cut {
      from { transform: scaleX(0.04); opacity: .2; }
      to { transform: none; opacity: 1; }
    }
    @keyframes label-in { to { opacity: 1; } }

    @media (prefers-reduced-motion: reduce) {
      .cover-card, .cover-stage.cover-shape-host,
      .cover-card .rbc-deck, .cover-stage .rbc-deck,
      .cover-card .rbc-cols rect, .cover-stage .rbc-cols rect,
      .cover-card .rbc-mass, .cover-card .rbc-mass-stroke, .cover-stage .rbc-mass, .cover-stage .rbc-mass-stroke,
      .cover-card .rbc-field, .cover-stage .rbc-field,
      .cover-card .rbc-cut, .cover-stage .rbc-cut,
      .cover-card .rbc-chain, .cover-stage .rbc-chain,
      .cover-card .rbc-gap, .cover-stage .rbc-gap,
      .cover-card .rbc-gap-label, .cover-stage .rbc-gap-label {
        animation: none !important; opacity: 1 !important; transform: none !important;
        stroke-dashoffset: 0 !important; filter: none !important; clip-path: none !important;
      }
    }

    .cover-stage[data-structure="maiden"] .rbc-deck {
      transform-box: fill-box; transform-origin: 0 100%;
      animation: deck-rise 1.1s cubic-bezier(.2,.8,.2,1) .08s both;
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
  ${
    kind === "cover"
      ? `<div class="stage cover-stage cover-shape-host" data-structure="${coverStructure}" data-rbc-inline-svg="${escapeHtml(svgUrl)}" data-alt="${escapeHtml(title)}"></div>`
      : `<div class="stage stage-wrapped"><img src="${escapeHtml(pngUrl)}" width="1200" height="630" alt="${escapeHtml(title)}" /></div>`
  }
  <h2 style="font-size:15px;margin:20px 0 8px">Share URL (unfurls as PNG)</h2>
  <div class="row"><pre id="share">${escapeHtml(shareUrl)}</pre><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('share').textContent)">Copy</button></div>
  <h2 style="font-size:15px;margin:20px 0 8px">Direct PNG</h2>
  <div class="row"><pre id="png">${escapeHtml(pngUrl)}</pre><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('png').textContent)">Copy</button></div>
  <h2 style="font-size:15px;margin:20px 0 8px">README Markdown (SVG)</h2>
  <pre>[![${escapeHtml(kind === "cover" ? "Project cover" : "Repo Wrapped")}](${escapeHtml(svgUrl)}](${escapeHtml(githubUrl)})</pre>
  <p style="margin-top:28px"><a href="${escapeHtml(githubUrl)}">View repository</a> · <a href="${escapeHtml(origin)}/">Preview studio</a> · <a href="https://github.com/YJxyzxyz/readme-badge-cards">readme-badge-cards</a></p>
</main>
<script>
async function rbcInlineCoverShapes(root = document) {
  const hosts = root.querySelectorAll("[data-rbc-inline-svg]");
  await Promise.all([...hosts].map(async (host) => {
    const src = host.getAttribute("data-rbc-inline-svg");
    if (!src) return;
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      const doc = new DOMParser().parseFromString(text, "image/svg+xml");
      const svg = doc.documentElement;
      if (!svg || svg.tagName.toLowerCase() !== "svg") throw new Error("not svg");
      svg.setAttribute("width", "100%");
      svg.removeAttribute("height");
      svg.style.display = "block";
      svg.style.margin = "0 auto";
      svg.style.borderRadius = "10px";
      host.replaceChildren(svg);
    } catch (err) {
      const img = document.createElement("img");
      img.src = document.querySelector('meta[property="og:image"]')?.content || src;
      img.alt = host.getAttribute("data-alt") || "Project cover";
      img.width = 1200; img.height = 630;
      host.replaceChildren(img);
    }
  }));
}
rbcInlineCoverShapes();
</script>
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
