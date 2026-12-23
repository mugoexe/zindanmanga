"use client";

import {
  DownloadIcon,
  FlagIcon,
  LogOutIcon,
  SettingsIcon,
  ShieldIcon,
  UserIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deletePushSubscriptionAction } from "@/app/(public)/bildirimler/actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { clearOffline } from "@/lib/offline";
import { currentPushSubscription } from "@/lib/push-client";
import tr from "@/messages/tr.json";

export function UserMenu({
  name,
  email,
  username,
  isAdmin,
  isModerator,
}: {
  name: string;
  email: string;
  username: string | null;
  isAdmin: boolean;
  isModerator: boolean;
}) {
  const router = useRouter();

  async function signOut() {
    // Tarayıcı bildirimi bu hesabındı: çıkıştan sonra bu cihaza düşmesin.
    const subscription = await currentPushSubscription().catch(() => null);
    if (subscription) {
      await deletePushSubscriptionAction(subscription.endpoint).catch(() => {});
      await subscription.unsubscribe().catch(() => false);
    }
    const { error } = await authClient.signOut();
    if (error) {
      toast.error(tr.auth.errors.generic);
      return;
    }
    // Kayıtlı bölümler bu hesabındı: cihazda kalmasın.
    await clearOffline().catch(() => {});
    router.push("/");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr.auth.accountMenu}
          />
        }
      >
        <UserIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate font-medium">{name}</p>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
        <DropdownMenuSeparator />
        {username && (
          <DropdownMenuItem render={<Link href={`/yazar/${username}`} />}>
            <UserIcon />
            {tr.account.viewProfile}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem render={<Link href="/cevrimdisi" />}>
          <DownloadIcon />
          {tr.offline.title}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/hesap" />}>
          <SettingsIcon />
          {tr.account.settings}
        </DropdownMenuItem>
        {isModerator && (
          <DropdownMenuItem render={<Link href="/moderasyon" />}>
            <FlagIcon />
            {tr.account.moderation}
          </DropdownMenuItem>
        )}
        {isAdmin && (
          <DropdownMenuItem render={<Link href="/admin" />}>
            <ShieldIcon />
            {tr.account.admin}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <LogOutIcon />
          {tr.auth.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
