import { describe, expect, it } from "vitest";

import { describeRejection } from "@/components/documents/upload-dropzone";
import { validateSettings } from "@/components/settings/settings-view";
import { askQuestionSchema } from "@/lib/validation";

const file = (name: string) =>
  Object.assign(new File(["x"], name, { type: "application/pdf" }), { path: name, relativePath: name });

describe("upload validation", () => {
  it("describes dropzone rejections", () => {
    expect(describeRejection({ file: file("big.pdf"), errors: [{ code: "file-too-large", message: "" }] })).toBe(
      "big.pdf is larger than 20 MB.",
    );
    expect(describeRejection({ file: file("a.docx"), errors: [{ code: "file-invalid-type", message: "" }] })).toBe(
      "a.docx is not a PDF.",
    );
  });
});

describe("settings validation", () => {
  const valid = {
    chat_model: "qwen3:8b",
    temperature: 0.2,
    top_k: 3,
    max_context_characters: 18000,
    chunk_size: 800,
    chunk_overlap: 120,
    system_prompt: "prompt",
  };

  it("accepts defaults", () => {
    expect(validateSettings(valid)).toEqual([]);
  });

  it("reports overlap >= half of chunk size on chunk_overlap", () => {
    expect(validateSettings({ ...valid, chunk_overlap: 400 })[0].field).toBe("chunk_overlap");
  });

  it("reports NaN numbers", () => {
    expect(validateSettings({ ...valid, top_k: Number.NaN })[0].field).toBe("top_k");
  });
});

describe("question validation", () => {
  it("requires ids for selected scope and none for all", () => {
    expect(askQuestionSchema.safeParse({ question: "q", document_scope: "selected", document_ids: [] }).success).toBe(false);
    expect(
      askQuestionSchema.safeParse({
        question: "q",
        document_scope: "all",
        document_ids: ["8c1d7c7e-0a52-4bd0-9b4e-0d3f2b8e1a11"],
      }).success,
    ).toBe(false);
    expect(askQuestionSchema.safeParse({ question: "  ", document_scope: "all", document_ids: [] }).success).toBe(false);
    expect(askQuestionSchema.safeParse({ question: "q", document_scope: "all", document_ids: [], top_k: 11 }).success).toBe(false);
    expect(askQuestionSchema.safeParse({ question: "q", document_scope: "all", document_ids: [], top_k: 3 }).success).toBe(true);
  });
});
