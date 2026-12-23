import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { z } from "zod";
import { CommentSection } from "@/components/comments/comment-section";
import { EditorPickControl } from "@/components/home/editor-pick-control";
import { ReportControl } from "@/components/moderation/report-control";
import { FollowControl } from "@/components/follow/follow-control";
import { LibraryControl } from "@/components/library/library-control";
import { ListControl } from "@/components/lists/list-control";
import { RatingSection } from "@/components/rating/rating-section";
import { RatingSummary } from "@/components/rating/rating-summary";
import { WorkProducts } from "@/components/shop/work-products";
import { TipSection } from "@/components/tips/tip-section";
import { PromoSlot } from "@/components/promos/promo-slot";
import { Skeleton } from "@/components/ui/skeleton";
import { AgeGate } from "@/components/work/age-gate";
import { AuthorBox } from "@/components/work/author-box";
import { GuestReadButtons } from "@/components/work/guest-read-buttons";
import { PublicChapterList } from "@/components/work/public-chapter-list";
import {
  ReadButtons,
  type ReadButtonsProps,
} from "@/components/work/read-buttons";
import { WorkCover } from "@/components/work/work-cover";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/lib/env";
import { workJsonLd } from "@/lib/structured-data";
import { listPublicChapters } from "@/server/public-works";
import { getContinueChapter, openWork } from "@/server/reading";

type Props = PageProps<"/eser/[slug]">;

const t = tr.workPage;

// Veri önbellekten gelir, adres ve sıralama isteğe göre değişir. Olmayan eserde
// durum kodu 200 kalır, sayfa noindex ile gelir (bkz. yazar sayfası).
export const instant = false;

async function loadWork({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 140) notFound();
  return { slug, ...((await openWork(slug)) ?? notFound()) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { work, canSeeAdult } = await loadWork(props);
  if (!work) return { title: tr.ageGate.title, robots: { index: false } };

  const path = `/eser/${work.slug}`;
  const description =
    work.synopsis.replace(/\s+/g, " ").slice(0, 200) ||
    t.fallbackDescription
      .replace("{author}", () => work.author.name)
      .replace("{genre}", work.genre.name);
  return {
    title: work.title,
    description,
    alternates: { canonical: path },
    ...(canSeeAdult && { robots: { index: false } }),
    openGraph: {
      type: "book",
      siteName: tr.site.name,
      locale: "tr_TR",
      title: work.title,
      description,
      url: path,
      ...(work.coverKey && {
        images: [
          {
            url: `/api/covers/${work.coverKey}`,
            type: "image/webp",
            width: 800,
            height: 1200,
            alt: work.title,
          },
        ],
      }),
    },
    twitter: { card: "summary" },
  };
}

async function ContinueButtons(props: ReadButtonsProps) {
  const user = await getCurrentUser();
  if (!user) return <GuestReadButtons {...props} />;
  const current = await getContinueChapter(user.id, props.slug);
  return <ReadButtons {...props} current={current} />;
}

const searchSchema = z.object({
  sira: z.enum(["yeni"]).optional().catch(undefined),
  sonra: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .optional()
    .catch(undefined),
});

export default async function WorkPage(props: Props) {
  const { work, gate, slug } = await loadWork(props);
  if (!work) return <AgeGate step={gate} slug={slug} />;

  const { sira, sonra } = searchSchema.parse(await props.searchParams);
  const newestFirst = sira === "yeni";
  const chapters = await listPublicChapters(work.slug, newestFirst, sonra);
  // Kilit rozeti istek anının saatine bakar, ön çizime girmez.
  await io();
  const { author, first, latest } = work;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      {/* +18 eser arama motoruna tanıtılmaz (noindex, site haritasında yok). */}
      {work.ageRating !== "AGE_18" && (
        <JsonLd data={workJsonLd(env.AUTH_URL, work)} />
      )}
      <header className="grid gap-8 sm:grid-cols-[12rem_1fr] lg:grid-cols-[17rem_1fr] lg:gap-12">
        <WorkCover
          title={work.title}
          coverKey={work.coverKey}
          sizes="(min-width: 1024px) 272px, 192px"
          preload
          className="w-40 sm:w-full"
        />
        <div className="min-w-0">
          <h1 className="text-4xl leading-tight font-bold tracking-tight text-balance wrap-break-word lg:text-5xl">
            {work.title}
          </h1>
          <p className="mt-3 text-lg">
            <Link
              href={`/yazar/${author.username}`}
              className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {author.name}
            </Link>
          </p>
          <p className="mt-2 text-muted-foreground">
            <Link
              href={`/kesfet?tur=${work.genre.slug}`}
              className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {work.genre.name}
            </Link>
            , {tr.work.stage[work.stage].toLocaleLowerCase("tr")},{" "}
            {tr.work.chapterCount.replace("{count}", String(work.chapterCount))}
            , {tr.work.ageRating[work.ageRating].toLocaleLowerCase("tr")}
          </p>
          <RatingSummary workId={work.id} />
          <div className="mt-6 flex flex-wrap gap-3">
            {first && latest && (
              <Suspense
                fallback={
                  <ReadButtons slug={work.slug} first={first} latest={latest} />
                }
              >
                <ContinueButtons
                  slug={work.slug}
                  first={first}
                  latest={latest}
                />
              </Suspense>
            )}
            <Suspense fallback={<Skeleton className="h-12 w-48" />}>
              <LibraryControl workId={work.id} slug={work.slug} />
            </Suspense>
            <Suspense fallback={null}>
              <ListControl workId={work.id} />
            </Suspense>
            <Suspense fallback={<Skeleton className="h-12 w-32" />}>
              <FollowControl
                target={{ kind: "work", id: work.id }}
                ownerId={author.id}
                path={`/eser/${work.slug}`}
              />
            </Suspense>
            <Suspense>
              <EditorPickControl workId={work.id} ageRating={work.ageRating} />
            </Suspense>
          </div>
          {work.synopsis && (
            <p className="mt-8 max-w-prose text-lg leading-relaxed wrap-break-word whitespace-pre-line">
              {work.synopsis}
            </p>
          )}
          {work.warnings.length > 0 && (
            <p className="mt-6 max-w-prose">
              <span className="font-semibold">{t.warnings}</span>{" "}
              {work.warnings
                .map((warning) => tr.work.warning[warning])
                .join(", ")}
            </p>
          )}
          <p className="mt-6 -ml-2.5 flex flex-wrap items-center gap-x-2">
            <ReportControl
              target={{ type: "WORK", id: work.id }}
              ownerId={author.id}
              path={`/eser/${work.slug}`}
            />
            <Link
              href={`/telif?adres=${encodeURIComponent(`/eser/${work.slug}`)}`}
              className="rounded-sm px-2.5 text-[0.8rem] text-muted-foreground underline-offset-4 hover:underline"
            >
              {tr.copyright.pageLink}
            </Link>
          </p>
          {work.tags.length > 0 && (
            <ul aria-label={t.tags} className="mt-6 flex flex-wrap gap-2">
              {work.tags.map(({ slug, name }) => (
                <li key={slug}>
                  <Badge
                    variant="secondary"
                    render={<Link href={`/kesfet?etiket=${slug}`} />}
                  >
                    {name}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>
      <div className="mt-14 grid items-start gap-12 lg:grid-cols-[1fr_20rem]">
        <PublicChapterList
          slug={work.slug}
          chapters={chapters.items}
          next={chapters.next}
          newestFirst={newestFirst}
          isFirstPage={!sonra}
        />
        <AuthorBox
          name={author.name}
          username={author.username ?? ""}
          image={author.image}
          bio={author.profile?.bio}
        />
      </div>
      {/* Yazar onaylı ürün yoksa hiçbir şey çizmez; yeri de tutulmaz. */}
      <Suspense>
        <div className="mt-16 empty:hidden">
          <WorkProducts workId={work.id} />
        </div>
      </Suspense>
      <Suspense>
        <div className="mt-16 max-w-3xl empty:hidden">
          <PromoSlot
            placement="WORK_PAGE"
            seed={work.id}
            ageRating={work.ageRating}
          />
        </div>
      </Suspense>
      <div className="mt-16 grid max-w-3xl gap-16">
        <Suspense fallback={<Skeleton className="h-48" />}>
          <TipSection
            workId={work.id}
            authorId={author.id}
            authorName={author.name}
            path={`/eser/${work.slug}`}
          />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <RatingSection
            workId={work.id}
            authorId={author.id}
            path={`/eser/${work.slug}`}
            searchParams={props.searchParams}
          />
        </Suspense>
        {/* Çapa beklemenin dışında durur ki bağlantı hemen yerini bulsun. */}
        <div id="yorumlar" className="scroll-mt-20">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <CommentSection
              workId={work.id}
              chapterId={null}
              authorId={author.id}
              path={`/eser/${work.slug}`}
              searchParams={props.searchParams}
            />
          </Suspense>
        </div>
      </div>
    </article>
  );
}
