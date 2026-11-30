"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import {
  deleteConversationAction,
  listConversationsAction,
  renameConversationAction,
} from "@/actions/conversation.action";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
} from "@/components/ui/sidebar";
import { LIMITS } from "@/lib/limits";
import { errorMessage, queryKeys, unwrap } from "@/lib/query";
import { toast } from "@/lib/toast";
import type { Conversation } from "@/types/conversation";
import { useI18n } from "@/lib/i18n";

const HISTORY_SIZE = 30;

export function ConversationNav() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<Conversation | null>(null);
  const [title, setTitle] = useState("");
  const [deleting, setDeleting] = useState<Conversation | null>(null);
  const { t } = useI18n();

  const query = useQuery({
    queryKey: queryKeys.conversations({ size: HISTORY_SIZE }),
    queryFn: async () => unwrap(await listConversationsAction(1, HISTORY_SIZE)),
  });

  const rename = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: string }) =>
      unwrap(await renameConversationAction(id, value)),
    onSuccess: () => {
      setRenaming(null);
      toast.success("Conversation renamed");
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
    },
    onError: (error) => toast.error("Rename failed", errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await deleteConversationAction(id)),
    onSuccess: (_, id) => {
      setDeleting(null);
      toast.success("Conversation deleted");
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
      if (pathname === `/chat/${id}`) router.push("/chat");
    },
    onError: (error) => toast.error("Delete failed", errorMessage(error)),
  });

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>{t("nav.history")}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {query.isPending
            ? Array.from({ length: 4 }, (_, i) => (
                <SidebarMenuItem key={i}>
                  <SidebarMenuSkeleton />
                </SidebarMenuItem>
              ))
            : null}
          {query.isError ? (
            <SidebarMenuItem>
              <SidebarMenuButton onClick={() => void query.refetch()} className="text-muted-foreground">
                <span>Could not load history. Retry</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          {query.data?.items.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">No conversations yet.</p>
          ) : null}
          {query.data?.items.map((conversation) => (
            <SidebarMenuItem key={conversation.id}>
              <SidebarMenuButton asChild isActive={pathname === `/chat/${conversation.id}`} tooltip={conversation.title}>
                <Link href={`/chat/${conversation.id}`}>
                  <MessageSquare aria-hidden />
                  <span>{conversation.title}</span>
                </Link>
              </SidebarMenuButton>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuAction showOnHover aria-label={`Actions for ${conversation.title}`}>
                    <MoreHorizontal aria-hidden />
                  </SidebarMenuAction>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start">
                  <DropdownMenuItem
                    onSelect={() => {
                      setTitle(conversation.title);
                      setRenaming(conversation);
                    }}
                  >
                    <Pencil aria-hidden /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(conversation)}>
                    <Trash2 aria-hidden /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>

      <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (renaming && title.trim()) rename.mutate({ id: renaming.id, value: title });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>Rename conversation</DialogTitle>
              <DialogDescription>Give this conversation a name you will recognize later.</DialogDescription>
            </DialogHeader>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={LIMITS.conversationTitleMax}
              aria-label="Conversation title"
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim() || rename.isPending}>
                {rename.isPending ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete conversation?"
        description={`"${deleting?.title ?? ""}" and all of its messages will be permanently deleted.`}
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </SidebarGroup>
  );
}
