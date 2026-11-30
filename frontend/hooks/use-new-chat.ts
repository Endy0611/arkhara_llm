"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { createConversationAction } from "@/actions/conversation.action";
import { storeScopePreset } from "@/lib/scope-preset";
import { queryKeys, unwrap, errorMessage } from "@/lib/query";
import { toast } from "@/lib/toast";

interface NewChatOptions {
  /** Start the chat scoped to this document (the scope selector opens on "Selected"). */
  documentId?: string;
}

export function useNewChat() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (options?: NewChatOptions) => ({
      conversation: unwrap(await createConversationAction()),
      options,
    }),
    onSuccess: ({ conversation, options }) => {
      if (options?.documentId) storeScopePreset(conversation.id, { scope: "selected", ids: [options.documentId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
      router.push(`/chat/${conversation.id}`);
    },
    onError: (error) => toast.error("Could not start a chat", errorMessage(error)),
  });
}