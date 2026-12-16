import type { Metadata } from "next";
import { z } from "zod";
import {
  MarkAllRead,
  NotificationLink,
} from "@/components/notifications/notification-list";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { countUnread, listNotifications } from "@/server/notifications";

const t = tr.notifications;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const cursorSchema = z.uuid().optional().catch(undefined);

export default async function NotificationsPage({
  searchParams,
}: PageProps<"/bildirimler">) {
  const user = await requireUser("/bildirimler");
  const before = cursorSchema.parse((await searchParams).onceki);
  const [{ items, next }, unread] = await Promise.all([
    listNotifications(user, before),
    countUnread(user),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <div className="mt-6 flex flex-wrap gap-2">
        {unread > 0 && <MarkAllRead />}
        <ButtonLink href="/hesap/bildirimler" variant="ghost">
          {t.settings}
        </ButtonLink>
      </div>
      {items.length > 0 ? (
        <ul className="mt-6 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id}>
              <NotificationLink {...item} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-10 max-w-prose">
          <p className="text-xl font-semibold">{t.empty}</p>
          <p className="mt-2 text-pretty text-muted-foreground">
            {t.emptyLead}
          </p>
        </div>
      )}
      {(before || next) && (
        <div className="mt-8 flex flex-wrap gap-2">
          {before && (
            <ButtonLink href="/bildirimler" variant="outline">
              {t.newest}
            </ButtonLink>
          )}
          {next && (
            <ButtonLink href={`/bildirimler?onceki=${next}`} variant="outline">
              {t.more}
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );
}
