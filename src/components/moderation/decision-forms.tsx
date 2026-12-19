"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  appealAction,
  decideAction,
  decideAppealAction,
} from "@/app/moderasyon/actions";
import {
  FormError,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import type { ModerationKind } from "@/generated/prisma/enums";
import {
  appealDecisionSchema,
  appealSchema,
  DECISIONS,
  decisionSchema,
  MUTE_DAYS,
  type Target,
} from "@/lib/validators/moderation";
import tr from "@/messages/tr.json";

const t = tr.moderation;

export function DecisionForm({
  target,
  suggested,
  canRemove,
}: {
  target: Target;
  suggested: ModerationKind;
  canRemove: boolean;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<string>("");
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    decisionSchema,
    (values) => decideAction(target, values),
    () => {
      toast.success(t.decision.done);
      router.push("/moderasyon");
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <p className="text-sm text-muted-foreground">
        {t.case.suggest.replace(
          "{step}",
          t.steps[suggested as keyof typeof t.steps] ?? "",
        )}
      </p>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          name="kind"
          label={t.decision.kind}
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          error={errors.kind}
        >
          <option value="" disabled>
            {t.decision.kind}
          </option>
          {DECISIONS.filter((value) => canRemove || value !== "REMOVE").map(
            (value) => (
              <option key={value} value={value}>
                {t.kinds[value]}
              </option>
            ),
          )}
        </SelectField>
        {kind === "MUTE" && (
          <SelectField
            name="days"
            label={t.decision.days}
            defaultValue=""
            error={errors.days}
          >
            <option value="" disabled>
              {t.decision.days}
            </option>
            {MUTE_DAYS.map((days) => (
              <option key={days} value={days}>
                {t.decision.daysOption.replace("{count}", String(days))}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <TextareaField
        name="note"
        label={t.decision.note}
        hint={t.decision.noteHint}
        error={errors.note}
        rows={4}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.decision.send}
      </Button>
    </form>
  );
}

export function AppealDecisionForm({ appealId }: { appealId: string }) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    appealDecisionSchema,
    (values) => decideAppealAction(appealId, values),
    () => toast.success(t.appeal.done),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <SelectField
        name="decision"
        label={t.decision.title}
        defaultValue=""
        error={errors.decision}
      >
        <option value="" disabled>
          {t.decision.kind}
        </option>
        <option value="accept">{t.appeal.accept}</option>
        <option value="reject">{t.appeal.reject}</option>
      </SelectField>
      <TextareaField
        name="note"
        label={t.appeal.note}
        error={errors.note}
        rows={3}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.appeal.send}
      </Button>
    </form>
  );
}

export function AppealForm({
  actionId,
  isCounter = false,
}: {
  actionId: string;
  /** Telif kaldırmasına itiraz: karşı bildirim. */
  isCounter?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const d = tr.decisions;
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    appealSchema,
    (values) => appealAction(actionId, values),
    () => toast.success(d.sent),
  );
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        {isCounter ? d.counter : d.appeal}
      </Button>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <TextareaField
        name="text"
        label={isCounter ? d.counterLabel : d.appealLabel}
        hint={isCounter ? d.counterHint : d.appealHint}
        error={errors.text}
        rows={4}
        autoFocus
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : d.send}
      </Button>
    </form>
  );
}
