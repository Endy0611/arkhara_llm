import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/conversation.action", () => ({
  cancelGenerationAction: vi.fn().mockResolvedValue({ success: true, data: { cancelled: true }, error: null }),
}));

import { cancelGenerationAction } from "@/actions/conversation.action";
import { useChatStream } from "@/hooks/use-chat-stream";
import { frame, sseResponse } from "@/test/utils";

const BODY = { question: "What is DI?", document_scope: "all" as const, document_ids: [], top_k: 3 };
const SOURCE = {
  label: 1,
  rank: 1,
  document_id: "d",
  document_name: "java.pdf",
  chunk_id: "c",
  page_number: 2,
  cosine_distance: 0.18,
  cited: true,
};

afterEach(() => vi.unstubAllGlobals());

describe("useChatStream", () => {
  it("streams tokens, sources and done through the route handler", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        frame("metadata", { message_id: "m1", user_message_id: "u1", conversation_id: "c1", retrieval_count: 1, model: "q" }),
        frame("token", { content: "Dependency " }),
        frame("token", { content: "injection [SOURCE 1]" }),
        frame("sources", { items: [SOURCE] }),
        frame("done", { status: "COMPLETE", content: "Dependency injection [SOURCE 1]", invalid_citations: [] }),
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onFinished = vi.fn();
    const { result } = renderHook(() => useChatStream({ onFinished }));
    await act(() => result.current.ask("c1", BODY));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/chat/c1/stream");
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual(BODY);
    expect(result.current.state).toMatchObject({
      status: "done",
      messageId: "m1",
      content: "Dependency injection [SOURCE 1]",
      sources: [SOURCE],
      retrievalCount: 1,
    });
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("reports backend error events", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(sseResponse([frame("error", { code: "OLLAMA_UNAVAILABLE", message: "x" })])),
    );
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", BODY));
    expect(result.current.state.status).toBe("error");
    expect(result.current.state.error?.message).toContain("Ollama");
  });

  it("reports a JSON error response before streaming", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: { code: "NO_READY_DOCUMENTS", message: "No indexed documents." } }, { status: 422 }),
      ),
    );
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", BODY));
    expect(result.current.state.error).toEqual({ code: "NO_READY_DOCUMENTS", message: "No indexed documents." });
  });

  it("treats a stream that ends without a terminal event as interrupted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(sseResponse([frame("token", { content: "partial" })])));
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", BODY));
    expect(result.current.state.status).toBe("error");
    expect(result.current.state.error?.code).toBe("STREAM_INTERRUPTED");
    expect(result.current.state.content).toBe("partial");
  });

  it("skips malformed frames", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        sseResponse([
          "event: token\ndata: {broken\n\n",
          frame("token", { content: "ok" }),
          frame("done", { status: "COMPLETE", content: "ok", invalid_citations: [] }),
        ]),
      ),
    );
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", BODY));
    expect(result.current.state).toMatchObject({ status: "done", content: "ok" });
  });

  it("handles the cancelled event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(sseResponse([frame("cancelled", { status: "CANCELLED", content: "Depend" })])),
    );
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", BODY));
    expect(result.current.state).toMatchObject({ status: "cancelled", content: "Depend" });
  });

  it("stop asks the backend to cancel and aborts the request", async () => {
    let capturedSignal: AbortSignal | undefined;
    const encoder = new TextEncoder();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        capturedSignal = init.signal ?? undefined;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                frame("metadata", { message_id: "m9", user_message_id: "u", conversation_id: "c", retrieval_count: 1, model: "q" }),
              ),
            );
            init.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
          },
        });
        return Promise.resolve(new Response(body, { status: 200 }));
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(() => useChatStream());
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.ask("c1", BODY);
    });
    await waitFor(() => expect(result.current.state.messageId).toBe("m9"));
    await act(() => result.current.stop());
    expect(cancelGenerationAction).toHaveBeenCalledWith("m9");
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await pending;
    });
    expect(capturedSignal?.aborted).toBe(true);
    expect(result.current.state.status).toBe("cancelled");
    vi.useRealTimers();
  });

  it("regenerate calls the regenerate route", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(sseResponse([frame("done", { status: "COMPLETE", content: "new", invalid_citations: [] })]));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.regenerate("m1"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/messages/m1/regenerate");
    expect(result.current.state).toMatchObject({ status: "done", regeneratingId: "m1", content: "new" });
  });
});

describe("useChatStream.post (Studio playground)", () => {
  it("posts a JSON body to any route and keeps the conversation id from the metadata event", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        frame("metadata", { message_id: "m1", user_message_id: "u1", conversation_id: "conv-9", retrieval_count: 0, model: "q" }),
        frame("done", { status: "COMPLETE", content: "ok", invalid_citations: [] }),
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.post("/api/bots/b1/playground", { question: "Hi" }));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/bots/b1/playground");
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({ question: "Hi" });
    expect(result.current.state).toMatchObject({ status: "done", conversationId: "conv-9", messageId: "m1" });
  });
});