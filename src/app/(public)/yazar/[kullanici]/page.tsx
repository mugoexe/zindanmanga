import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { z } from "zod";
import { Avatar } from "@/components/account/avatar";
import { ReportControl } from "@/components/moderation/report-control";
import { FollowControl } from "@/components/follow/follow-control";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCard, WorkGrid } from "@/components/work/work-grid";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { getActivity } from "@/server/activity";
import { countFollowers } from "@/server/follows";
import { getPublicProfile } from "@/server/profile";
import { listAuthorWorks } from "@/server/public-works";
import { listPublicLists } from "@/server/reading-lists";

type Props = PageProps<"/yazar/[kullanici]">;

// Olmayan profilde "bulunamadı" sayfası noindex ile gelir. Durum kodu 200 kalır:
// Cache Components yanıtı, sorgudan önce başlatır.
export const instant = false;

const joinedFormat = new Intl.DateTimeFormat("tr-TR", {
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

async function loadProfile({ params }: Pick<Props, "params">) {
  const { kullanici } = await params;
  if (!/^[A-Za-z0-9_]{3,20}$/.test(kullanici)) notFound();
  const username = kullanici.toLowerCase();
  if (username !== kullanici) permanentRedirect(`/yazar/${username}`);
  return (await getPublicProfile(username)) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const user = await loadProfile(props);
  return {
    title: `${user.name} (@${user.username})`,
    description: user.profile?.bio?.slice(0, 160),
    alternates: { canonical: `/yazar/${user.username}` },
  };
}

export default async function ProfilePage(props: Props) {
  const user = await loadProfile(props);
  const viewer = await getCurrentUser();
  const links = user.profile?.links ?? [];
  const cursor = z.uuid().safeParse((await props.searchParams).imlec).data;
  // 18 yaş ve üstü eser, yaşını onaylamayana listede de görünmez.
  const followers = await countFollowers(user.id);
  const { items, nextCursor } = await listAuthorWorks(
    user.id,
    Boolean(viewer?.adultConfirmedAt),
    cursor,
  );
  // Etkinlik yalnızca kişi profil ayarında açtıysa okunur.
  const activity = user.profile?.showActivity
    ? await getActivity(user.id, new Date())
    : null;
  const lists = await listPublicLists(user.id);

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <header className="flex flex-wrap items-center gap-6">
        <Avatar name={user.name} image={user.image} />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-4xl leading-tight font-bold tracking-tight break-words">
            {user.name}
          </h1>
          {user.premium && (
            <Badge variant="secondary" className="mt-2">
              {tr.premium.badge}
            </Badge>
          )}
          <p className="mt-1 text-muted-foreground">
            @{user.username} ·{" "}
            {tr.profile.joined.replace("{date}", () =>
              joinedFormat.format(user.createdAt),
            )}
          </p>
          {followers > 0 && (
            <p className="mt-1 text-muted-foreground">
              {tr.follow.count.replace(
                "{count}",
                followers.toLocaleString("tr-TR"),
              )}
            </p>
          )}
        </div>
        {viewer?.id === user.id && (
          <ButtonLink href="/hesap" variant="outline">
            {tr.profile.edit}
          </ButtonLink>
        )}
        <FollowControl
          target={{ kind: "author", id: user.id }}
          ownerId={user.id}
          path={`/yazar/${user.username}`}
        />
        <ReportControl
          target={{ type: "USER", id: user.id }}
          ownerId={user.id}
          path={`/yazar/${user.username}`}
        />
      </header>
      <p className="mt-8 max-w-prose text-lg break-words whitespace-pre-line">
        {user.profile?.bio ?? (
          <span className="text-muted-foreground">{tr.profile.noBio}</span>
        )}
      </p>
      {links.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">{tr.profile.links}</h2>
          <ul className="mt-2 grid gap-1">
            {links.map((link) => (
              <li key={link} className="truncate">
                <a
                  href={link}
                  rel="nofollow ugc noopener noreferrer"
                  target="_blank"
                  className="text-primary underline underline-offset-4"
                >
                  {link.replace(/^https:\/\/|\/$/g, "")}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {activity && (
        <section className="mt-12" aria-labelledby="etkinlik">
          <h2 id="etkinlik" className="text-2xl font-semibold tracking-tight">
            {tr.activity.title}
          </h2>
          <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-4">
            {(
              [
                [tr.activity.streak, activity.current],
                [tr.activity.longest, activity.longest],
                [tr.activity.thisMonth, activity.thisMonth],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {tr.activity.streakValue.replace(
                    "{count}",
                    value.toLocaleString("tr-TR"),
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-6 font-semibold">{tr.activity.badges}</h3>
          {activity.badges.length === 0 ? (
            <p className="mt-2 text-muted-foreground">{tr.activity.noBadges}</p>
          ) : (
            <ul className="mt-3 flex flex-wrap gap-2">
              {activity.badges.map((badge) => (
                <li key={badge}>
                  <Badge variant="outline">{tr.activity.badge[badge]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {lists.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-semibold tracking-tight">
            {tr.lists.profileTitle}
          </h2>
          <ul className="mt-4 grid gap-3">
            {lists.map((list) => (
              <li key={list.id}>
                <Link
                  href={`/liste/${list.id}`}
                  className="block rounded-lg border border-border p-4 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="font-semibold break-words">
                    {list.title}
                  </span>
                  <span className="ml-2 text-sm text-muted-foreground">
                    {tr.lists.count.replace(
                      "{count}",
                      list._count.items.toLocaleString("tr-TR"),
                    )}
                  </span>
                  {list.description && (
                    <span className="mt-1 line-clamp-2 block text-sm break-words text-muted-foreground">
                      {list.description}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight">
            {tr.profile.works}
          </h2>
          <WorkGrid>
            {items.map(({ id, slug, title, coverKey, genre, _count }) => (
              <WorkCard
                key={id}
                href={`/eser/${slug}`}
                title={title}
                coverKey={coverKey}
                genre={genre.name}
                chapterCount={_count.chapters}
              />
            ))}
          </WorkGrid>
          {nextCursor && (
            <ButtonLink
              href={`/yazar/${user.username}?imlec=${nextCursor}`}
              variant="outline"
              className="mt-10"
            >
              {tr.profile.moreWorks}
            </ButtonLink>
          )}
        </section>
      )}
    </article>
  );
}
