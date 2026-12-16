import { z } from "zod";
import { CommentCard } from "@/components/comments/comment-card";
import { NewComment } from "@/components/comments/comment-form";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import {
  countComments,
  getThread,
  listComments,
  type CommentView,
} from "@/server/comments";

const t = tr.comments;

const cursor = z.uuid().optional().catch(undefined);
const searchSchema = z.object({
  /** Tek yorum ve bütün yanıtları. */
  yorum: cursor,
  /** Sayfalama: bu yorumdan eskiler, bu yanıttan yeniler. */
  onceki: cursor,
  yanit: cursor,
});

/**
 * Yorumlar. Eser sayfasında `chapterId` null'dır. Sayfa, eseri okura açtıktan
 * (yaş kapısı dahil) sonra çizilmelidir.
 */
export async function CommentSection({
  workId,
  chapterId,
  authorId,
  path,
  searchParams,
}: {
  workId: string;
  chapterId: string | null;
  authorId: string;
  path: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { yorum, onceki, yanit } = searchSchema.parse(await searchParams);
  const user = await getCurrentUser();
  const place = { workId, chapterId, authorId };
  const [count, thread] = await Promise.all([
    countComments(place),
    yorum ? getThread(place, yorum, user?.id, yanit) : null,
  ]);
  const list = thread
    ? { items: [thread], next: undefined }
    : await listComments(place, user?.id, onceki);

  const href = (query = "") => `${path}${query}#yorumlar`;
  const signIn = user ? null : signInPath(path);
  const card = (comment: CommentView, isReply: boolean) => (
    <CommentCard
      comment={comment}
      canReply={!isReply && Boolean(user?.username)}
      signIn={signIn}
    />
  );

  return (
    <section id="yorumlar" className="scroll-mt-20">
      <h2 className="text-2xl font-semibold tracking-tight">{t.title}</h2>
      {count > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">
          {t.count.replace("{count}", count.toLocaleString("tr-TR"))}
        </p>
      )}
      <div className="mt-6">
        {thread ? (
          <ButtonLink href={href()} variant="outline">
            {t.all}
          </ButtonLink>
        ) : signIn ? (
          <ButtonLink href={signIn} variant="outline">
            {t.signIn}
          </ButtonLink>
        ) : user?.username ? (
          <NewComment
            target={
              chapterId
                ? { kind: "chapter", id: chapterId }
                : { kind: "work", id: workId }
            }
            firstPage={onceki && href()}
          />
        ) : (
          <ButtonLink href="/hesap" variant="outline">
            {t.chooseUsername}
          </ButtonLink>
        )}
      </div>
      {list.items.length > 0 ? (
        <ul className="mt-10 grid gap-8">
          {list.items.map(({ comment, replies, replyCount }) => (
            <li key={comment.id}>
              {card(comment, false)}
              {(replyCount > 0 || thread) && (
                <div className="mt-4 ml-4 border-l border-border pl-4 sm:ml-12">
                  {!thread && replyCount > replies.length && (
                    <ButtonLink
                      href={href(`?yorum=${comment.id}`)}
                      variant="link"
                      className="mb-3 px-0"
                    >
                      {t.allReplies.replace("{count}", String(replyCount))}
                    </ButtonLink>
                  )}
                  <ul aria-label={t.replies} className="grid gap-5">
                    {replies.map((reply) => (
                      <li key={reply.id}>{card(reply, true)}</li>
                    ))}
                  </ul>
                  {thread?.next && (
                    <ButtonLink
                      href={href(`?yorum=${comment.id}&yanit=${thread.next}`)}
                      variant="outline"
                      className="mt-6"
                    >
                      {t.moreReplies}
                    </ButtonLink>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-muted-foreground">
          {user ? t.empty : t.emptyGuest}
        </p>
      )}
      {(onceki || list.next) && (
        <div className="mt-10 flex flex-wrap gap-2">
          {onceki && (
            <ButtonLink href={href()} variant="outline">
              {t.newest}
            </ButtonLink>
          )}
          {list.next && (
            <ButtonLink href={href(`?onceki=${list.next}`)} variant="outline">
              {t.more}
            </ButtonLink>
          )}
        </div>
      )}
    </section>
  );
}
