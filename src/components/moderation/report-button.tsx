"use client";

import { FlagIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { reportAction } from "@/app/moderasyon/actions";
import { FormError, TextareaField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ReportReason } from "@/generated/prisma/enums";
import { reportSchema, type Target } from "@/lib/validators/moderation";
import tr from "@/messages/tr.json";

const t = tr.report;

function ReportForm({
  target,
  onDone,
}: {
  target: Target;
  onDone: () => void;
}) {
  const errorId = useId();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    reportSchema,
    (values) => reportAction(target, values),
    () => {
      toast.success(t.sent);
      onDone();
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <fieldset aria-describedby={errors.reason ? errorId : undefined}>
        <legend className="text-sm font-medium">{t.reason}</legend>
        <div className="mt-2 grid gap-1">
          {Object.values(ReportReason)
            .filter((reason) => reason !== ReportReason.FILTER)
            .map((reason) => (
              <label
                key={reason}
                className="flex min-h-9 items-center gap-3 rounded-md px-2 text-sm has-checked:bg-muted"
              >
                <input
                  type="radio"
                  name="reason"
                  value={reason}
                  className="size-4 accent-primary"
                />
                {t.reasons[reason]}
              </label>
            ))}
        </div>
        {errors.reason && (
          <p id={errorId} className="mt-2 text-sm text-destructive">
            {errors.reason}
          </p>
        )}
      </fieldset>
      <TextareaField
        name="details"
        label={t.details}
        hint={t.detailsHint}
        error={errors.details}
        rows={3}
        className="max-h-60"
      />
      <FormError message={formError} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          {t.cancel}
        </DialogClose>
        <Button type="submit" disabled={disabled}>
          {pending ? tr.auth.working : t.send}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Misafirde girişe götüren bağlantıdır. Sahibine hiç gösterilmez. */
export function ReportButton({
  target,
  signIn,
  className,
}: {
  target: Target;
  /** Misafirin gideceği giriş adresi. Üyede null. */
  signIn: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const label = (
    <>
      <FlagIcon />
      {t.button}
    </>
  );
  if (signIn) {
    return (
      <ButtonLink
        href={signIn}
        variant="ghost"
        size="sm"
        className={className}
        aria-label={t.signIn}
      >
        {label}
      </ButtonLink>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" size="sm" className={className} />}
      >
        {label}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>
            {t.lead}{" "}
            <a
              href="/kurallar"
              target="_blank"
              className="underline underline-offset-4"
            >
              {t.rules}
            </a>
          </DialogDescription>
        </DialogHeader>
        <ReportForm target={target} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
