import { LockIcon } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { z } from "zod";
import { CommentSection } from "@/components/comments/comment-section";
import { ReportControl } from "@/components/moderation/report-control";
import { ChapterNav } from "@/components/reader/chapter-nav";
import { Reader } from "@/components/reader/reader";
import { PagedPages } from "@/components/reader/paged-pages";
import { VisualPages } from "@/components/reader/visual-pages";
import { Skeleton } from "@/components/ui/skeleton";
import { ChapterContent } from "@/components/work/chapter-content";
import { lockedUntil } from "@/lib/chapter-lock";
import { formatDateTime } from "@/lib/format-date";
import { READER_COOKIE } from "@/lib/reader-settings";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { signPages } from "@/server/page-urls";
import { getPublicChapter } from "@/server/public-works";
import { getPosition, openWork } from "@/server/reading";

type Props = PageProps<"/oku/[slug]/[bolum]">;

const t = tr.reader;

// Metin önbellekten gelir, görünüm ve kalınan yer okura göre değişir.
export const instant = false;

const paramsSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,140}$/),
  bolum: z.uuid(),
});

async function loadChapter({ params }: Pick<Props, "params">) {
  const parsed = paramsSchema.safeParse(await params).data;
  if (!parsed) notFound();
  const opened = await openWork(parsed.slug);
  if (!opened) notFound();
  // Yaş kapısı eser sayfasında sorulur.
  if (!opened.work) redirect(`/eser/${parsed.slug}`);

  const { work, canSeeAdult } = opened;
  const chapter =
    (await getPublicChapter(parsed.slug, parsed.bolum, canSeeAdult)) ??
    notFound();
  const number = tr.work.chapterNumber.replace("{number}", `${chapter.number}`);
  return { work, chapter, canSeeAdult, number };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { work, chapter, canSeeAdult, number } = await loadChapter(props);
  const name = chapter.title ? `${number}: ${chapter.title}` : number;
  return {
    title: `${name}, ${work.title}`,
    alternates: { canonical: `/oku/${work.slug}/${chapter.id}` },
    ...(canSeeAdult && { robots: { index: false } }),
  };
}

/** Kilitli bölüm: başlık ve açılış tarihi, içerik ve görsel adresi verilmez. */
function LockedChapter({
  slug,
  chapter,
  number,
  until,
}: {
  slug: string;
  chapter: Awaited<ReturnType<typeof loadChapter>>["chapter"];
  number: string;
  until: Date;
}) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-6 sm:py-14">
      {chapter.title && <p className="mb-2 text-muted-foreground">{number}</p>}
      <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance wrap-break-word sm:text-4xl">
        {chapter.title || number}
      </h1>
      <section className="mt-10 rounded-lg border border-border p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <LockIcon aria-hidden className="size-5" />
          {t.locked.replace("{date}", formatDateTime(until))}
        </h2>
        <p className="mt-2 text-pretty text-muted-foreground">{t.lockedLead}</p>
      </section>
      <ChapterNav slug={slug} previous={chapter.previous} next={chapter.next} />
    </main>
  );
}

export default async function ReaderPage(props: Props) {
  const { work, chapter, number } = await loadChapter(props);
  // Kilit ve görsel imzası istek anının saatine bakar, ön çizime girmez.
  await io();
  const until = lockedUntil(chapter.unlockAt);
  if (until) {
    return (
      <LockedChapter
        slug={work.slug}
        chapter={chapter}
        number={number}
        until={until}
      />
    );
  }
  const [user, cookieStore] = await Promise.all([getCurrentUser(), cookies()]);
  const { next } = chapter;
  const visual = work.type !== "NOVEL";
  // Manga sayfa sayfa okunur; webtoon ve manhua dikey şerittir.
  const paged = work.type === "MANGA";
  const initialSettings = cookieStore.get(READER_COOKIE)?.value ?? "";

  return (
    <Reader
      // Bölüm değişince ilerleme baştan başlar.
      key={chapter.id}
      work={{ slug: work.slug, title: work.title }}
      chapter={{ id: chapter.id, number: chapter.number }}
      next={next && { id: next.id, number: next.number }}
      isSignedIn={Boolean(user)}
      initialPosition={user ? await getPosition(user.id, chapter.id) : 0}
      initialSettings={initialSettings}
      visual={visual}
      paged={paged}
      heading={
        <header className="mb-10">
          {chapter.title && (
            <p className="mb-2 text-muted-foreground">{number}</p>
          )}
          <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance wrap-break-word sm:text-4xl">
            {chapter.title || number}
          </h1>
          {(work.ageRating !== "GENERAL" || work.warnings.length > 0) && (
            <p className="mt-5 text-sm text-pretty text-muted-foreground">
              {work.ageRating !== "GENERAL" &&
                t.ageNotice.replace("{age}", tr.work.ageRating[work.ageRating])}
              {work.warnings.length > 0 &&
                ` ${tr.workPage.warnings} ${work.warnings
                  .map((warning) => tr.work.warning[warning])
                  .join(", ")}`}
            </p>
          )}
        </header>
      }
      footer={
        <>
          {chapter.authorNote && (
            <aside className="mt-14 rounded-lg bg-card p-5 text-card-foreground">
              <h2 className="font-semibold">{t.note}</h2>
              <p className="mt-2 wrap-break-word whitespace-pre-line">
                {chapter.authorNote}
              </p>
            </aside>
          )}
          <ChapterNav
            slug={work.slug}
            previous={chapter.previous}
            next={next}
          />
          <ReportControl
            target={{ type: "CHAPTER", id: chapter.id }}
            ownerId={work.author.id}
            path={`/oku/${work.slug}/${chapter.id}`}
            className="mt-6 -ml-2.5"
          />
          <div id="yorumlar" className="mt-16 scroll-mt-20">
            <Suspense fallback={<Skeleton className="h-64" />}>
              <CommentSection
                workId={work.id}
                chapterId={chapter.id}
                authorId={work.author.id}
                path={`/oku/${work.slug}/${chapter.id}`}
                searchParams={props.searchParams}
              />
            </Suspense>
          </div>
        </>
      }
    >
      {!visual ? (
        <ChapterContent document={chapter.content} />
      ) : chapter.pages.length > 0 ? (
        paged ? (
          <PagedPages
            pages={signPages(chapter.pages)}
            initialSettings={initialSettings}
          />
        ) : (
          <VisualPages
            // Adresler istek anında, kısa ömürlü imzayla verilir.
            pages={signPages(chapter.pages)}
            initialSettings={initialSettings}
          />
        )
      ) : (
        <p className="px-5 text-muted-foreground sm:px-6">{t.noPages}</p>
      )}
    </Reader>
  );
}
