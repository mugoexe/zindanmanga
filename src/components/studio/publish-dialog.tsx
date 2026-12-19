"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { setChapterStatusAction } from "@/app/studyo/chapter-actions";
import { FormError } from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ChapterStatus } from "@/generated/prisma/enums";
import { fromDateTimeInput, toDateTimeInput } from "@/lib/format-date";
import { chapterStatusSchema } from "@/lib/validators/chapter";
import tr from "@/messages/tr.json";

const t = tr.chapter.publish;

export function PublishDialog({
  chapterId,
  status,
  publishAt,
  flush,
}: {
  chapterId: string;
  status: ChapterStatus;
  publishAt: Date | null;
  /** Yayımlamadan önce son yazılanları kaydeder. */
  flush: () => Promise<boolean>;
}) {
  const dateId = useId();
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const { pending, disabled, run } = useAction();

  function change(input: {
    status: Exclude<ChapterStatus, "PENDING_REVIEW">;
    publishAt?: string;
  }) {
    const messages = {
      PUBLISHED: t.published,
      SCHEDULED: t.scheduled,
      DRAFT: t.unpublished,
      PENDING_REVIEW: t.pending,
    };
    run(
      async () =>
        (await flush())
          ? setChapterStatusAction(chapterId, input)
          : { error: { status: 409, code: "NOT_SAVED" }, status: undefined },
      (result) => {
        setOpen(false);
        // Yeni yazarın bölümü yayımlanmak yerine onaya gidebilir.
        toast.success(messages[result.status ?? input.status]);
      },
    );
  }

  function onSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("publishAt");
    const input = {
      status: "SCHEDULED" as const,
      publishAt: fromDateTimeInput(String(value)) ?? "",
    };
    const isValid = chapterStatusSchema.safeParse(input).success;
    setDateError(isValid ? null : tr.chapter.validation.publishAt);
    if (isValid) change(input);
  }

  if (status === "PENDING_REVIEW") {
    return (
      <div className="grid gap-2">
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          {t.pendingLead}
        </p>
        <Button
          variant="outline"
          disabled={disabled}
          className="justify-self-start"
          onClick={() => change({ status: "DRAFT" })}
        >
          {pending ? tr.auth.working : t.withdraw}
        </Button>
      </div>
    );
  }

  if (status === "PUBLISHED") {
    return (
      <Button
        variant="outline"
        disabled={disabled}
        onClick={() => change({ status: "DRAFT" })}
      >
        {pending ? tr.auth.working : t.unpublish}
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        {status === "SCHEDULED" ? t.change : t.open}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.lead}</DialogDescription>
        </DialogHeader>
        <Button
          disabled={disabled}
          onClick={() => change({ status: "PUBLISHED" })}
        >
          {t.now}
        </Button>
        <form
          onSubmit={onSchedule}
          noValidate
          className="grid gap-2 border-t border-border pt-4"
        >
          <Label htmlFor={dateId}>{t.date}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id={dateId}
              name="publishAt"
              type="datetime-local"
              defaultValue={publishAt ? toDateTimeInput(publishAt) : ""}
              aria-invalid={dateError ? true : undefined}
              className="flex-1 basis-52"
            />
            <Button type="submit" variant="outline" disabled={disabled}>
              {t.schedule}
            </Button>
          </div>
          <FormError message={dateError} />
        </form>
        {status === "SCHEDULED" && (
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={() => change({ status: "DRAFT" })}
          >
            {t.unschedule}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
