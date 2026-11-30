"use client";

import { Loader2, MessageSquarePlus } from "lucide-react";

import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { useNewChat } from "@/hooks/use-new-chat";
import { useI18n } from "@/lib/i18n";

export function ChatLanding() {
  const newChat = useNewChat();
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <EmptyState
        className="w-full"
        icon={MessageSquarePlus}
        title={t("chat.landing")}
        description={t("chat.landingHint")}
        action={
          <Button onClick={() => newChat.mutate()} disabled={newChat.isPending}>
            {newChat.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageSquarePlus aria-hidden />}
            {t("nav.newChat")}
          </Button>
        }
      />
    </div>
  );
}
