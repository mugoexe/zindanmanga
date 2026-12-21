import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthLink } from "@/components/auth/auth-link";
import { ChapterReviewForm } from "@/components/moderation/chapter-review-form";
import { PageStrip } from "@/components/reader/page-strip";
import { ChapterContent } from "@/components/work/chapter-content";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { getPendingChapter } from "@/server/chapters";
import { requireStaff } from "@/server/guards";
import { canModerate } from "@/server/moderation-rules";
import { signPages } from "@/server/page-urls";

const t = tr.moderation.review;

export const metadata: Metadata = { title: t.tab, robots: { index: false } };
export const instant = false;

export default async function ReviewPage({
  params,
}: PageProps<"/moderasyon/onay/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const moderator = await requireStaff(
    `/moderasyon/onay/${id}`,
    Role.MODERATOR,
  );
  const chapter = await getPendingChapter(id);
  if (!chapter) notFound();
  const { work } = chapter;
  const number = tr.work.chapterNumber.replace(
    "{number}",
    String(chapter.number),
  );
  const allowed = canModerate(moderator, {
    id: work.author.id,
    role: Role.AUTHOR,
  });

  return (
    <article className="mt-6">
      <AuthLink href="/moderasyon/onay">{t.back}</AuthLink>
      <p className="mt-6 text-sm text-muted-foreground">
        {t.by
          .replace("{author}", () => work.author.name)
          .replace("{work}", () => work.title)}{" "}
        · {tr.work.ageRating[work.ageRating]}
        {work.warnings.length > 0 &&
          ` · ${work.warnings.map((w) => tr.work.warning[w]).join(", ")}`}
      </p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight">
        {chapter.title ? `${number}: ${chapter.title}` : number}
      </h2>
      <div className="mt-8 max-w-prose rounded-lg border border-border p-6">
        {work.type === "NOVEL" ? (
          <ChapterContent document={chapter.content} />
        ) : (
          <PageStrip pages={signPages(chapter.pages)} />
        )}
        {chapter.authorNote && (
          <p className="mt-8 border-t border-border pt-4 text-sm whitespace-pre-line">
            {chapter.authorNote}
          </p>
        )}
      </div>
      {allowed ? (
        <section className="mt-10">
          <h3 className="text-xl font-semibold">{t.decision}</h3>
          <div className="mt-4">
            <ChapterReviewForm chapterId={chapter.id} />
          </div>
        </section>
      ) : (
        <p className="mt-10 text-muted-foreground">
          {tr.moderation.case.staff}
        </p>
      )}
    </article>
  );
}
