"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cancelGenerationAction } from "@/actions/conversation.action";
import { readableMessage } from "@/lib/error-messages";
import { SseParser } from "@/lib/sse";
import type { AskQuestionBody, MessageSource, ToolCall } from "@/types/conversation";

export type StreamStatus = "idle" | "streaming" | "done" | "error" | "cancelled";

export interface ChatStreamState {
  status: StreamStatus;
  /** Assistant message id from the `metadata` event. */
  messageId: string | null;
  /** Conversation id from the `metadata` event (the playground creates its conversation on the first question). */
  conversationId: string | null;
  /** Set when regenerating an existing answer. */
  regeneratingId: string | null;
  content: string;
  sources: MessageSource[];
  retrievalCount: number | null;
  toolCalls: ToolCall[];
  /** Why tools are unavailable for this answer, e.g. the model cannot call tools. */
  toolsNotice: string | null;
  error: { code: string; message: string } | null;
}

const INITIAL: ChatStreamState = {
  status: "idle",
  messageId: null,
  conversationId: null,
  regeneratingId: null,
  content: "",
  sources: [],
  retrievalCount: null,
  toolCalls: [],
  toolsNotice: null,
  error: null,
};

const STOP_GRACE_MS = 1500;

interface Options {
  onFinished?: (state: ChatStreamState) => void;
}

/** Streams answers through the Next.js route handlers with fetch + ReadableStream + AbortController. */
export function useChatStream({ onFinished }: Options = {}) {
  const [state, setState] = useState<ChatStreamState>(INITIAL);
  const controllerRef = useRef<AbortController | null>(null);
  const stateRef = useRef<ChatStreamState>(INITIAL);
  const stopRequested = useRef(false);
  const finishedRef = useRef(onFinished);

  useEffect(() => {
    finishedRef.current = onFinished;
  }, [onFinished]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const update = useCallback((patch: Partial<ChatStreamState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState(stateRef.current);
  }, []);

  const consume = useCallback(
    async (url: string, init: RequestInit, regeneratingId: string | null) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      stopRequested.current = false;
      stateRef.current = { ...INITIAL, status: "streaming", regeneratingId };
      setState(stateRef.current);

      try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (!response.ok || !response.body) {
          const payload = (await response.json().catch(() => null)) as {
            error?: { code: string; message: string };
          } | null;
          const code = payload?.error?.code ?? "INTERNAL_ERROR";
          update({ status: "error", error: { code, message: readableMessage(code, payload?.error?.message) } });
          return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parser = new SseParser();
        let terminal = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const frame of parser.push(decoder.decode(value, { stream: true }))) {
            switch (frame.event) {
              case "metadata":
                update({
                  messageId: frame.data.message_id,
                  conversationId: frame.data.conversation_id ?? null,
                  retrievalCount: frame.data.retrieval_count,
                  toolsNotice: frame.data.tools_notice ?? null,
                });
                break;
              case "tool": {
                const call = frame.data;
                const others = stateRef.current.toolCalls.filter((c) => c.id !== call.id);
                update({ toolCalls: [...others, call].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })) });
                break;
              }
              case "token":
                update({ content: stateRef.current.content + frame.data.content });
                break;
              case "sources":
                update({ sources: frame.data.items });
                break;
              case "done":
                terminal = true;
                update({ status: "done", content: frame.data.content });
                break;
              case "cancelled":
                terminal = true;
                update({ status: "cancelled", content: frame.data.content });
                break;
              case "error":
                terminal = true;
                update({
                  status: "error",
                  error: { code: frame.data.code, message: readableMessage(frame.data.code, frame.data.message) },
                });
                break;
              case "malformed":
                // Ignore a malformed frame; never crash the stream on bad data.
                break;
            }
          }
        }
        if (!terminal) {
          update(
            stopRequested.current
              ? { status: "cancelled" }
              : { status: "error", error: { code: "STREAM_INTERRUPTED", message: readableMessage("STREAM_INTERRUPTED") } },
          );
        }
      } catch (error) {
        if (controller.signal.aborted || stopRequested.current) {
          update({ status: "cancelled" });
        } else {
          update({
            status: "error",
            error: { code: "BACKEND_UNAVAILABLE", message: readableMessage("BACKEND_UNAVAILABLE") },
          });
          console.error("[chat-stream] stream failed", error);
        }
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
        finishedRef.current?.(stateRef.current);
      }
    },
    [update],
  );

  /** POST a JSON body to any route handler that answers with the chat SSE events (e.g. the Studio playground). */
  const post = useCallback(
    (url: string, body: unknown) =>
      consume(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, null),
    [consume],
  );

  const ask = useCallback(
    (conversationId: string, body: AskQuestionBody) =>
      post(`/api/chat/${encodeURIComponent(conversationId)}/stream`, body),
    [post],
  );

  const regenerate = useCallback(
    (messageId: string) => consume(`/api/messages/${encodeURIComponent(messageId)}/regenerate`, { method: "POST" }, messageId),
    [consume],
  );

  /** Ask the backend to stop, then abort the connection if it has not closed by itself. */
  const stop = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;
    stopRequested.current = true;
    const messageId = stateRef.current.messageId;
    if (messageId) {
      await cancelGenerationAction(messageId).catch(() => null);
      setTimeout(() => {
        if (controllerRef.current === controller) controller.abort();
      }, STOP_GRACE_MS);
    } else {
      controller.abort();
    }
  }, []);

  const reset = useCallback(() => {
    stateRef.current = INITIAL;
    setState(INITIAL);
  }, []);

  return { state, ask, post, regenerate, stop, reset, isStreaming: state.status === "streaming" };
}
