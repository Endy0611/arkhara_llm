"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { Code2, FlaskConical, ServerCog } from "lucide-react";

import { CopyButton } from "@/components/shared/copy-button";
import { ErrorState } from "@/components/shared/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fillSnippet, KEY_PLACEHOLDER } from "@/lib/bot-utils";
import { useI18n } from "@/lib/i18n";
import { errorMessage } from "@/lib/query";
import type { CreatedKey, EmbedInfo } from "@/types/bot";

export function EmbedCard({ embed, freshKey }: { embed: UseQueryResult<EmbedInfo>; freshKey: CreatedKey | null }) {
  const { t } = useI18n();
  const template = embed.data?.snippet_template ?? null;
  const snippet = template ? fillSnippet(template, freshKey?.key ?? null) : null;
  const hasPlaceholder = snippet?.includes(KEY_PLACEHOLDER) ?? false;

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Code2 className="size-4 text-primary" aria-hidden /> {t("studio.embed.title")}
        </CardTitle>
        <CardDescription>{t("studio.embed.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {embed.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : embed.isError ? (
          <ErrorState message={errorMessage(embed.error)} onRetry={() => void embed.refetch()} />
        ) : snippet === null || embed.data.public_base_url === null ? (
          <div role="alert" className="flex items-start gap-3 rounded-xl border border-highlight/40 bg-highlight/[0.07] p-4">
            <ServerCog className="mt-0.5 size-5 shrink-0 text-highlight-foreground" aria-hidden />
            <div className="space-y-1 text-sm">
              <p className="font-medium">{t("studio.embed.noServerTitle")}</p>
              <p>{t("studio.embed.noServer")}</p>
              <p className="text-muted-foreground">{t("studio.embed.noServerHint")}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <pre
              data-testid="embed-snippet"
              className="overflow-x-auto rounded-xl border bg-muted/40 p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap"
            >
              {snippet}
            </pre>
            <div className="flex flex-wrap items-center gap-3">
              <CopyButton text={snippet} label={t("studio.embed.copy")} toastTitle={t("studio.embed.copied")} />
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                {hasPlaceholder ? t("studio.embed.placeholderNote") : freshKey ? t("studio.embed.keyNote") : null}
              </p>
            </div>
          </div>
        )}

        <div className="space-y-2 rounded-xl border bg-muted/30 p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <FlaskConical className="size-4 text-primary" aria-hidden /> {t("studio.embed.test.title")}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t("studio.embed.test.1")}</li>
            <li>{t("studio.embed.test.2")}</li>
            <li>{t("studio.embed.test.3")}</li>
            <li>{t("studio.embed.test.4")}</li>
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}