import type { Metadata } from "next";
import { TurnOffDigest } from "@/components/notifications/turn-off-digest";
import { ButtonLink } from "@/components/ui/button-link";
import { readUnsubscribeToken } from "@/lib/security/unsubscribe-token";
import tr from "@/messages/tr.json";

const t = tr.notifications.off;

export const metadata: Metadata = {
  title: t.title,
  robots: { index: false },
  // Adresteki anahtar başka siteye sızmasın.
  referrer: "no-referrer",
};
export const instant = false;

export default async function TurnOffDigestPage({
  searchParams,
}: PageProps<"/bildirim-kapat">) {
  const { anahtar } = await searchParams;
  const isValid = readUnsubscribeToken(anahtar) !== null;
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-16">
      {isValid && typeof anahtar === "string" ? (
        <TurnOffDigest token={anahtar} />
      ) : (
        <>
          <h1 className="text-4xl font-bold tracking-tight">{t.invalid}</h1>
          <p className="mt-4 text-pretty text-muted-foreground">
            {t.invalidLead}
          </p>
          <ButtonLink href="/hesap/bildirimler" className="mt-8">
            {tr.notifications.settings}
          </ButtonLink>
        </>
      )}
    </div>
  );
}
