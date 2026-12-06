import { screen, waitFor } from "@testing-library/react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthCta, AuthStateProvider, ctaTarget } from "@/components/landing/auth-cta";
import { ScrollStory } from "@/components/landing/scroll-story";
import { Faq } from "@/components/landing/sections";
import { landingEn, landingKm } from "@/lib/i18n-landing";

function stubFetch(impl: () => Promise<Response>) {
  const fetchMock = vi.fn(impl);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("header call to action", () => {
  it.each([
    [{ ownerExists: true, signedIn: true }, "Open dashboard", "/dashboard"],
    [{ ownerExists: true, signedIn: false }, "Sign in", "/login"],
    [{ ownerExists: false, signedIn: false }, "Set up", "/setup"],
  ])("state %j -> %s", async (state, label, href) => {
    const fetchMock = stubFetch(async () => Response.json(state));
    render(
      <AuthStateProvider>
        <AuthCta />
      </AuthStateProvider>,
    );
    await waitFor(() => expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/state", expect.objectContaining({ cache: "no-store" }));
  });

  it("offers Sign in while loading and after a failure", async () => {
    stubFetch(() => Promise.reject(new Error("offline")));
    render(
      <AuthStateProvider>
        <AuthCta />
      </AuthStateProvider>,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    await Promise.resolve();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("ignores malformed and non-OK answers", async () => {
    expect(ctaTarget(null).href).toBe("/login");
    stubFetch(async () => new Response("nope", { status: 404 }));
    render(
      <AuthStateProvider>
        <AuthCta />
      </AuthStateProvider>,
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument());
  });
});

describe("FAQ", () => {
  it("has six disclosure items with a question and an answer", () => {
    const { container } = render(<Faq />);
    const items = container.querySelectorAll("details");
    expect(items).toHaveLength(6);
    expect(screen.getByText("Do my documents leave my computer?").closest("summary")).not.toBeNull();
    expect(screen.getByText(/qwen3:8b/)).toBeInTheDocument();
  });
});

describe("scroll story", () => {
  it("renders every chapter as a heading with a paragraph and hides the canvas", () => {
    // jsdom has no canvas: the story must fall back to the static layout.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    stubFetch(async () => Response.json({ ownerExists: true, signedIn: false }));
    render(
      <AuthStateProvider>
        <ScrollStory />
      </AuthStateProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your documents. Your knowledge. Your local AI.");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(5);
    const story = screen.getByTestId("scroll-story");
    expect(story.querySelectorAll("article p.chapter-text")).toHaveLength(6);
    expect(story.querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
    expect(story).toHaveAttribute("data-mode", "static");
  });
});

describe("landing translations", () => {
  const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  it("has a Khmer value with the same placeholders for every English key", () => {
    for (const [key, en] of Object.entries(landingEn)) {
      expect(key.startsWith("landing."), key).toBe(true);
      const km = landingKm[key];
      expect(km, key).toBeTruthy();
      expect(placeholders(km), key).toEqual(placeholders(en));
    }
    expect(Object.keys(landingKm).sort()).toEqual(Object.keys(landingEn).sort());
  });
});