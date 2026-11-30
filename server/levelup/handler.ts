// POST /api/levelup request handling (LVL-01). Kept out of api/ so it is unit-testable.
// LVL-02 and LVL-03 extend this by importing `fetchMeta` and adding steps after it; they must not
// change the exported signature of `handleLevelUp`.
import { LevelUpRequestSchema } from "../../src/contracts";
import { defaultDeps, UrlGuardError, type SafeFetchDeps } from "../lib/guard/url";
import { fetchMeta, type LevelUpMeta } from "./fetchMeta";

const MAX_REQUEST_BYTES = 16 * 1024;

export interface LevelUpRouteResponse {
  meta: LevelUpMeta | null;
  claim?: { node_id: string };
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function handleLevelUp(request: Request, deps: SafeFetchDeps = defaultDeps): Promise<Response> {
  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_REQUEST_BYTES) return json({ error: "invalid_request" }, 400);
    raw = JSON.parse(text);
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const parsed = LevelUpRequestSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "invalid_request" }, 400);
  const { url, claim } = parsed.data;

  // Claim-only requests never touch the network.
  if (url === undefined) {
    const body: LevelUpRouteResponse = { meta: null, ...(claim ? { claim } : {}) };
    return json(body, 200);
  }

  try {
    const meta = await fetchMeta(url, deps);
    const body: LevelUpRouteResponse = { meta, ...(claim ? { claim } : {}) };
    return json(body, 200);
  } catch (err) {
    // Fixed error codes only: never echo the URL or the guard reason back to the caller.
    if (err instanceof UrlGuardError) return json({ error: "url_rejected" }, 400);
    return json({ error: "internal" }, 500);
  }
}
