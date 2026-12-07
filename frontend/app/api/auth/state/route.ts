import { connection } from "next/server";

import { emailEnabled, registrationOpen, sessionFromHeaders } from "@/lib/auth";

/** Public: `{ signedIn, registrationOpen, emailEnabled }` and nothing else. A static segment, so it wins over [...all]. */
export async function GET(request: Request) {
  await connection(); // never prerendered at build time
  let state = { signedIn: false, registrationOpen: false, emailEnabled: false };
  try {
    state = {
      signedIn: (await sessionFromHeaders(request.headers)) !== null,
      registrationOpen: await registrationOpen(),
      emailEnabled: await emailEnabled(),
    };
  } catch {
    // Auth storage unavailable: report the safe default.
  }
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}