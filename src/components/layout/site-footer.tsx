import Link from "next/link";
import tr from "@/messages/tr.json";

const links = [
  { href: "/sss", label: tr.layout.faq },
  { href: "/kurallar", label: tr.layout.rules },
  { href: "/telif", label: tr.layout.copyright },
  { href: "/yasal/kullanim-sartlari", label: tr.layout.terms },
  { href: "/yasal/gizlilik", label: tr.layout.privacy },
  { href: "/yasal/aydinlatma", label: tr.layout.notice },
  { href: "/yasal/cerezler", label: tr.layout.cookies },
  { href: "/yasal/iade-ve-cayma", label: tr.layout.returns },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <span>{tr.site.name}</span>
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="underline underline-offset-4 hover:text-foreground"
            >
              {label}
            </Link>
          ))}
        </p>
        <a
          href="https://shvazar.com"
          className="underline underline-offset-4 hover:text-foreground"
        >
          {tr.layout.company}
        </a>
      </div>
    </footer>
  );
}
