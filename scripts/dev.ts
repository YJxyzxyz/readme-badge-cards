/** Tiny local dev server: serves public/ and /api/card — `npm run dev`, then open http://localhost:3000. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { handleCardRequest } from "../src/service.js";

const publicDir = resolve(import.meta.dirname, "../public");
const port = Number(process.env.PORT ?? 3000);
const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/api/card" || url.pathname === "/card.svg") {
    const result = await handleCardRequest(url.searchParams, { token: process.env.GITHUB_TOKEN });
    res.writeHead(result.status, result.headers).end(result.body);
    return;
  }
  const rel = url.pathname === "/" ? "index.html" : normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
  try {
    const body = await readFile(join(publicDir, rel));
    res.writeHead(200, { "Content-Type": types[extname(rel)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, () => console.log(`readme-badge-cards dev server on http://localhost:${port}`));
