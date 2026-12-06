import { requireOwner } from "@/lib/auth-guard";
import { jsonError, proxyError, unauthorized } from "@/lib/stream-proxy";
import { uuidSchema } from "@/lib/validation";
import { openPageImage } from "@/services/document.service";

const MAX_PAGE = 100_000;
const CHUNK_ID_MAX = 200;

/**
 * PNG of one PDF page, optionally with the cited chunk highlighted.
 * Documented exception (docs/decisions.md D-25): an <img> cannot call a server action.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/documents/[id]/pages/[page]">) {
  if (!(await requireOwner())) return unauthorized();
  const { id, page } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError("DOCUMENT_NOT_FOUND", null, 404);
  const pageNumber = Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > MAX_PAGE) {
    return jsonError("VALIDATION_ERROR", "The page number is invalid.", 422);
  }
  const url = new URL(request.url);
  const chunkId = url.searchParams.get("chunk_id") ?? undefined;
  if (chunkId && chunkId.length > CHUNK_ID_MAX) return jsonError("VALIDATION_ERROR", "The chunk id is invalid.", 422);
  const zoomRaw = url.searchParams.get("zoom");
  const zoom = zoomRaw === null ? undefined : Number(zoomRaw);
  if (zoom !== undefined && (!Number.isFinite(zoom) || zoom < 1 || zoom > 3)) {
    return jsonError("VALIDATION_ERROR", "The zoom must be between 1 and 3.", 422);
  }
  try {
    const upstream = await openPageImage(id, pageNumber, chunkId, zoom);
    return new Response(upstream.body, {
      status: 200,
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    return proxyError(error);
  }
}