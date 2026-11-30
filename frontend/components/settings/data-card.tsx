"use client";

import { DatabaseBackup, Download, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDocumentMutations } from "@/hooks/use-document-mutations";
import { useI18n } from "@/lib/i18n";

export function DataCard() {
  const { t } = useI18n();
  const { reprocessAll } = useDocumentMutations();
  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <DatabaseBackup className="size-4 text-primary" aria-hidden /> {t("data.title")}
        </CardTitle>
        <CardDescription>{t("data.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("data.backupHint")}</p>
        <div className="flex flex-wrap gap-2">
          {/* A plain link: the browser saves the zip straight from the /api/backup route handler. */}
          <Button asChild>
            <a href="/api/backup" download>
              <Download aria-hidden /> {t("data.backup")}
            </a>
          </Button>
          <Button variant="outline" onClick={() => reprocessAll.mutate()} disabled={reprocessAll.isPending}>
            {reprocessAll.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            {t("docs.reprocessAll")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}