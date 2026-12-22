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
import { CHAPTER_PRICE_MAX } from "@/lib/chapter-lock";
import {
  formatDateTime,
  fromDateTimeInput,
  toDateTimeInput,
} from "@/lib/format-date";
import { chapterLockSchema } from "@/lib/validators/chapter";
import tr from "@/messages/tr.json";

const t = tr.chapter.lock;

/** Stüdyoda bölümün kilit durumu tek satırda. */
export function lockSummary(
  unlockAt: Date | null,
  unlockPrice: number | null,
): string | null {
  const price = String(unlockPrice);
  if (unlockAt) {
    const date = formatDateTime(unlockAt);
    return unlockPrice
      ? t.lockedPrice.replace("{price}", price).replace("{date}", date)
      : t.locked.replace("{date}", date);
  }
  return unlockPrice ? t.lockedPaid.replace("{price}", price) : null;
}

/**
 * Kilit ve erken erişim: bölüm yayında görünür, tarihe dek okunamaz; fiyat
 * verilmişse okur jetonla erken açar. Yalnızca fiyat: kalıcı ücretli bölüm.
 */
export function LockDialog({
  chapterId,
  unlockAt,
  unlockPrice,
}: {
  chapterId: string;
  unlockAt: Date | null;
  unlockPrice: number | null;
}) {
  const dateId = useId();
  const priceId = useId();
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const { pending, disabled, run } = useAction();

  function save(value: {
    unlockAt: string | null;
    unlockPrice: number | null;
  }) {
    const removing = !value.unlockAt && !value.unlockPrice;
    run(
      () => setChapterLockAction(chapterId, value),
      () => {
        setOpen(false);
        toast.success(removing ? t.removed : t.saved);
      },
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rawDate = String(form.get("unlockAt") ?? "");
    const rawPrice = String(form.get("unlockPrice") ?? "").trim();
    const value = {
      unlockAt: rawDate ? (fromDateTimeInput(rawDate) ?? "") : null,
      unlockPrice: rawPrice ? Number(rawPrice) : null,
    };
    if (!value.unlockAt && value.unlockPrice === null) {
      setDateError(t.empty);
      setPriceError(null);
      return;
    }
    const dateOk = chapterLockSchema.shape.unlockAt.safeParse(
      value.unlockAt,
    ).success;
    const priceOk = chapterLockSchema.shape.unlockPrice.safeParse(
      value.unlockPrice,
    ).success;
    setDateError(dateOk ? null : tr.chapter.validation.unlockAt);
    setPriceError(priceOk ? null : tr.chapter.validation.unlockPrice);
    if (dateOk && priceOk) save(value);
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
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={dateId}>{t.date}</Label>
            <Input
              id={dateId}
              name="unlockAt"
              type="datetime-local"
              defaultValue={unlockAt ? toDateTimeInput(unlockAt) : ""}
              aria-invalid={dateError ? true : undefined}
            />
            <FormError message={dateError} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={priceId}>{t.price}</Label>
            <Input
              id={priceId}
              name="unlockPrice"
              type="number"
              inputMode="numeric"
              min={1}
              max={CHAPTER_PRICE_MAX}
              step={1}
              defaultValue={unlockPrice ?? ""}
              aria-describedby={hintId}
              aria-invalid={priceError ? true : undefined}
            />
            <p id={hintId} className="text-sm text-muted-foreground">
              {t.priceHint}
            </p>
            <FormError message={priceError} />
          </div>
          <Button type="submit" disabled={disabled}>
            {pending ? tr.auth.working : t.set}
          </Button>
        </form>
        {(unlockAt || unlockPrice) && (
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={() => save({ unlockAt: null, unlockPrice: null })}
          >
            {t.remove}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
