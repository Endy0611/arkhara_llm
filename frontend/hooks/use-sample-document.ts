"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { addSampleDocumentAction } from "@/actions/document.action";
import { ActionError, errorMessage, queryKeys, unwrap } from "@/lib/query";
import { useI18n } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** Adds the built-in sample PDF. A duplicate is not an error: the sample is simply already there. */
export function useSampleDocument() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  return useMutation({
    mutationFn: async () => unwrap(await addSampleDocumentAction()),
    onSuccess: () => {
      toast.success(t("setup.sampleAdded"), "Processing started.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.documentsAll });
    },
    onError: (error) => {
      if (error instanceof ActionError && error.code === "DUPLICATE_DOCUMENT") {
        toast.info(t("setup.sampleExists"));
        return;
      }
      toast.error("Could not add the sample PDF", errorMessage(error));
    },
  });
}