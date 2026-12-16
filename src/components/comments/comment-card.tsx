"use client";

import { HeartIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState } from "react";
import { toast } from "sonner";
import {
  addCommentAction,
  deleteCommentAction,
  editCommentAction,
  likeCommentAction,
} from "@/app/yorumlar/actions";
import { Avatar } from "@/components/account/avatar";
import { CommentForm } from "@/components/comments/comment-form";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import { useAction } from "@/components/forms/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";
import type { CommentView } from "@/server/comments";

const t = tr.comments;

type LiveComment = Extract<CommentView, { isGone: false }>;

function Body({ body, isSpoiler }: { body: string; isSpoiler: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      {isSpoiler && (
        <Button
          variant="outline"
          size="sm"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mt-2"
        >
          {isOpen ? t.hideSpoiler : t.showSpoiler}
        </Button>
      )}
      {(!isSpoiler || isOpen) && (
        <p dir="auto" className="mt-2 wrap-anywhere whitespace-pre-line">
          {body}
        </p>
      )}
    </>
  );
}

function LikeButton({
  comment,
  signIn,
}: {
  comment: LiveComment;
  signIn: string | null;
}) {
  const { id, likes, isLiked, isMine } = comment;
  const { run } = useAction();
  const [view, setView] = useOptimistic({ likes, isLiked });
  const content = (
    <>
      <HeartIcon className={view.isLiked ? "fill-current" : undefined} />
      <span className="sr-only">{t.like}, </span>
      <span aria-hidden>{view.likes}</span>
      <span className="sr-only">
        {t.likes.replace("{count}", String(view.likes))}
      </span>
    </>
  );
  if (signIn) {
    return (
      <ButtonLink href={signIn} variant="ghost" size="sm">
        {content}
      </ButtonLink>
    );
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={view.isLiked}
      disabled={isMine}
      className={view.isLiked ? "text-primary" : undefined}
      onClick={() =>
        run(() => {
          const next = !view.isLiked;
          setView({ isLiked: next, likes: view.likes + (next ? 1 : -1) });
          return likeCommentAction(id, next);
        })
      }
    >
      {content}
    </Button>
  );
}

export function CommentCard({
  comment,
  canReply,
  signIn,
}: {
  comment: CommentView;
  canReply: boolean;
  /** Misafirin gideceği giriş adresi. Üyede null. */
  signIn: string | null;
}) {
  const [open, setOpen] = useState<"reply" | "edit" | null>(null);
  if (comment.isGone) {
    return <p className="text-muted-foreground italic">{t.gone}</p>;
  }

  const { id, name, username, image, body, isSpoiler, isMine } = comment;
  const toggle = (form: "reply" | "edit") =>
    setOpen(open === form ? null : form);
  const close = () => setOpen(null);

  return (
    <article id={`yorum-${id}`} aria-label={name} className="flex gap-3">
      <Avatar name={name} image={image} className="size-9 text-base" />
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Link
            href={`/yazar/${username}`}
            className="rounded-sm font-semibold wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {name}
          </Link>
          {comment.isWorkAuthor && (
            <Badge variant="secondary">{t.author}</Badge>
          )}
          <span className="text-muted-foreground">
            {comment.date}
            {comment.isEdited && `, ${t.edited}`}
          </span>
        </header>
        {open === "edit" ? (
          <div className="mt-3">
            <CommentForm
              label={t.editLabel}
              submit={t.save}
              defaultValues={{ body, isSpoiler }}
              send={(values) => editCommentAction(id, values)}
              onSuccess={() => {
                close();
                toast.success(t.saved);
              }}
              onCancel={close}
            />
          </div>
        ) : (
          <Body body={body} isSpoiler={isSpoiler} />
        )}
        <div className="mt-1 -ml-2.5 flex flex-wrap items-center">
          <LikeButton comment={comment} signIn={signIn} />
          {canReply && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={open === "reply"}
              onClick={() => toggle("reply")}
            >
              {t.reply}
            </Button>
          )}
          {isMine && (
            <>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={open === "edit"}
                onClick={() => toggle("edit")}
              >
                {t.edit}
              </Button>
              <ConfirmDelete
                trigger={
                  <Button variant="ghost" size="sm">
                    {t.delete}
                  </Button>
                }
                title={t.confirmTitle}
                text={t.confirmText}
                confirm={t.delete}
                action={() => deleteCommentAction(id)}
                onDeleted={() => toast(t.deleted)}
              />
            </>
          )}
        </div>
        {open === "reply" && (
          <div className="mt-3">
            <CommentForm
              label={t.replyLabel}
              submit={t.sendReply}
              send={(values) =>
                addCommentAction({ kind: "comment", id }, values)
              }
              onSuccess={() => {
                close();
                toast.success(t.replySent);
              }}
              onCancel={close}
            />
          </div>
        )}
      </div>
    </article>
  );
}
