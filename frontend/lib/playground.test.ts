import { describe, expect, it } from "vitest";

import { checkPlaygroundRequest } from "@/lib/playground";
import { BOT_ID, DOC_A } from "@/test/bot";

describe("checkPlaygroundRequest (playground route handler validation)", () => {
  it("accepts a question and trims it", () => {
    expect(checkPlaygroundRequest(BOT_ID, { question: "  What is the leave policy?  " })).toEqual({
      ok: true,
      botId: BOT_ID,
      body: { question: "What is the leave policy?" },
    });
  });

  it("accepts a conversation id from an earlier answer", () => {
    const result = checkPlaygroundRequest(BOT_ID, { question: "And sick leave?", conversation_id: DOC_A });
    expect(result).toMatchObject({ ok: true, body: { conversation_id: DOC_A } });
  });

  it("answers 404 BOT_NOT_FOUND for a bad bot id", () => {
    expect(checkPlaygroundRequest("../etc/passwd", { question: "x" })).toMatchObject({
      ok: false,
      status: 404,
      code: "BOT_NOT_FOUND",
    });
  });

  it.each([
    ["empty question", { question: "   " }, "question"],
    ["missing question", {}, "question"],
    ["over-long question", { question: "x".repeat(4001) }, "question"],
    ["bad conversation id", { question: "x", conversation_id: "abc" }, "conversation_id"],
  ])("answers 422 for %s", (_name, body, field) => {
    const result = checkPlaygroundRequest(BOT_ID, body);
    expect(result).toMatchObject({ ok: false, status: 422, code: "VALIDATION_ERROR" });
    if (!result.ok) expect(result.details?.[0].field).toBe(field);
  });

  it("rejects unknown fields so nothing extra reaches the backend", () => {
    expect(checkPlaygroundRequest(BOT_ID, { question: "x", document_ids: [DOC_A] }).ok).toBe(false);
  });

  it("rejects bodies that are not objects", () => {
    expect(checkPlaygroundRequest(BOT_ID, null).ok).toBe(false);
    expect(checkPlaygroundRequest(BOT_ID, "question").ok).toBe(false);
  });
});