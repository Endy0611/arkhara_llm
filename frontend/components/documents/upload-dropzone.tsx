"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CloudUpload, FileText, Sparkles, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";

import { uploadDocumentsAction } from "@/actions/document.action";
import { formatBytes } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const MAX_BYTES = LIMITS.uploadMaxMb * 1024 * 1024;
const RESULT_VISIBLE_MS = 3500;

type FileResult = { filename: string; accepted: boolean; message: string };

export function describeRejection(rejection: FileRejection): string {
  const code = rejection.errors[0]?.code;
  if (code === "file-too-large") return `${rejection.file.name} is larger than ${LIMITS.uploadMaxMb} MB.`;
  if (code === "file-invalid-type") return `${rejection.file.name} is not a PDF.`;
  if (code === "too-many-files") return `Upload at most ${LIMITS.uploadMaxFiles} files at a time.`;
  return `${rejection.file.name} cannot be uploaded.`;
}

export function UploadDropzone() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const [pending, setPending] = useState<File[]>([]);
  const [results, setResults] = useState<FileResult[] | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const form = new FormData();
      files.forEach((file) => form.append("files", file));
      return unwrap(await uploadDocumentsAction(form));
    },
    onMutate: (files) => {
      clearTimeout(hideTimer.current);
      setResults(null);
      setPending(files);
    },
    onSuccess: (result) => {
      for (const item of result.items) {
        if (item.status === "PROCESSING") toast.success(`${item.filename} uploaded`, "Processing started.");
        else toast.error(`${item.filename} rejected`, item.message);
      }
      setResults(
        result.items.map((item) => ({
          filename: item.filename,
          accepted: item.status === "PROCESSING",
          message: item.status === "PROCESSING" ? t("upload.indexing") : item.message,
        })),
      );
      hideTimer.current = setTimeout(() => setResults(null), RESULT_VISIBLE_MS);
      void queryClient.invalidateQueries({ queryKey: queryKeys.documentsAll });
    },
    onError: (error) => toast.error("Upload failed", errorMessage(error)),
    onSettled: () => setPending([]),
  });

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: { "application/pdf": [".pdf"] },
    maxSize: MAX_BYTES,
    maxFiles: LIMITS.uploadMaxFiles,
    multiple: true,
    noClick: true,
    disabled: upload.isPending,
    onDrop: (accepted, rejections) => {
      const tooMany = rejections.some((r) => r.errors.some((e) => e.code === "too-many-files"));
      if (tooMany) {
        toast.error("Too many files", `Upload at most ${LIMITS.uploadMaxFiles} files at a time.`);
        return;
      }
      rejections.forEach((r) => toast.error("File not accepted", describeRejection(r)));
      if (accepted.length) upload.mutate(accepted);
    },
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "relative overflow-hidden rounded-2xl border-2 border-dashed bg-card/70 px-6 py-10 text-center shadow-xs transition-all duration-300 sm:py-12",
        isDragActive
          ? "scale-[1.01] border-primary bg-primary/[0.06] shadow-lg shadow-primary/10"
          : "border-border hover:border-primary/40",
        upload.isPending && "border-primary/50",
      )}
      aria-label="Upload PDFs"
    >
      <input {...getInputProps()} aria-label="Choose PDF files" />

      {/* Indeterminate activity bar: real progress is unknown, so no percentage is shown. */}
      {upload.isPending ? (
        <div className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-primary/10" aria-hidden>
          <div className="h-full w-2/5 animate-shimmer rounded-full bg-brand" />
        </div>
      ) : null}

      <div className="mx-auto flex max-w-md flex-col items-center gap-4">
        <div className="relative">
          <div
            className={cn(
              "flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15 transition-transform duration-300",
              (isDragActive || upload.isPending) && "animate-float",
            )}
          >
            {results && !upload.isPending ? (
              <CheckCircle2 className="size-7 animate-pop text-success" aria-hidden />
            ) : (
              <CloudUpload className="size-7" aria-hidden />
            )}
          </div>
          <span className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-highlight/20 text-highlight-foreground ring-2 ring-card">
            <Sparkles className="size-3.5" aria-hidden />
          </span>
        </div>

        {upload.isPending ? (
          <div className="w-full space-y-3">
            <div className="space-y-1">
              <p className="font-medium" role="status">
                {t("upload.uploading")}
              </p>
              <p className="text-sm text-muted-foreground">{t("upload.uploadingHint")}</p>
            </div>
            <FileList
              items={pending.map((f) => ({ key: `${f.name}-${f.size}`, name: f.name, meta: formatBytes(f.size), state: "pending" as const }))}
            />
          </div>
        ) : results ? (
          <div className="w-full space-y-3">
            <p className="font-medium">
              {t("upload.result", { ok: results.filter((r) => r.accepted).length, total: results.length })}
            </p>
            <FileList
              items={results.map((r) => ({
                key: r.filename + r.message,
                name: r.filename,
                meta: r.message,
                state: r.accepted ? ("done" as const) : ("rejected" as const),
              }))}
            />
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <p className="text-base font-semibold">{isDragActive ? t("upload.drop") : t("upload.drag")}</p>
              <p className="text-sm text-muted-foreground">
                {t("upload.limits", { mb: LIMITS.uploadMaxMb, files: LIMITS.uploadMaxFiles })}
              </p>
            </div>
            <button
              type="button"
              onClick={open}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/25 outline-none transition-[background-color,box-shadow,transform] hover:bg-primary/90 hover:shadow-md active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {t("upload.choose")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type ListItem = { key: string; name: string; meta: string; state: "pending" | "done" | "rejected" };

function FileList({ items }: { items: ListItem[] }) {
  return (
    <ul className="space-y-2 text-left">
      {items.map((item, index) => (
        <li
          key={`${index}-${item.key}`}
          className="flex items-center gap-3 rounded-xl border bg-background/80 px-3 py-2 animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
          style={{ animationDelay: `${index * 70}ms` }}
        >
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              item.state === "rejected" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
            )}
          >
            <FileText className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{item.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{item.meta}</span>
          </span>
          {item.state === "pending" ? (
            <span className="relative h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-primary/10" aria-hidden>
              <span className="absolute inset-y-0 left-0 w-1/2 animate-shimmer rounded-full bg-primary/60" />
            </span>
          ) : item.state === "done" ? (
            <CheckCircle2 className="size-4 shrink-0 animate-pop text-success" aria-label="Uploaded" />
          ) : (
            <XCircle className="size-4 shrink-0 animate-pop text-destructive" aria-label="Rejected" />
          )}
        </li>
      ))}
    </ul>
  );
}
