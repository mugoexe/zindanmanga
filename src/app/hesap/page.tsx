import type { Metadata } from "next";
import { ActivityToggle } from "@/components/account/activity-toggle";
import { AvatarForm } from "@/components/account/avatar-form";
import { ProfileForm } from "@/components/account/profile-form";
import { SettingsSection } from "@/components/account/settings-section";
import { UsernameForm } from "@/components/account/username-form";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getProfileSettings } from "@/server/profile";

const t = tr.account;

export const metadata: Metadata = { title: t.title };
// Sayfanın tamamı kişiye özel, önceden hazırlanacak bir parçası yok.
export const instant = false;

export default async function ProfileSettingsPage() {
  const user = await requireUser("/hesap");
  const profile = await getProfileSettings(user.id);

  return (
    <>
      {!user.username && (
        <SettingsSection title={t.username.title} lead={t.username.lead}>
          <UsernameForm />
        </SettingsSection>
      )}
      <SettingsSection title={t.avatar.title}>
        <AvatarForm name={user.name} image={user.image} />
      </SettingsSection>
      <SettingsSection title={t.profile.title}>
        <ProfileForm
          name={user.name}
          bio={profile?.bio ?? ""}
          links={profile?.links ?? []}
        />
      </SettingsSection>
      <SettingsSection
        title={tr.activity.settingTitle}
        lead={tr.activity.settingLead}
      >
        <ActivityToggle checked={profile?.showActivity ?? false} />
      </SettingsSection>
    </>
  );
}
