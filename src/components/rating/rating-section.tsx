import Link from "next/link";
import { z } from "zod";
import { Avatar } from "@/components/account/avatar";
import { ReportButton } from "@/components/moderation/report-button";
import { SpoilerText } from "@/components/comments/spoiler-text";
import { OwnRating } from "@/components/rating/rating-form";
import { formatAverage } from "@/components/rating/rating-summary";
import { Stars } from "@/components/rating/stars";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { getOwnRating, getRatingSummary, listReviews } from "@/server/ratings";
import { MIN_RATINGS } from "@/server/listings";

const t = tr.rating;

const cursorSchema = z.uuid().optional().catch(undefined);

/** Puan veremeyen kişiye nedenini söyler. Yazara hiçbir şey göstermez. */
async function RatingControl({
  workId,
  authorId,
  path,
}: {
  workId: string;
  authorId: string;
  path: string;
}) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <ButtonLink href={signInPath(path)} variant="outline">
        {t.signIn}
      </ButtonLink>
    );
  }
  if (user.id === authorId) return null;
  if (!user.username) {
    return (
      <ButtonLink href="/hesap" variant="outline">
        {t.chooseUsername}
      </ButtonLink>
    );
  }
  const { rating, canRate } = await getOwnRating(user.id, workId);
  return canRate ? (
    <OwnRating workId={workId} rating={rating} />
  ) : (
    <p className="text-muted-foreground">{t.notRead}</p>
  );
}

/** Puanlar ve incelemeler. Yaş kapısından sonra çizilmelidir. */
export async function RatingSection({
  workId,
  authorId,
  path,
  searchParams,
}: {
  workId: string;
  authorId: string;
  path: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const before = cursorSchema.parse((await searchParams).inceleme);
  const user = await getCurrentUser();
  const [{ average, count }, reviews] = await Promise.all([
    getRatingSummary(workId),
    listReviews(workId, user?.id, before),
  ]);

  return (
    <section id="puanlar" className="scroll-mt-20">
      <h2 className="text-2xl font-semibold tracking-tight">{t.title}</h2>
      {average !== null && (
        <p className="mt-4 flex items-center gap-3">
          <span aria-hidden className="text-4xl font-bold tracking-tight">
            {formatAverage(average)}
          </span>
          <span className="sr-only">
            {t.average.replace("{average}", formatAverage(average))},
          </span>
          <span className="text-muted-foreground">
            {t.count.replace("{count}", count.toLocaleString("tr-TR"))}
          </span>
        </p>
      )}
      {average === null && (
        <p className="mt-2 text-muted-foreground">
          {count === 0
            ? t.none
            : `${t.count.replace("{count}", String(count))}. ${t.few.replace("{min}", String(MIN_RATINGS))}`}
        </p>
      )}
      <div className="mt-6 empty:hidden">
        <RatingControl workId={workId} authorId={authorId} path={path} />
      </div>
      {(reviews.items.length > 0 || before) && (
        <>
          <h3 className="mt-10 text-lg font-semibold">{t.reviews}</h3>
          {reviews.items.length === 0 && (
            <p className="mt-4 text-muted-foreground">{t.noReviews}</p>
          )}
          <ul className="mt-5 grid gap-8">
            {reviews.items.map((item) => (
              <li key={item.id} className="flex gap-3">
                <Avatar
                  name={item.name}
                  image={item.image}
                  className="size-9 text-base"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <Link
                      href={`/yazar/${item.username}`}
                      className="rounded-sm font-semibold wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {item.name}
                    </Link>
                    <Stars score={item.score} />
                    <span className="text-muted-foreground">{item.date}</span>
                  </p>
                  <SpoilerText body={item.review} isSpoiler={item.isSpoiler} />
                  <ReportButton
                    target={{ type: "RATING", id: item.id }}
                    signIn={user ? null : signInPath(path)}
                    className="mt-1 -ml-2.5"
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {(before || reviews.next) && (
        <div className="mt-8 flex flex-wrap gap-2">
          {before && (
            <ButtonLink href={`${path}#puanlar`} variant="outline">
              {t.newest}
            </ButtonLink>
          )}
          {reviews.next && (
            <ButtonLink
              href={`${path}?inceleme=${reviews.next}#puanlar`}
              variant="outline"
            >
              {t.more}
            </ButtonLink>
          )}
        </div>
      )}
    </section>
  );
}
