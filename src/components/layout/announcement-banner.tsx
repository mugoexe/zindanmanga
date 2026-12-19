import Link from "next/link";
import { MegaphoneIcon } from "lucide-react";
import tr from "@/messages/tr.json";
import { getActiveAnnouncement } from "@/server/admin";

/** Yöneticinin yayımladığı duyuru. Bağlantı yalnızca yol veya https olabilir. */
export async function AnnouncementBanner() {
  const announcement = await getActiveAnnouncement();
  if (!announcement) return null;
  const { text, href } = announcement;
  const isInternal = href?.startsWith("/");
  const content = (
    <>
      <MegaphoneIcon aria-hidden className="size-4 shrink-0" />
      <span className="wrap-anywhere">{text}</span>
    </>
  );
  const className =
    "mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 text-sm sm:px-6";
  return (
    <aside
      aria-label={tr.announcement.label}
      className="bg-primary text-primary-foreground"
    >
      {!href ? (
        <p className={className}>{content}</p>
      ) : isInternal ? (
        <Link
          href={href}
          className={`${className} underline-offset-4 hover:underline`}
        >
          {content}
        </Link>
      ) : (
        <a
          href={href}
          rel="noopener noreferrer"
          className={`${className} underline-offset-4 hover:underline`}
        >
          {content}
        </a>
      )}
    </aside>
  );
}
