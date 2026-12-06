import { requireOwner } from "@/lib/auth-guard";
import { proxyError, unauthorized } from "@/lib/stream-proxy";
import { openBackup } from "@/services/system.service";

/** Backup zip download. Documented exception (docs/decisions.md D-25): a plain link cannot call a server action. */
export async function GET() {
  if (!(await requireOwner())) return unauthorized();
  try {
    const upstream = await openBackup();
    const headers = new Headers({
      "Content-Type": "application/zip",
      "Cache-Control": "no-store",
    });
    const disposition = upstream.headers.get("content-disposition");
    if (disposition) headers.set("Content-Disposition", disposition);
    return new Response(upstream.body, { status: 200, headers });
  } catch (error) {
    return proxyError(error);
  }
}