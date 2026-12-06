"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  FlaskConical,
  Loader2,
  MessagesSquare,
  Palette,
  Rocket,
  Save,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { getBotAction, updateBotAction } from "@/actions/bot.action";
import { ErrorState } from "@/components/shared/states";
import { AppearanceTab } from "@/components/studio/appearance-tab";
import { BehaviorTab } from "@/components/studio/behavior-tab";
import { BotStatusBadge } from "@/components/studio/bot-status-badge";
import { ConversationsTab } from "@/components/studio/conversations-tab";
import { KnowledgeTab } from "@/components/studio/knowledge-tab";
import { PlaygroundTab } from "@/components/studio/playground-tab";
import { PublishTab } from "@/components/studio/publish-tab";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { botToForm, isBotFormDirty, validateBotForm } from "@/lib/bot-utils";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import type { FieldError } from "@/lib/validation";
import type { BotForm, CreatedKey } from "@/types/bot";

export type StudioTab = "knowledge" | "behavior" | "appearance" | "publish" | "playground" | "conversations";

const TABS: { value: StudioTab; label: MessageKey; icon: LucideIcon }[] = [
  { value: "knowledge", label: "studio.tab.knowledge", icon: BookOpen },
  { value: "behavior", label: "studio.tab.behavior", icon: SlidersHorizontal },
  { value: "appearance", label: "studio.tab.appearance", icon: Palette },
  { value: "publish", label: "studio.tab.publish", icon: Rocket },
  { value: "playground", label: "studio.tab.playground", icon: FlaskConical },
  { value: "conversations", label: "studio.tab.conversations", icon: MessagesSquare },
];

const TRIGGER =
  "gap-1.5 px-3 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm";

export function BotDetailView({ botId }: { botId: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<StudioTab>("knowledge");
  // null = no local edits; Behavior and Appearance edit this one draft so switching tabs keeps it.
  const [draft, setDraft] = useState<BotForm | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  // The full key is shown once. It lives only here (component state), never in storage or the cache.
  const [freshKey, setFreshKey] = useState<CreatedKey | null>(null);

  const bot = useQuery({
    queryKey: queryKeys.bot(botId),
    queryFn: async () => unwrap(await getBotAction(botId)),
    retry: false,
  });

  const save = useMutation({
    mutationFn: async (form: BotForm) => unwrap(await updateBotAction(botId, form)),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.bot(botId), saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.botsList });
      setDraft(null);
      setErrors([]);
      toast.success(t("studio.saved"));
    },
    onError: (error) => {
      if (error instanceof ActionError && Array.isArray(error.info.details)) {
        setErrors(error.info.details as FieldError[]);
      }
      toast.error(t("studio.saveFailed"), errorMessage(error));
    },
  });

  const dirty = bot.data !== undefined && draft !== null && isBotFormDirty(draft, bot.data);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (bot.isPending) return <DetailSkeleton />;
  if (bot.isError) {
    const missing = bot.error instanceof ActionError && bot.error.code === "BOT_NOT_FOUND";
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
        <BackLink />
        <ErrorState
          title={missing ? t("studio.notFound") : t("studio.loadBotFailed")}
          message={errorMessage(bot.error)}
          onRetry={missing ? undefined : () => void bot.refetch()}
        />
      </div>
    );
  }

  const data = bot.data;
  const form = draft ?? botToForm(data);
  const patch = (changes: Partial<BotForm>) => setDraft((prev) => ({ ...(prev ?? botToForm(data)), ...changes }));

  const submit = () => {
    const found = validateBotForm(form);
    setErrors(found);
    if (found.length) {
      toast.error(t("studio.checkFields"), found[0].message);
      return;
    }
    save.mutate(form);
  };
  const discard = () => {
    setDraft(null);
    setErrors([]);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <div className="space-y-3">
        <BackLink />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-balance break-words md:text-3xl">{data.name}</h1>
          <BotStatusBadge status={data.status} />
        </div>
        {data.description ? <p className="max-w-2xl text-sm text-muted-foreground">{data.description}</p> : null}
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as StudioTab)} className="gap-4">
        <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <TabsList className="w-max">
            {TABS.map(({ value, label, icon: Icon }) => (
              <TabsTrigger key={value} value={value} className={TRIGGER}>
                <Icon aria-hidden />
                {t(label)}
                {dirty && (value === "behavior" || value === "appearance") ? (
                  <span className="size-1.5 rounded-full bg-highlight" aria-label={t("studio.unsaved")} />
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="knowledge">
          <KnowledgeTab bot={data} />
        </TabsContent>
        <TabsContent value="behavior">
          <BehaviorTab form={form} errors={errors} onChange={patch} />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceTab form={form} errors={errors} onChange={patch} />
        </TabsContent>
        <TabsContent value="publish">
          <PublishTab bot={data} freshKey={freshKey} onFreshKey={setFreshKey} onNavigate={setTab} />
        </TabsContent>
        {/* Kept mounted so the playground conversation survives a tab switch. */}
        <TabsContent value="playground" forceMount className="data-[state=inactive]:hidden">
          <PlaygroundTab bot={data} unsavedChanges={dirty} />
        </TabsContent>
        <TabsContent value="conversations">
          <ConversationsTab botId={botId} />
        </TabsContent>
      </Tabs>

      {dirty ? (
        <div
          role="region"
          aria-label={t("studio.unsaved")}
          className="sticky bottom-4 z-10 mx-auto flex w-full max-w-md flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-2.5 shadow-lg animate-in fade-in slide-in-from-bottom-2"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="size-2 rounded-full bg-highlight" aria-hidden />
            {t("studio.unsaved")}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={discard} disabled={save.isPending}>
              {t("studio.discard")}
            </Button>
            <Button size="sm" onClick={submit} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
              {save.isPending ? t("studio.saving") : t("studio.save")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BackLink() {
  const { t } = useI18n();
  return (
    <Link
      href="/studio"
      className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-4" aria-hidden /> {t("studio.back")}
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6 md:py-8 lg:px-8" data-testid="bot-skeleton">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-9 w-full max-w-xl" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}