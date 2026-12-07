import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "@/lib/api";
import { requireOwner } from "@/lib/auth-guard";

describe("apiFetch (FR-15)", () => {
  beforeEach(() => {
    vi.stubEnv("API_BASE_URL", "http://backend.test/api/v1/");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns parsed JSON and joins the base URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiFetch("/system/status")).resolves.toEqual({ ok: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe("http://backend.test/api/v1/system/status");
  });

  it("sends the signed-in user's id and role on every call", async () => {
    vi.mocked(requireOwner).mockResolvedValueOnce({ userId: "u-42", email: "x@example.com", role: "user" });
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/documents");
    const sent = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers);
    expect(sent.get("X-User-Id")).toBe("u-42");
    expect(sent.get("X-User-Role")).toBe("user");
  });

  it("makes no backend call without a session", async () => {
    vi.mocked(requireOwner).mockResolvedValueOnce(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiFetch("/documents")).rejects.toMatchObject({ code: "UNAUTHORIZED", status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends JSON bodies with a content type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/x", { method: "PUT", json: { a: 1 } });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it("parses the error envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: { code: "MODEL_NOT_FOUND", message: "nope", details: { model: "m" } } }, { status: 422 }),
      ),
    );
    await expect(apiFetch("/x")).rejects.toMatchObject({
      code: "MODEL_NOT_FOUND",
      message: "nope",
      status: 422,
      details: { model: "m" },
    });
  });

  it("maps network failure to BACKEND_UNAVAILABLE", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(apiFetch("/x")).rejects.toMatchObject({ code: "BACKEND_UNAVAILABLE", status: 503 });
  });

  it("times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        });
      }),
    );
    await expect(apiFetch("/x", { timeoutMs: 20 })).rejects.toMatchObject({
      code: "BACKEND_UNAVAILABLE",
      message: "The backend did not respond in time.",
    });
  });

  it("maps an unparseable error body to INTERNAL_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>oops</html>", { status: 502 })));
    await expect(apiFetch("/x")).rejects.toMatchObject({ code: "INTERNAL_ERROR", status: 502 });
  });

  it("returns undefined for 204", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(apiFetch("/x", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("throws a configuration error when API_BASE_URL is missing", async () => {
    vi.stubEnv("API_BASE_URL", "");
    vi.stubGlobal("fetch", vi.fn());
    await expect(apiFetch("/x")).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch("/x")).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
  });
});
