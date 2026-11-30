"use client";

import { useMutation } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";

import { exportConversationAction } from "@/actions/conversation.action";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { errorMessage, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";

/** Saves a Markdown copy of the conversation (answers, sources, tools used). */
export function ExportButton({ conversationId, disabled }: { conversationId: string; disabled?: boolean }) {
  const { t } = useI18n();
  const save = useMutation({
    mutationFn: async () => unwrap(await exportConversationAction(conversationId)),
    onSuccess: ({ filename, content }) => {
      const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(t("chat.exported"), filename);
    },
    onError: (error) => toast.error("Export failed", errorMessage(error)),
  });
  return (
    <Button variant="outline" size="sm" onClick={() => save.mutate()} disabled={disabled || save.isPending} className="rounded-full">
      {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      <span className="hidden sm:inline">{t("chat.export")}</span>
    </Button>
  );
}