import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { AppearanceTab } from "@/components/studio/appearance-tab";
import { WidgetPreview } from "@/components/studio/widget-preview";
import { botToForm } from "@/lib/bot-utils";
import { makeBot } from "@/test/bot";
import { renderWithProviders } from "@/test/utils";
import type { BotForm } from "@/types/bot";
import type { FieldError } from "@/lib/validation";

function Harness({ initial, errors = [] }: { initial?: Partial<BotForm>; errors?: FieldError[] }) {
  const [form, setForm] = useState<BotForm>({ ...botToForm(makeBot()), ...initial });
  return <AppearanceTab form={form} errors={errors} onChange={(changes) => setForm((prev) => ({ ...prev, ...changes }))} />;
}

const hex = () => screen.getByLabelText("Main colour") as HTMLInputElement;

describe("AppearanceTab", () => {
  it("paints the preview with the typed colour", async () => {
    renderWithProviders(<Harness />);
    expect(screen.getByTestId("preview-header")).toHaveStyle({ backgroundColor: "#2563eb" });
    await userEvent.clear(hex());
    await userEvent.type(hex(), "#ff0000");
    expect(screen.getByTestId("preview-header")).toHaveStyle({ backgroundColor: "#ff0000" });
    expect(screen.getByTestId("preview-launcher")).toHaveStyle({ backgroundColor: "#ff0000" });
    expect(screen.getByTestId("preview-visitor-message")).toHaveStyle({ backgroundColor: "#ff0000" });
  });

  it("flags an invalid colour right away and keeps the preview usable", async () => {
    renderWithProviders(<Harness />);
    await userEvent.clear(hex());
    await userEvent.type(hex(), "blue");
    expect(screen.getByText("Use a colour like #2563eb (six hex digits).")).toBeInTheDocument();
    expect(hex()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByTestId("preview-header")).toHaveStyle({ backgroundColor: "#2563eb" });
  });

  it("shows the backend field error for the title", () => {
    renderWithProviders(<Harness errors={[{ field: "theme.title", message: "Title is too long." }]} />);
    expect(screen.getByText("Title is too long.")).toBeInTheDocument();
  });

  it("moves the bubble and panel when the position changes", async () => {
    renderWithProviders(<Harness />);
    const launcher = screen.getByTestId("preview-launcher");
    expect(launcher.parentElement).toHaveClass("items-end");
    await userEvent.click(screen.getByRole("button", { name: "Bottom left" }));
    expect(screen.getByRole("button", { name: "Bottom left" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("preview-launcher").parentElement).toHaveClass("items-start");
  });

  it("shows the title and the launcher label in the preview", async () => {
    renderWithProviders(<Harness />);
    const preview = screen.getByTestId("widget-preview");
    expect(preview).toHaveTextContent("Ask the handbook");
    await userEvent.type(screen.getByLabelText("Bubble label (optional)"), "Ask us");
    expect(screen.getByTestId("preview-launcher")).toHaveTextContent("Ask us");
    await userEvent.clear(screen.getByLabelText("Chat title"));
    await userEvent.type(screen.getByLabelText("Chat title"), "Help desk");
    expect(screen.getByTestId("preview-header")).toHaveTextContent("Help desk");
  });
});

describe("WidgetPreview", () => {
  const theme = { primary_color: "#ffee00", position: "bottom-right" as const, title: "Help", launcher_label: null };

  it("uses dark text on a light colour and white text on a dark one", () => {
    const { rerender } = renderWithProviders(
      <WidgetPreview theme={theme} welcomeMessage="Hello" suggestedQuestions={[]} showSources />,
    );
    expect(screen.getByTestId("preview-header")).toHaveStyle({ color: "#111827" });
    rerender(<WidgetPreview theme={{ ...theme, primary_color: "#1e3a8a" }} welcomeMessage="Hello" suggestedQuestions={[]} showSources />);
    expect(screen.getByTestId("preview-header")).toHaveStyle({ color: "#ffffff" });
  });

  it("shows suggested questions, the welcome message and a source chip only when set", () => {
    const { rerender } = renderWithProviders(
      <WidgetPreview theme={theme} welcomeMessage="Welcome!" suggestedQuestions={["Opening hours?", "  "]} showSources />,
    );
    expect(screen.getByText("Welcome!")).toBeInTheDocument();
    expect(screen.getByTestId("preview-suggestions")).toHaveTextContent("Opening hours?");
    expect(screen.getByTestId("preview-source")).toBeInTheDocument();
    rerender(<WidgetPreview theme={theme} welcomeMessage="" suggestedQuestions={[]} showSources={false} />);
    expect(screen.queryByTestId("preview-suggestions")).not.toBeInTheDocument();
    expect(screen.queryByTestId("preview-source")).not.toBeInTheDocument();
    expect(screen.getByText("Your welcome message appears here.")).toBeInTheDocument();
  });
});