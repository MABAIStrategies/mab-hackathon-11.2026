// POST /api/levelup -> { meta, claim? }. Vercel Web-standard handler (no extra packages).
// Logic lives in server/levelup/handler.ts. Extended by LVL-02/03 via exported functions only.
import { handleLevelUp } from "../../server/levelup/handler";

export async function POST(request: Request): Promise<Response> {
  return handleLevelUp(request);
}
