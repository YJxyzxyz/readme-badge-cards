import { handleSharePageRequest } from "../src/share-page.js";

interface VercelRequest {
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
}
interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): unknown;
  send(body: string): unknown;
}

function requestOrigin(req: VercelRequest): string {
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const hostHeader = req.headers?.["x-forwarded-host"] ?? req.headers?.host;
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  if (proto && host) return `${proto}://${host}`;
  return "https://readme-badge-cards.vercel.app";
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const result = handleSharePageRequest(url.searchParams, { origin: requestOrigin(req) });
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  res.status(result.status).send(result.body);
}
