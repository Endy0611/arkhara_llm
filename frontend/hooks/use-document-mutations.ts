"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { deleteDocumentAction, reprocessAllDocumentsAction, reprocessDocumentAction } from "@/actions/document.action";
import { useI18n } from "@/lib/i18n";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";

export function useDocumentMutations(onDeleted?: () => void) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const reprocess = useMutation({
    mutationFn: async (id: string) => unwrap(await reprocessDocumentAction(id)),
    onSuccess: () => {
      toast.info("Reprocessing started", "The document will be re-chunked and re-embedded.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.documentsAll });
    },
    onError: (error) => toast.error("Reprocess failed", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await deleteDocumentAction(id)),
    onSuccess: () => {
      toast.success("Document deleted", "Its vectors, chunks and file were removed.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.documentsAll });
      onDeleted?.();
    },
    onError: (error) => toast.error("Delete failed", errorMessage(error)),
  });
  const reprocessAll = useMutation({
    mutationFn: async () => unwrap(await reprocessAllDocumentsAction()),
    onSuccess: (result) => {
      toast.info(t("docs.reprocessAllDone", { n: result.queued }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.documentsAll });
    },
    onError: (error) => toast.error("Reprocess all failed", errorMessage(error)),
  });
  return { reprocess, remove, reprocessAll };
}
