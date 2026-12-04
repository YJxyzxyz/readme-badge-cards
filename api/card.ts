import { handleCardRequest } from "../src/service.js";

// Minimal structural types so that we do not need the `@vercel/node` package.
interface VercelRequest {
  url?: string;
  method?: string;
}
interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): unknown;
  send(body: string): unknown;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const result = await handleCardRequest(url.searchParams, {
    // Set GITHUB_TOKEN in your Vercel project to lift the 60 requests/hour anonymous limit.
    token: process.env.GITHUB_TOKEN,
  });
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  res.status(result.status).send(result.body);
}
