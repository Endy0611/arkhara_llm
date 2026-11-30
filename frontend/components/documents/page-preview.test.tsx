import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PagePreview, pageImageUrl } from "@/components/documents/page-preview";
import { renderWithProviders } from "@/test/utils";

describe("PagePreview", () => {
  it("builds the page image URL with the cited chunk and a zoom", () => {
    expect(pageImageUrl("doc 1", 3, "doc_page0003_chunk0001", 1.6)).toBe(
      "/api/documents/doc%201/pages/3?chunk_id=doc_page0003_chunk0001&zoom=1.6",
    );
    expect(pageImageUrl("d", 1)).toBe("/api/documents/d/pages/1");
  });

  it("loads the highlighted page and links to a larger version", () => {
    renderWithProviders(<PagePreview documentId="d1" documentName="Java.pdf" page={4} chunkId="c1" />);
    const image = screen.getByRole("img", { hidden: true });
    expect(image).toHaveAttribute("src", expect.stringContaining("/api/documents/d1/pages/4?chunk_id=c1"));
    expect(image).toHaveAttribute("alt", expect.stringContaining("Java.pdf"));
    fireEvent.load(image);
    expect(screen.getByRole("link", { name: /open larger/i })).toHaveAttribute("target", "_blank");
  });

  it("shows an error message when the image cannot be loaded", () => {
    renderWithProviders(<PagePreview documentId="d1" documentName="Java.pdf" page={4} />);
    fireEvent.error(screen.getByRole("img", { hidden: true }));
    expect(screen.getByRole("alert")).toHaveTextContent(/could not be loaded/i);
  });
});