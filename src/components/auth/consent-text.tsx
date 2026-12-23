import Link from "next/link";
import tr from "@/messages/tr.json";

const t = tr.auth.signUpPage;

const consentLinks = {
  terms: { href: "/yasal/kullanim-sartlari", label: t.consentTerms },
  rules: { href: "/kurallar", label: t.consentRules },
  notice: { href: "/yasal/aydinlatma", label: t.consentNotice },
} as const;

/**
 * Hesap açılırken gösterilen onay cümlesi. Metindeki {terms} gibi yerlere
 * bağlantı koyar, çeviride sıra değişebilir. Kabul edilen sürüm hesaba
 * kaydedilir (SIGNUP_TERMS_VERSION).
 */
export function ConsentText({ text }: { text: string }) {
  return text.split(/(\{\w+\})/).map((part) => {
    const key = part.slice(1, -1);
    if (!(key in consentLinks)) return part;
    const { href, label } = consentLinks[key as keyof typeof consentLinks];
    return (
      <Link
        key={key}
        href={href}
        target="_blank"
        className="underline underline-offset-4"
      >
        {label}
      </Link>
    );
  });
}
