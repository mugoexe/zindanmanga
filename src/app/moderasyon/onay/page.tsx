import type { Metadata } from "next";
import Link from "next/link";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { listPendingChapters } from "@/server/chapters";
import { requireStaff } from "@/server/guards";

const t = tr.moderation.review;

export const metadata: Metadata = { title: t.tab, robots: { index: false } };
export const instant = false;

export default async function ReviewQueuePage() {
  await requireStaff("/moderasyon/onay", Role.MODERATOR);
  const chapters = await listPendingChapters();
  return (
    <>
      <p className="mt-6 text-muted-foreground">{t.lead}</p>
      {chapters.length === 0 ? (
        <p className="mt-8 text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-6 divide-y divide-border">
          {chapters.map((chapter) => (
            <li key={chapter.id} className="py-4">
              <p className="font-semibold">
                {tr.work.chapterNumber.replace(
                  "{number}",
                  String(chapter.number),
                )}
                {chapter.title && `: ${chapter.title}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {t.by
                  .replace("{author}", () => chapter.work.author.name)
                  .replace("{work}", () => chapter.work.title)}{" "}
                ·{" "}
                {tr.work.wordCount.replace(
                  "{count}",
                  String(chapter.wordCount),
                )}
              </p>
              <Link
                href={`/moderasyon/onay/${chapter.id}`}
                className="mt-1 inline-block font-medium text-primary underline underline-offset-4"
              >
                {t.open}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
