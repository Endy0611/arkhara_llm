"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export function CopyButton({ text, label = "Copy", toastTitle = "Copied" }: { text: string; label?: string; toastTitle?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          toast.success(toastTitle);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Copy failed", "Your browser blocked clipboard access.");
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {label}
    </Button>
  );
}
