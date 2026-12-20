import type { Metadata } from "next";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { SettingsSection } from "@/components/account/settings-section";
import { ButtonLink } from "@/components/ui/button-link";
import { buttonVariants } from "@/components/ui/button-variants";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { hasPassword } from "@/server/sessions";

const t = tr.account.data;

export const metadata: Metadata = { title: tr.account.dataTab };
export const instant = false;

export default async function DataPage() {
  const user = await requireUser("/hesap/veriler");
  const withPassword = await hasPassword(user.id);
  return (
    <>
      <SettingsSection title={t.exportTitle} lead={t.exportLead}>
        {/* Dosya indirilir, sayfa değişmez: Next bağlantısı değil. */}
        <a
          href="/api/account/export"
          download
          className={buttonVariants({ variant: "outline" })}
        >
          {t.export}
        </a>
      </SettingsSection>
      <SettingsSection title={t.deleteTitle} lead={t.deleteLead}>
        {withPassword ? (
          <DeleteAccountForm />
        ) : (
          <>
            <p className="text-muted-foreground">{t.deleteNoPassword}</p>
            <ButtonLink
              href="/sifremi-unuttum"
              variant="outline"
              className="mt-4"
            >
              {tr.account.password.set}
            </ButtonLink>
          </>
        )}
      </SettingsSection>
    </>
  );
}
