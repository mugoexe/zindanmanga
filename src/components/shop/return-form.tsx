"use client";

import { toast } from "sonner";
import { requestReturnAction } from "@/app/hesap/siparisler/actions";
import {
  FormError,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { RETURN_REASONS, returnRequestSchema } from "@/lib/validators/returns";
import tr from "@/messages/tr.json";

const t = tr.returns;

export function ReturnForm({ orderNumber }: { orderNumber: number }) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    returnRequestSchema,
    (values) => requestReturnAction(orderNumber, values),
    () => toast.success(t.sent),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-md gap-4">
      <SelectField
        name="reason"
        label={t.reason}
        defaultValue=""
        error={errors.reason}
      >
        <option value="" disabled>
          {t.validation.reason}
        </option>
        {RETURN_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {t.reasons[reason]}
          </option>
        ))}
      </SelectField>
      <TextareaField
        name="details"
        label={t.details}
        hint={t.detailsHint}
        maxLength={1000}
        rows={3}
        error={errors.details}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.submit}
      </Button>
    </form>
  );
}
