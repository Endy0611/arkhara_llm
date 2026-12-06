import { connection } from "next/server";

import { getAuth } from "@/lib/auth";

/** Better Auth endpoints (sign-in, sign-out, sign-up for the first owner only, change password, sessions). */
async function handle(request: Request): Promise<Response> {
  await connection();
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;