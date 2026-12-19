import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listQueue } from "@/server/moderation";

const t = tr.moderation;

export const metadata: Metadata = {
  title: t.title,
  robots: { index: false },
};
export const instant = false;

export default async function QueuePage() {
  await requireStaff("/moderasyon", Role.MODERATOR);
  const queue = await listQueue();
  if (queue.length === 0) {
    return <p className="mt-10 text-muted-foreground">{t.emptyQueue}</p>;
  }
  return (
    <ul className="mt-6 divide-y divide-border">
      {queue.map((item) => (
        <li key={`${item.type}:${item.id}`} className="py-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{tr.report.targets[item.type]}</Badge>
            {item.reasons.map((reason) => (
              <Badge
                key={reason}
                variant={
                  reason === "SEXUAL_MINOR" ? "destructive" : "secondary"
                }
              >
                {tr.report.reasons[reason]}
              </Badge>
            ))}
          </div>
          <p className="mt-2 line-clamp-3 wrap-anywhere whitespace-pre-line">
            {item.snapshot}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.reports.replace("{count}", String(item.count))} ·{" "}
            {t.since.replace("{date}", item.since)}
          </p>
          <Link
            href={`/moderasyon/sikayet/${item.type.toLowerCase()}/${item.id}`}
            className="mt-2 inline-block rounded-sm font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t.open}
          </Link>
        </li>
      ))}
    </ul>
  );
}
