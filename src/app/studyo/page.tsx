import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCover } from "@/components/work/work-cover";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listOwnWorks } from "@/server/works";

const t = tr.studio;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function StudioPage({
  searchParams,
}: PageProps<"/studyo">) {
  const user = await requireUser("/studyo");
  const cursor = z.uuid().safeParse((await searchParams).imlec).data;
  const { items, nextCursor } = await listOwnWorks(user.id, cursor);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight">{t.works}</h1>
        {user.username && <ButtonLink href="/studyo/yeni">{t.new}</ButtonLink>}
      </div>
      {!user.username && (
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <p>{t.needUsername}</p>
          <ButtonLink href="/hesap">{t.chooseUsername}</ButtonLink>
        </div>
      )}
      {items.length === 0 && user.username && (
        <div className="mt-12 max-w-prose">
          <p className="text-xl font-semibold">{t.empty}</p>
          <p className="mt-2 text-pretty text-muted-foreground">
            {t.emptyLead}
          </p>
        </div>
      )}
      <ul className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
        {items.map(({ id, title, coverKey, status, genre, _count }) => (
          <li key={id} className="min-w-0">
            <Link
              href={`/studyo/${id}`}
              className="group block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <WorkCover
                title={title}
                coverKey={coverKey}
                sizes="(min-width: 640px) 200px, 50vw"
              />
              <span className="mt-3 line-clamp-2 font-semibold wrap-break-word underline-offset-4 group-hover:underline">
                {title}
              </span>
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">
              {genre.name},{" "}
              {tr.work.chapterCount.replace("{count}", String(_count.chapters))}
            </p>
            <Badge
              variant={status === "PUBLISHED" ? "default" : "secondary"}
              className="mt-2"
            >
              {tr.work.status[status]}
            </Badge>
          </li>
        ))}
      </ul>
      {nextCursor && (
        <ButtonLink
          href={`/studyo?imlec=${nextCursor}`}
          variant="outline"
          className="mt-10"
        >
          {t.more}
        </ButtonLink>
      )}
    </div>
  );
}
