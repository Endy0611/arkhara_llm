import { act, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/conversation.action", () => ({ cancelGenerationAction: vi.fn() }));

import { ToolCallList, toolLabel } from "@/components/chat/tool-calls";
import { useChatStream } from "@/hooks/use-chat-stream";
import { frame, renderWithProviders, sseResponse } from "@/test/utils";
import type { ToolCall } from "@/types/conversation";

const CALC: ToolCall = {
  id: "tool-1",
  name: "calculator",
  source: "builtin",
  internet: false,
  arguments: '{"expression": "6*7"}',
  status: "done",
  summary: "= 42",
  duration_ms: 3,
};

afterEach(() => vi.unstubAllGlobals());

describe("tool calls", () => {
  it("labels built-in and MCP tools", () => {
    expect(toolLabel(CALC)).toBe("Calculator");
    expect(toolLabel({ name: "mcp_files__read", source: "mcp:files" })).toBe("files · read");
  });

  it("shows the result and expands to show the input", async () => {
    renderWithProviders(<ToolCallList calls={[CALC]} />);
    expect(screen.getByText("Calculator")).toBeInTheDocument();
    expect(screen.getByText("= 42")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByText('{"expression": "6*7"}')).toBeInTheDocument();
  });

  it("marks internet tools as online and failures as failed", () => {
    renderWithProviders(
      <ToolCallList
        calls={[
          { ...CALC, id: "tool-1", name: "get_news", internet: true, summary: "5 headlines" },
          { ...CALC, id: "tool-2", status: "error", summary: "Internet tools are off" },
        ]}
      />,
    );
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.getByLabelText("Failed")).toBeInTheDocument();
  });

  it("collects tool events from the stream, replacing running with done", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        sseResponse([
          frame("metadata", {
            message_id: "m1",
            user_message_id: "u1",
            conversation_id: "c1",
            retrieval_count: 0,
            model: "q",
            tools_notice: null,
          }),
          frame("tool", { ...CALC, status: "running", summary: null }),
          frame("tool", CALC),
          frame("token", { content: "42" }),
          frame("sources", { items: [] }),
          frame("done", { status: "COMPLETE", content: "42", invalid_citations: [] }),
        ]),
      ),
    );
    const { result } = renderHook(() => useChatStream());
    await act(() => result.current.ask("c1", { question: "6*7?", document_scope: "all", document_ids: [] }));
    expect(result.current.state.toolCalls).toEqual([CALC]);
    expect(result.current.state.content).toBe("42");
  });
});
