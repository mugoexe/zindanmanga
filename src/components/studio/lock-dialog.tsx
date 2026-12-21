"use client";

import { LockIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { setChapterLockAction } from "@/app/studyo/chapter-actions";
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
import { fromDateTimeInput, toDateTimeInput } from "@/lib/format-date";
import { chapterLockSchema } from "@/lib/validators/chapter";
import tr from "@/messages/tr.json";

const t = tr.chapter.lock;

/** Zamanlı kilit: bölüm yayında görünür, seçilen ana dek okunamaz. */
export function LockDialog({
  chapterId,
  unlockAt,
}: {
  chapterId: string;
  unlockAt: Date | null;
}) {
  const dateId = useId();
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const { pending, disabled, run } = useAction();

  function save(value: string | null) {
    run(
      () => setChapterLockAction(chapterId, { unlockAt: value }),
      () => {
        setOpen(false);
        toast.success(value ? t.saved : t.removed);
      },
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get("unlockAt");
    const value = fromDateTimeInput(String(raw)) ?? "";
    const isValid = chapterLockSchema.safeParse({ unlockAt: value }).success;
    setDateError(isValid ? null : tr.chapter.validation.unlockAt);
    if (isValid) save(value);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        <LockIcon />
        {t.title}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.lead}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-2">
          <Label htmlFor={dateId}>{t.date}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id={dateId}
              name="unlockAt"
              type="datetime-local"
              defaultValue={unlockAt ? toDateTimeInput(unlockAt) : ""}
              aria-invalid={dateError ? true : undefined}
              className="flex-1 basis-52"
            />
            <Button type="submit" disabled={disabled}>
              {pending ? tr.auth.working : t.set}
            </Button>
          </div>
          <FormError message={dateError} />
        </form>
        {unlockAt && (
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={() => save(null)}
          >
            {t.remove}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
