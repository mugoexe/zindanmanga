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
import { SaveOffline } from "@/components/offline/save-offline";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/lib/env";
import { chapterJsonLd } from "@/lib/structured-data";
import { PromoSlot } from "@/components/promos/promo-slot";
import { Reader } from "@/components/reader/reader";
import { UnlockChapter } from "@/components/reader/unlock-chapter";
import { VisualChapter } from "@/components/reader/visual-chapter";
import { Skeleton } from "@/components/ui/skeleton";
import { ChapterContent } from "@/components/work/chapter-content";
import { chapterLock, type ChapterLock } from "@/lib/chapter-lock";
import { premiumOpens } from "@/lib/premium";
import { ButtonLink } from "@/components/ui/button-link";
import { formatDateTime } from "@/lib/format-date";
import { signInPath } from "@/lib/next-path";
import { READER_COOKIE } from "@/lib/reader-settings";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { canReadLocked } from "@/server/chapter-unlocks";
import { signPages } from "@/server/page-urls";
import { getPublicChapter } from "@/server/public-works";
import { getPosition, openWork } from "@/server/reading";
import { getBalance } from "@/server/wallet";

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

/**
 * Kilitli bölüm: başlık, açılış tarihi ve fiyat. İçerik ve görsel adresi
 * verilmez; jetonla açınca sayfa sunucudan yeniden çizilir.
 */
function LockedChapter({
  slug,
  chapter,
  number,
  lock,
  unlock,
}: {
  slug: string;
  chapter: Awaited<ReturnType<typeof loadChapter>>["chapter"];
  number: string;
  lock: ChapterLock;
  unlock: React.ReactNode;
}) {
  const price = String(lock.price);
  const date = lock.until && formatDateTime(lock.until);
  const heading = !date
    ? t.lockedPaidTitle.replace("{price}", price)
    : t.locked.replace("{date}", date);
  const lead = !lock.price
    ? t.lockedLead
    : date
      ? t.lockedEarly.replace("{date}", date).replace("{price}", price)
      : t.lockedPaidLead;
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-6 sm:py-14">
      {chapter.title && <p className="mb-2 text-muted-foreground">{number}</p>}
      <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance wrap-break-word sm:text-4xl">
        {chapter.title || number}
      </h1>
      <section className="mt-10 rounded-lg border border-border p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <LockIcon aria-hidden className="size-5 shrink-0" />
          {heading}
        </h2>
        <p className="mt-2 text-pretty text-muted-foreground">{lead}</p>
        {unlock}
      </section>
      <ChapterNav slug={slug} previous={chapter.previous} next={chapter.next} />
    </main>
  );
}

export default async function ReaderPage(props: Props) {
  const { work, chapter, number } = await loadChapter(props);
  // Kilit ve görsel imzası istek anının saatine bakar, ön çizime girmez.
  await io();
  const [user, cookieStore] = await Promise.all([getCurrentUser(), cookies()]);
  const path = `/oku/${work.slug}/${chapter.id}`;
  // Hak sunucuda, her istekte sorulur: yazar, moderasyon ya da açmış okur.
  const lock = chapterLock(chapter);
  // Premium okur fiyatsız erken erişimi beklemeden okur.
  if (
    lock &&
    !premiumOpens(lock, user) &&
    !(await canReadLocked(user, chapter.id, work.author.id))
  ) {
    return (
      <LockedChapter
        slug={work.slug}
        chapter={chapter}
        number={number}
        lock={lock}
        unlock={
          lock.price ? (
            <UnlockChapter
              chapterId={chapter.id}
              price={lock.price}
              balance={user ? await getBalance(user.id) : null}
              signInHref={signInPath(path)}
            />
          ) : (
            <div className="grid justify-items-start gap-3">
              <p className="text-sm text-muted-foreground">
                {tr.premium.earlyHint}
              </p>
              <ButtonLink href="/hesap/premium" variant="outline">
                {tr.premium.cta}
              </ButtonLink>
            </div>
          )
        }
      />
    );
  }
  const { next } = chapter;
  const visual = work.type !== "NOVEL";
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
      workType={work.type}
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
          {/* Yalnızca okuyabildiği novel bölümü: kilitliyse buraya gelinmez. */}
          {!visual && (
            <SaveOffline
              path={path}
              title={chapter.title ? `${number}: ${chapter.title}` : number}
              work={work.title}
            />
          )}
        </header>
      }
      footer={
        <>
          {work.ageRating !== "AGE_18" && (
            <JsonLd data={chapterJsonLd(env.AUTH_URL, chapter, work, !lock)} />
          )}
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
            path={path}
            className="mt-6 -ml-2.5"
          />
          {/* Tanıtım yalnızca bölüm sonunda, okuma alanının dışında. */}
          <Suspense>
            <div className="mt-10 empty:hidden">
              <PromoSlot
                placement="CHAPTER_END"
                seed={chapter.id}
                ageRating={work.ageRating}
              />
            </div>
          </Suspense>
          <div id="yorumlar" className="mt-16 scroll-mt-20">
            <Suspense fallback={<Skeleton className="h-64" />}>
              <CommentSection
                workId={work.id}
                chapterId={chapter.id}
                authorId={work.author.id}
                path={path}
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
        <VisualChapter
          // Adresler istek anında, kısa ömürlü imzayla verilir.
          pages={signPages(chapter.pages)}
          initialSettings={initialSettings}
          workType={work.type}
        />
      ) : (
        <p className="px-5 text-muted-foreground sm:px-6">{t.noPages}</p>
      )}
    </Reader>
  );
}
