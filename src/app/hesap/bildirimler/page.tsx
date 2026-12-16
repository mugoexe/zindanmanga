import type { Metadata } from "next";
import { NotificationSettingsForm } from "@/components/notifications/settings-form";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getNotificationSettings } from "@/server/notifications";

export const metadata: Metadata = { title: tr.notifications.settings };
export const instant = false;

export default async function NotificationSettingsPage() {
  const user = await requireUser("/hesap/bildirimler");
  return (
    <NotificationSettingsForm
      settings={await getNotificationSettings(user.id)}
    />
  );
}
