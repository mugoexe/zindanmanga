"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { markReadAction } from "@/app/(public)/bildirimler/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.notifications;

export function MarkAllRead() {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onClick={() => run(() => markReadAction())}
    >
      {t.markAll}
    </Button>
  );
}

export function NotificationLink({
  id,
  href,
  text,
  date,
  isUnread,
}: {
  id: string;
  href: string;
  text: string;
  date: string;
  isUnread: boolean;
}) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onNavigate={(event) => {
        if (!isUnread) return;
        // Önce okundu yazılır ki zildeki sayı yeni sayfada doğru olsun.
        event.preventDefault();
        markReadAction(id)
          .catch(() => undefined)
          .finally(() => router.push(href));
      }}
      className="flex items-start gap-3 rounded-sm py-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span
        aria-hidden
        className={cn(
          "mt-2 size-2 shrink-0 rounded-full",
          isUnread && "bg-primary",
        )}
      />
      <span className="min-w-0">
        {isUnread && <span className="sr-only">{t.new}: </span>}
        <span className={cn("wrap-anywhere", isUnread && "font-semibold")}>
          {text}
        </span>
        <span className="mt-1 block text-sm text-muted-foreground">{date}</span>
      </span>
    </Link>
  );
}
