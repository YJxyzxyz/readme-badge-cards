import { handleCardPngRequest } from "../src/png.js";

interface VercelRequest {
  url?: string;
  method?: string;
}
interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): unknown;
  send(body: string | Buffer): unknown;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const result = await handleCardPngRequest(url.searchParams, {
    token: process.env.GITHUB_TOKEN,
  });
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  res.status(result.status).send(result.body);
}
