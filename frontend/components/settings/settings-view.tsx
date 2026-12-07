"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { useState } from "react";

import { getHealthAction, getModelsAction, getSettingsAction, updateSettingsAction } from "@/actions/system.action";
import { SystemStatusPanel } from "@/components/dashboard/system-status-panel";
import { PageHeader } from "@/components/layout/page-header";
import { AccountCard } from "@/components/settings/account-card";
import { DataCard } from "@/components/settings/data-card";
import { ToolsCard } from "@/components/settings/tools-card";
import { useI18n } from "@/lib/i18n";
import { ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { useRole } from "@/hooks/use-role";
import { useSystemStatus } from "@/hooks/use-system-status";
import { formatBytes } from "@/lib/format";
import { LIMITS } from "@/lib/limits";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { settingsSchema, zodFieldErrors, type FieldError } from "@/lib/validation";
import type { AppSettings, EditableSettings } from "@/types/system";

function editable(s: AppSettings): EditableSettings {
  return {
    chat_model: s.chat_model,
    temperature: s.temperature,
    top_k: s.top_k,
    max_context_characters: s.max_context_characters,
    chunk_size: s.chunk_size,
    chunk_overlap: s.chunk_overlap,
    system_prompt: s.system_prompt,
  };
}

export function validateSettings(form: EditableSettings): FieldError[] {
  const parsed = settingsSchema.safeParse(form);
  return parsed.success ? [] : zodFieldErrors(parsed.error);
}

/** Admins see every section; a `user` sees only Settings -> Account (docs/multi-user.md). */
export function SettingsView() {
  const { t } = useI18n();
  const role = useRole();
  if (role === "admin") return <SystemSettingsView />;
  return (
    <Shell>
      {role === null ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <AccountCard />
          <p className="text-sm text-muted-foreground">{t("auth.account.userNote")}</p>
        </>
      )}
    </Shell>
  );
}

function SystemSettingsView() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => unwrap(await getSettingsAction()),
  });
  const models = useQuery({
    queryKey: queryKeys.models,
    queryFn: async () => unwrap(await getModelsAction()),
    retry: false,
  });
  const health = useQuery({ queryKey: queryKeys.health, queryFn: async () => unwrap(await getHealthAction()) });
  const status = useSystemStatus();

  // null = no local edits; the form shows the saved server values.
  const [draft, setDraft] = useState<EditableSettings | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);

  const save = useMutation({
    mutationFn: async (values: EditableSettings) => unwrap(await updateSettingsAction(values)),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.settings, saved);
      setDraft(null);
      setErrors([]);
      toast.success("Settings saved");
      void queryClient.invalidateQueries({ queryKey: queryKeys.systemStatus });
    },
    onError: (error) => {
      if (error instanceof ActionError && Array.isArray(error.info.details)) {
        setErrors(error.info.details as FieldError[]);
      }
      toast.error("Settings not saved", errorMessage(error));
    },
  });

  if (settings.isPending || settings.isError) {
    return (
      <Shell>
        {settings.isError ? (
          <ErrorState message={errorMessage(settings.error)} onRetry={() => void settings.refetch()} />
        ) : (
          <div className="space-y-4">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}
      </Shell>
    );
  }

  const s = settings.data;
  const form = draft ?? editable(s);
  const fieldError = (field: keyof EditableSettings) => errors.find((e) => e.field === field)?.message;
  const set = <K extends keyof EditableSettings>(key: K, value: EditableSettings[K]) =>
    setDraft((prev) => ({ ...(prev ?? editable(s)), [key]: value }));
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(editable(s));
  const modelNames = models.data?.models.map((m) => m.name) ?? [];
  const chatOptions = modelNames.includes(form.chat_model) ? modelNames : [form.chat_model, ...modelNames];

  const submit = () => {
    const found = validateSettings(form);
    setErrors(found);
    if (found.length) {
      toast.error("Check the highlighted settings", found[0].message);
      return;
    }
    save.mutate(form);
  };

  return (
    <Shell
      actions={
        <>
          <Button variant="outline" disabled={!dirty || save.isPending} onClick={() => { setDraft(null); setErrors([]); }}>
            Discard changes
          </Button>
          <Button onClick={submit} disabled={!dirty || save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
            Save settings
          </Button>
        </>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle>Ollama</CardTitle>
          <CardDescription>The local AI runtime. Models are never downloaded automatically.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ReadOnly label="Endpoint" value={s.ollama_base_url} />
          <ReadOnly label="Embedding model (index configuration)" value={s.embedding_model} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Installed models</p>
            {models.isPending ? (
              <Skeleton className="h-16 w-full" />
            ) : models.isError ? (
              <p className="text-sm text-muted-foreground">{errorMessage(models.error)}</p>
            ) : models.data.models.length === 0 ? (
              <p className="text-sm text-muted-foreground">No models installed. Run the install commands below.</p>
            ) : (
              <ul className="divide-y rounded-lg border text-sm">
                {models.data.models.map((m) => (
                  <li key={m.name} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="font-mono">{m.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {[m.parameter_size, m.size_bytes ? formatBytes(m.size_bytes) : null].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="font-medium">Install instructions</p>
            <p className="text-muted-foreground">Install Ollama from ollama.com, start it, then run:</p>
            <pre className="mt-2 font-mono text-xs">{`ollama pull ${s.chat_model}\nollama pull ${s.embedding_model}`}</pre>
          </div>
        </CardContent>
      </Card>

      <ToolsCard />

      <Card>
        <CardHeader>
          <CardTitle>Generation</CardTitle>
          <CardDescription>How the local chat model answers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label="Chat model" error={fieldError("chat_model")} htmlFor="chat_model">
            <Select value={form.chat_model} onValueChange={(v) => set("chat_model", v)}>
              <SelectTrigger id="chat_model" className="w-full sm:w-80">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {chatOptions.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label={`Temperature: ${form.temperature.toFixed(2)}`}
            hint="Lower is more focused, higher is more varied."
            error={fieldError("temperature")}
          >
            <Slider
              value={[form.temperature]}
              min={LIMITS.temperature.min}
              max={LIMITS.temperature.max}
              step={0.05}
              onValueChange={([v]) => set("temperature", Number(v.toFixed(2)))}
              aria-label="Temperature"
              className="sm:w-80"
            />
          </Field>
          <ReadOnly label="Context window (num_ctx, from server config)" value={`${s.context_window} tokens`} />
          <Field label="System prompt" error={fieldError("system_prompt")} htmlFor="system_prompt">
            <Textarea
              id="system_prompt"
              value={form.system_prompt}
              onChange={(e) => set("system_prompt", e.target.value)}
              maxLength={LIMITS.systemPromptMax}
              rows={10}
              className="font-mono text-xs"
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Retrieval</CardTitle>
          <CardDescription>How many chunks are retrieved and how much context the model receives.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <NumberField
            id="top_k"
            label="Default Top-K"
            value={form.top_k}
            min={LIMITS.topK.min}
            max={s.max_top_k}
            error={fieldError("top_k")}
            onChange={(v) => set("top_k", v)}
          />
          <NumberField
            id="max_context_characters"
            label="Max context characters"
            value={form.max_context_characters}
            min={LIMITS.maxContextCharacters.min}
            max={LIMITS.maxContextCharacters.max}
            error={fieldError("max_context_characters")}
            onChange={(v) => set("max_context_characters", v)}
          />
          <ReadOnly label="Similarity metric" value="Cosine distance (lower = closer)" />
          <ReadOnly label="Active embedding model" value={s.embedding_model} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chunking</CardTitle>
          <CardDescription>
            Changes apply to newly uploaded documents. Reprocess existing documents to re-chunk them. Token counts
            are estimated (about 4 characters per token).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <NumberField
            id="chunk_size"
            label="Chunk size (estimated tokens)"
            value={form.chunk_size}
            min={LIMITS.chunkSize.min}
            max={LIMITS.chunkSize.max}
            error={fieldError("chunk_size")}
            onChange={(v) => set("chunk_size", v)}
          />
          <NumberField
            id="chunk_overlap"
            label="Chunk overlap (estimated tokens)"
            value={form.chunk_overlap}
            min={0}
            max={Math.max(0, Math.ceil(form.chunk_size / 2) - 1)}
            error={fieldError("chunk_overlap")}
            onChange={(v) => set("chunk_overlap", v)}
          />
        </CardContent>
      </Card>

      <SystemStatusPanel />

      <DataCard />

      <AccountCard />

      <Card>
        <CardHeader>
          <CardTitle>Application</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <ReadOnly label="Version" value={health.data?.version ?? "—"} />
          <ReadOnly
            label="Storage"
            value={status.data ? (status.data.storage.status === "UP" ? "Writable" : "Not writable") : "—"}
          />
          <p className="pt-2 text-muted-foreground">
            អក្ខរា keeps your PDFs, embeddings, questions and answers on this machine. All inference runs
            through your local Ollama. No analytics, no cloud AI.
          </p>
        </CardContent>
      </Card>
    </Shell>
  );
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <PageHeader title={t("settings.title")} description={t("settings.subtitle")} actions={actions} />
      {children}
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  min,
  max,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  error?: string;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label} error={error} htmlFor={id} hint={`Between ${min} and ${max}.`}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        value={Number.isNaN(value) ? "" : value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
        aria-invalid={Boolean(error)}
      />
    </Field>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-mono text-sm break-all">{value}</p>
    </div>
  );
}
