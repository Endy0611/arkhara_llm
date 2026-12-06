"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createBotAction } from "@/actions/bot.action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createBotSchema } from "@/lib/bot-validation";
import { useI18n } from "@/lib/i18n";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import { zodFieldErrors, type FieldError } from "@/lib/validation";

export function CreateBotDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<FieldError[]>([]);

  const create = useMutation({
    mutationFn: async (body: { name: string; description?: string }) => unwrap(await createBotAction(body)),
    onSuccess: (bot) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.botsAll });
      toast.success(t("studio.created"));
      onOpenChange(false);
      setName("");
      setDescription("");
      router.push(`/studio/${bot.id}`);
    },
    onError: (error) => toast.error(t("studio.create.title"), errorMessage(error)),
  });

  const submit = () => {
    const parsed = createBotSchema.safeParse({ name, description: description.trim() ? description : undefined });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors([]);
    create.mutate(parsed.data);
  };
  const error = (field: string) => errors.find((e) => e.field === field)?.message;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!create.isPending) {
          if (!next) setErrors([]);
          onOpenChange(next);
        }
      }}
    >
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("studio.create.title")}</DialogTitle>
            <DialogDescription>{t("studio.create.description")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="bot-name">{t("studio.create.name")}</Label>
            <Input
              id="bot-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.bot.nameMax}
              placeholder={t("studio.create.namePlaceholder")}
              aria-invalid={Boolean(error("name"))}
              autoFocus
            />
            {error("name") ? (
              <p role="alert" className="text-xs text-destructive">
                {error("name")}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="bot-description">{t("studio.create.desc")}</Label>
            <Textarea
              id="bot-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={LIMITS.bot.descriptionMax}
              placeholder={t("studio.create.descPlaceholder")}
              rows={3}
              aria-invalid={Boolean(error("description"))}
            />
            {error("description") ? (
              <p role="alert" className="text-xs text-destructive">
                {error("description")}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
              {t("studio.cancel")}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {create.isPending ? t("studio.create.creating") : t("studio.create.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}