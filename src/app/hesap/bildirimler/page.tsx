import type { Metadata } from "next";
import { PushSettings } from "@/components/notifications/push-settings";
import { NotificationSettingsForm } from "@/components/notifications/settings-form";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getNotificationSettings } from "@/server/notifications";
import { pushPublicKey } from "@/server/push";

export const metadata: Metadata = { title: tr.notifications.settings };
export const instant = false;

export default async function NotificationSettingsPage() {
  const user = await requireUser("/hesap/bildirimler");
  return (
    <>
      <NotificationSettingsForm
        settings={await getNotificationSettings(user.id)}
      />
      <PushSettings publicKey={pushPublicKey()} />
    </>
  );
}
