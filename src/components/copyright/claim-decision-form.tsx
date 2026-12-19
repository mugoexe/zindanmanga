"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { decideClaimAction } from "@/app/moderasyon/actions";
import {
  FormError,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { claimDecisionSchema } from "@/lib/validators/copyright";
import tr from "@/messages/tr.json";

const t = tr.copyright.queue;

export function ClaimDecisionForm({
  claimId,
  canRemove,
}: {
  claimId: string;
  canRemove: boolean;
}) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    claimDecisionSchema,
    (values) => decideClaimAction(claimId, values),
    () => {
      toast.success(t.done);
      router.push("/moderasyon/telif");
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-5">
      <SelectField
        name="decision"
        label={t.decision}
        defaultValue=""
        error={errors.decision}
      >
        <option value="" disabled>
          {t.decision}
        </option>
        {canRemove && <option value="remove">{t.remove}</option>}
        <option value="reject">{t.reject}</option>
      </SelectField>
      <TextareaField name="note" label={t.note} rows={3} error={errors.note} />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.send}
      </Button>
    </form>
  );
}
