import { connection } from "next/server";

import { ownerExists, sessionFromHeaders } from "@/lib/auth";

/** Public: `{ ownerExists, signedIn }` and nothing else. A static segment, so it wins over the [...all] handler. */
export async function GET(request: Request) {
  await connection(); // never prerendered at build time
  let state = { ownerExists: false, signedIn: false };
  try {
    state = { ownerExists: await ownerExists(), signedIn: (await sessionFromHeaders(request.headers)) !== null };
  } catch {
    // Auth storage unavailable: report the safe default.
  }
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}