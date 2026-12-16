import { BellIcon } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import type { CurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { countUnread, UNREAD_MAX } from "@/server/notifications";

const t = tr.notifications;

export async function NotificationBell({
  user,
}: {
  user: Pick<CurrentUser, "id" | "adultConfirmedAt">;
}) {
  const unread = await countUnread(user);
  const count = unread > UNREAD_MAX ? `${UNREAD_MAX}+` : String(unread);
  return (
    <ButtonLink
      href="/bildirimler"
      variant="ghost"
      size="icon"
      className="relative"
      aria-label={
        unread > 0
          ? `${t.title}, ${t.unread.replace("{count}", count)}`
          : t.title
      }
    >
      <BellIcon />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute top-0.5 right-0 min-w-4.5 rounded-full bg-primary px-1 text-center text-[0.6875rem] leading-4.5 font-semibold text-primary-foreground tabular-nums"
        >
          {count}
        </span>
      )}
    </ButtonLink>
  );
}
