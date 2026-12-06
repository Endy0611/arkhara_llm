"use client";

import { LogOut, UserRound } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";

/** Top bar menu: the signed-in email, a link to Settings -> Account, and Sign out. */
export function UserMenu() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const email = session.data?.user.email;

  async function signOut() {
    await authClient.signOut().catch(() => undefined);
    // A full page load drops every cached query of the signed-in session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full reload
    window.location.assign("/login");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("auth.menu.label")} title={email ?? t("auth.menu.label")}>
          <UserRound aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56 rounded-xl">
        {email ? <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email}</DropdownMenuLabel> : null}
        {email ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem asChild>
          <Link href="/settings#account">
            <UserRound aria-hidden /> {t("auth.menu.account")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden /> {t("auth.menu.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}