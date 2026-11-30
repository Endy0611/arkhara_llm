"use client";

import { Files, Library } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useI18n } from "@/lib/i18n";
import type { DocumentScope } from "@/types/conversation";
import type { DocumentInfo } from "@/types/document";

interface Props {
  documents: DocumentInfo[];
  scope: DocumentScope;
  selected: string[];
  onChange: (scope: DocumentScope, selected: string[]) => void;
  disabled?: boolean;
}

export function ScopeSelector({ documents, scope, selected, onChange, disabled }: Props) {
  const { t } = useI18n();
  const label = scope === "all" ? t("scope.all") : t("scope.selected", { n: selected.length });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} aria-label={`Document scope: ${label}`} className="rounded-full">
          {scope === "all" ? <Library aria-hidden /> : <Files aria-hidden />}
          <span className="max-w-40 truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="space-y-1 border-b p-3">
          <p className="text-sm font-medium">{t("scope.title")}</p>
          <p className="text-xs text-muted-foreground">{t("scope.hint")}</p>
        </div>
        <div role="radiogroup" aria-label="Document scope" className="flex gap-2 p-3">
          <Button
            role="radio"
            aria-checked={scope === "all"}
            variant={scope === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => onChange("all", [])}
          >
            {t("scope.allShort")}
          </Button>
          <Button
            role="radio"
            aria-checked={scope === "selected"}
            variant={scope === "selected" ? "default" : "outline"}
            size="sm"
            onClick={() => onChange("selected", selected)}
          >
            {t("scope.selectedShort")}
          </Button>
        </div>
        {scope === "selected" ? (
          <ScrollArea className="max-h-64 border-t">
            <ul className="space-y-1 p-3">
              {documents.map((doc) => {
                const checked = selected.includes(doc.id);
                return (
                  <li key={doc.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`scope-${doc.id}`}
                      checked={checked}
                      onCheckedChange={(value) =>
                        onChange(
                          "selected",
                          value ? [...selected, doc.id] : selected.filter((id) => id !== doc.id),
                        )
                      }
                    />
                    <Label htmlFor={`scope-${doc.id}`} className="truncate text-sm font-normal">
                      {doc.filename}
                    </Label>
                  </li>
                );
              })}
            </ul>
            {selected.length === 0 ? (
              <p className="px-3 pb-3 text-xs text-destructive">Select at least one document.</p>
            ) : null}
          </ScrollArea>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
