"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/studio/field";
import { FALLBACK_COLOR, WidgetPreview } from "@/components/studio/widget-preview";
import { fieldMessage } from "@/lib/bot-utils";
import { HEX_COLOR } from "@/lib/bot-validation";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { cn } from "@/lib/utils";
import type { FieldError } from "@/lib/validation";
import type { BotForm, BotPosition, BotTheme } from "@/types/bot";

interface Props {
  form: BotForm;
  errors: FieldError[];
  onChange: (changes: Partial<BotForm>) => void;
}

export function AppearanceTab({ form, errors, onChange }: Props) {
  const { t } = useI18n();
  const theme = form.theme;
  const setTheme = (changes: Partial<BotTheme>) => onChange({ theme: { ...theme, ...changes } });
  const colorValid = HEX_COLOR.test(theme.primary_color);
  // Show the problem as soon as the typed colour is wrong, not only after a failed save.
  const colorError = colorValid ? undefined : fieldMessage(errors, "theme.primary_color") ?? t("studio.appearance.colorInvalid");
  const positions: { value: BotPosition; label: string }[] = [
    { value: "bottom-right", label: t("studio.appearance.right") },
    { value: "bottom-left", label: t("studio.appearance.left") },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>{t("studio.appearance.look")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label={t("studio.appearance.color")} htmlFor="bot-color-hex" hint={t("studio.appearance.colorHint")} error={colorError}>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={colorValid ? theme.primary_color.toLowerCase() : FALLBACK_COLOR}
                onChange={(e) => setTheme({ primary_color: e.target.value })}
                aria-label={t("studio.appearance.colorPicker")}
                className="size-9 shrink-0 cursor-pointer rounded-lg border bg-transparent p-0.5"
              />
              <Input
                id="bot-color-hex"
                value={theme.primary_color}
                onChange={(e) => setTheme({ primary_color: e.target.value.trim() })}
                maxLength={7}
                spellCheck={false}
                className="w-32 font-mono"
                aria-invalid={Boolean(colorError)}
              />
            </div>
          </Field>

          <div className="space-y-2">
            <p className="text-sm font-medium" id="bot-position-label">
              {t("studio.appearance.position")}
            </p>
            <div role="group" aria-labelledby="bot-position-label" className="inline-flex rounded-lg bg-muted p-[3px]">
              {positions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={theme.position === option.value}
                  onClick={() => setTheme({ position: option.value })}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    theme.position === option.value && "bg-background text-foreground shadow-sm",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <Field label={t("studio.appearance.title")} htmlFor="bot-theme-title" error={fieldMessage(errors, "theme.title")}>
            <Input
              id="bot-theme-title"
              value={theme.title}
              maxLength={LIMITS.bot.themeTitleMax}
              onChange={(e) => setTheme({ title: e.target.value })}
              aria-invalid={Boolean(fieldMessage(errors, "theme.title"))}
            />
          </Field>
          <Field
            label={t("studio.appearance.launcher")}
            htmlFor="bot-theme-launcher"
            hint={t("studio.appearance.launcherHint")}
            error={fieldMessage(errors, "theme.launcher_label")}
          >
            <Input
              id="bot-theme-launcher"
              value={theme.launcher_label ?? ""}
              maxLength={LIMITS.bot.launcherLabelMax}
              onChange={(e) => setTheme({ launcher_label: e.target.value })}
              aria-invalid={Boolean(fieldMessage(errors, "theme.launcher_label"))}
            />
          </Field>
        </CardContent>
      </Card>

      <Card className="h-fit shadow-xs lg:sticky lg:top-20">
        <CardHeader>
          <CardTitle>{t("studio.appearance.preview")}</CardTitle>
          <CardDescription>{t("studio.appearance.previewHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <WidgetPreview
            theme={theme}
            welcomeMessage={form.welcome_message}
            suggestedQuestions={form.suggested_questions}
            showSources={form.show_sources}
          />
        </CardContent>
      </Card>
    </div>
  );
}