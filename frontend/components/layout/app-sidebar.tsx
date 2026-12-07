"use client";

import { Blocks, FileText, LayoutDashboard, Loader2, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AppLogo } from "@/components/layout/app-logo";
import { ConversationNav } from "@/components/layout/conversation-nav";
import { OllamaStatus } from "@/components/layout/ollama-status";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useNewChat } from "@/hooks/use-new-chat";
import { useRole } from "@/hooks/use-role";
import { useI18n, type MessageKey } from "@/lib/i18n";

export const NAV_ITEMS: { href: "/dashboard" | "/documents" | "/studio" | "/settings"; label: MessageKey; icon: typeof FileText }[] = [
  { href: "/dashboard", label: "nav.dashboard", icon: LayoutDashboard },
  { href: "/documents", label: "nav.documents", icon: FileText },
  { href: "/studio", label: "nav.studio", icon: Blocks },
  { href: "/settings", label: "nav.settings", icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

const MENU_BUTTON =
  "h-9 rounded-lg data-[active=true]:bg-primary/12 data-[active=true]:font-medium data-[active=true]:text-primary [&>svg]:size-[18px]";

/** Static shell shown while the route-aware sidebar streams in (Cache Components). */
export function AppSidebarFallback() {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="p-3">
        <AppLogo />
      </SidebarHeader>
      <SidebarContent />
    </Sidebar>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const newChat = useNewChat();
  const { t } = useI18n();
  const role = useRole();
  // A `user` has only Settings -> Account, so the item says what it opens; system settings stay admin-only.
  const items = role === "admin" ? NAV_ITEMS : NAV_ITEMS.map((item) => (item.href === "/settings" ? { ...item, label: "auth.menu.account" as MessageKey } : item));
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="gap-3 p-3 group-data-[collapsible=icon]:px-2">
        <Link href="/dashboard" className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label={`អក្ខរា ${t("nav.home")}`}>
          <AppLogo />
        </Link>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => newChat.mutate()}
              disabled={newChat.isPending}
              tooltip={t("nav.newChat")}
              className="h-9 justify-center rounded-lg bg-primary font-medium text-primary-foreground shadow-sm shadow-primary/25 transition-[background-color,box-shadow] hover:bg-primary/90 hover:text-primary-foreground hover:shadow-md hover:shadow-primary/30 active:bg-primary/85 active:text-primary-foreground group-data-[collapsible=icon]:justify-center"
            >
              {newChat.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              <span>{t("nav.newChat")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t("nav.workspace")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {items.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton asChild isActive={isActive(pathname, item.href)} tooltip={t(item.label)} className={MENU_BUTTON}>
                    <Link href={item.href}>
                      <item.icon aria-hidden />
                      <span>{t(item.label)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <ConversationNav />
      </SidebarContent>
      <SidebarFooter className="p-2">
        <OllamaStatus />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
