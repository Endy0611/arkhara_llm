"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";

import { getModelsAction } from "@/actions/system.action";
import { Field } from "@/components/studio/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { fieldMessage } from "@/lib/bot-utils";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { queryKeys, unwrap } from "@/lib/query";
import type { FieldError } from "@/lib/validation";
import type { BotForm, BotLanguage } from "@/types/bot";

interface Props {
  form: BotForm;
  errors: FieldError[];
  onChange: (changes: Partial<BotForm>) => void;
}

const LANGUAGES: BotLanguage[] = ["auto", "en", "km"];

export function BehaviorTab({ form, errors, onChange }: Props) {
  const { t } = useI18n();
  const error = (field: string) => fieldMessage(errors, field);
  const models = useQuery({
    queryKey: queryKeys.models,
    queryFn: async () => unwrap(await getModelsAction()),
    retry: false,
  });
  const installed = models.data?.models.map((m) => m.name) ?? [];
  const globalModel = models.data?.chat_model ?? "";
  const usesGlobalModel = form.chat_model === null;
  const modelOptions = form.chat_model && !installed.includes(form.chat_model) ? [form.chat_model, ...installed] : installed;
  const modelListUnavailable = models.isError || (models.isSuccess && installed.length === 0);

  const setQuestion = (index: number, value: string) =>
    onChange({ suggested_questions: form.suggested_questions.map((q, i) => (i === index ? value : q)) });

  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>{t("studio.behavior.general")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label={t("studio.behavior.name")} htmlFor="bot-form-name" error={error("name")}>
            <Input
              id="bot-form-name"
              value={form.name}
              maxLength={LIMITS.bot.nameMax}
              onChange={(e) => onChange({ name: e.target.value })}
              aria-invalid={Boolean(error("name"))}
            />
          </Field>
          <Field label={t("studio.behavior.description")} htmlFor="bot-form-description" error={error("description")}>
            <Textarea
              id="bot-form-description"
              value={form.description}
              maxLength={LIMITS.bot.descriptionMax}
              rows={3}
              onChange={(e) => onChange({ description: e.target.value })}
              aria-invalid={Boolean(error("description"))}
            />
          </Field>
        </CardContent>
      </Card>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>{t("studio.behavior.answers")}</CardTitle>
          <CardDescription>{t("studio.behavior.answersHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <ToggleRow
            id="bot-default-prompt"
            title={t("studio.behavior.useDefaultPrompt")}
            description={t("studio.behavior.useDefaultPromptHint")}
            checked={form.system_prompt === null}
            onChange={(checked) => onChange({ system_prompt: checked ? null : "" })}
          />
          {form.system_prompt !== null ? (
            <Field
              label={t("studio.behavior.prompt")}
              htmlFor="bot-form-prompt"
              hint={t("studio.behavior.promptHint")}
              error={error("system_prompt")}
            >
              <Textarea
                id="bot-form-prompt"
                value={form.system_prompt}
                maxLength={LIMITS.systemPromptMax}
                rows={8}
                className="font-mono text-xs"
                onChange={(e) => onChange({ system_prompt: e.target.value })}
                aria-invalid={Boolean(error("system_prompt"))}
              />
            </Field>
          ) : null}

          <ToggleRow
            id="bot-global-model"
            title={t("studio.behavior.useGlobalModel")}
            description={t("studio.behavior.useGlobalModelHint", { model: globalModel || "—" })}
            checked={usesGlobalModel}
            onChange={(checked) => onChange({ chat_model: checked ? null : globalModel || installed[0] || "" })}
          />
          {form.chat_model !== null ? (
            <Field
              label={t("studio.behavior.model")}
              htmlFor="bot-form-model"
              error={error("chat_model")}
              hint={modelListUnavailable ? t("studio.behavior.modelsUnavailable") : undefined}
            >
              {modelListUnavailable ? (
                <Input
                  id="bot-form-model"
                  value={form.chat_model}
                  maxLength={LIMITS.modelNameMax}
                  placeholder={t("studio.behavior.modelPlaceholder")}
                  className="sm:w-80"
                  onChange={(e) => onChange({ chat_model: e.target.value })}
                  aria-invalid={Boolean(error("chat_model"))}
                />
              ) : (
                <Select value={form.chat_model} onValueChange={(value) => onChange({ chat_model: value })}>
                  <SelectTrigger id="bot-form-model" className="w-full sm:w-80">
                    <SelectValue placeholder={t("studio.behavior.modelPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {modelOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          ) : null}

          <Field
            label={t("studio.behavior.temperature", { value: form.temperature.toFixed(2) })}
            hint={t("studio.behavior.temperatureHint")}
            error={error("temperature")}
          >
            <Slider
              value={[form.temperature]}
              min={LIMITS.temperature.min}
              max={LIMITS.temperature.max}
              step={0.05}
              onValueChange={([value]) => onChange({ temperature: Number(value.toFixed(2)) })}
              aria-label={t("studio.behavior.temperature", { value: form.temperature.toFixed(2) })}
              className="sm:w-80"
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t("studio.behavior.topK")}
              htmlFor="bot-form-topk"
              error={error("top_k")}
              hint={t("studio.behavior.range", { min: LIMITS.topK.min, max: LIMITS.topK.max })}
            >
              <Input
                id="bot-form-topk"
                type="number"
                inputMode="numeric"
                min={LIMITS.topK.min}
                max={LIMITS.topK.max}
                value={Number.isNaN(form.top_k) ? "" : form.top_k}
                onChange={(e) => onChange({ top_k: e.target.value === "" ? Number.NaN : Number(e.target.value) })}
                aria-invalid={Boolean(error("top_k"))}
              />
            </Field>
            <Field label={t("studio.behavior.language")} htmlFor="bot-form-language" error={error("language")}>
              <Select value={form.language} onValueChange={(value) => onChange({ language: value as BotLanguage })}>
                <SelectTrigger id="bot-form-language" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((language) => (
                    <SelectItem key={language} value={language}>
                      {t(`studio.behavior.language.${language}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <ToggleRow
            id="bot-show-sources"
            title={t("studio.behavior.showSources")}
            description={t("studio.behavior.showSourcesHint")}
            checked={form.show_sources}
            onChange={(checked) => onChange({ show_sources: checked })}
          />
        </CardContent>
      </Card>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>{t("studio.behavior.visitors")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field
            label={t("studio.behavior.welcome")}
            htmlFor="bot-form-welcome"
            hint={t("studio.behavior.welcomeCount", { count: form.welcome_message.length, max: LIMITS.bot.welcomeMax })}
            error={error("welcome_message")}
          >
            <Textarea
              id="bot-form-welcome"
              value={form.welcome_message}
              maxLength={LIMITS.bot.welcomeMax}
              rows={3}
              onChange={(e) => onChange({ welcome_message: e.target.value })}
              aria-invalid={Boolean(error("welcome_message"))}
            />
          </Field>

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("studio.behavior.suggested")}</p>
            <p className="text-xs text-muted-foreground">{t("studio.behavior.suggestedHint", { max: LIMITS.bot.suggestedQuestions })}</p>
            <ul className="space-y-2">
              {form.suggested_questions.map((question, index) => (
                <li key={index} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Input
                      value={question}
                      maxLength={LIMITS.bot.suggestedQuestionMax}
                      onChange={(e) => setQuestion(index, e.target.value)}
                      aria-label={t("studio.behavior.questionN", { n: index + 1 })}
                      aria-invalid={Boolean(error(`suggested_questions.${index}`))}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("studio.behavior.removeQuestion", { n: index + 1 })}
                      onClick={() => onChange({ suggested_questions: form.suggested_questions.filter((_, i) => i !== index) })}
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                  {error(`suggested_questions.${index}`) ? (
                    <p role="alert" className="text-xs text-destructive">
                      {error(`suggested_questions.${index}`)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
            {error("suggested_questions") ? (
              <p role="alert" className="text-xs text-destructive">
                {error("suggested_questions")}
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={form.suggested_questions.length >= LIMITS.bot.suggestedQuestions}
              onClick={() => onChange({ suggested_questions: [...form.suggested_questions, ""] })}
            >
              <Plus aria-hidden /> {t("studio.behavior.addQuestion")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer space-y-0.5">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}