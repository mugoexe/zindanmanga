import type { Metadata } from "next";
import { PasswordForm } from "@/components/account/password-form";
import { SessionList } from "@/components/account/session-list";
import { SettingsSection } from "@/components/account/settings-section";
import { ButtonLink } from "@/components/ui/button-link";
import { describeDevice } from "@/lib/device";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { hasPassword, listSessions } from "@/server/sessions";

const t = tr.account;

export const metadata: Metadata = { title: t.securityTab };
export const instant = false;

// Oturum kaydı günde bir yenilenir, saat göstermek yanıltıcı olur.
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "long",
  timeZone: "Europe/Istanbul",
});

export default async function SecurityPage() {
  const user = await requireUser("/hesap/guvenlik");
  const [sessions, withPassword] = await Promise.all([
    listSessions(user.id),
    hasPassword(user.id),
  ]);

  return (
    <>
      <SettingsSection
        title={t.password.title}
        lead={withPassword ? t.password.lead : t.password.none}
      >
        {withPassword ? (
          <PasswordForm />
        ) : (
          <ButtonLink href="/sifremi-unuttum" variant="outline">
            {t.password.set}
          </ButtonLink>
        )}
      </SettingsSection>
      <SettingsSection title={t.sessions.title} lead={t.sessions.lead}>
        <SessionList
          sessions={sessions.map(({ id, userAgent, updatedAt }) => ({
            id,
            device: describeDevice(userAgent) ?? t.sessions.unknown,
            lastSeen: dateFormat.format(updatedAt),
            current: id === user.sessionId,
          }))}
        />
      </SettingsSection>
    </>
  );
}
