"use client";

import { toast } from "sonner";
import { saveNotificationSettingsAction } from "@/app/(public)/bildirimler/actions";
import { SettingsSection } from "@/components/account/settings-section";
import { CheckboxField, FormError } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import {
  notificationSettingsSchema,
  type NotificationSettingsInput,
} from "@/lib/validators/notifications";
import tr from "@/messages/tr.json";

const t = tr.notifications;

export function NotificationSettingsForm({
  settings,
}: {
  settings: NotificationSettingsInput;
}) {
  const { formError, pending, disabled, onSubmit } = useForm(
    notificationSettingsSchema,
    saveNotificationSettingsAction,
    () => toast.success(tr.account.saved),
  );
  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection title={t.site} lead={t.siteLead}>
        <div className="grid gap-2">
          <CheckboxField
            name="newChapter"
            label={t.newChapter}
            defaultChecked={settings.newChapter}
          />
          <CheckboxField
            name="reply"
            label={t.replySetting}
            defaultChecked={settings.reply}
          />
          <CheckboxField
            name="follower"
            label={t.followerSetting}
            defaultChecked={settings.follower}
          />
        </div>
      </SettingsSection>
      <SettingsSection title={t.email} lead={t.emailLead}>
        <CheckboxField
          name="emailDigest"
          label={t.emailDigest}
          defaultChecked={settings.emailDigest}
        />
      </SettingsSection>
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="mt-2">
        {pending ? tr.auth.working : tr.account.save}
      </Button>
    </form>
  );
}
