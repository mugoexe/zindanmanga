"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { requestPayoutAction } from "@/app/studyo/kazanc/actions";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { PAYOUT_MIN } from "@/lib/tips";
import { payoutRequestSchema } from "@/lib/validators/payouts";
import tr from "@/messages/tr.json";

const t = tr.payouts;

export function PayoutRequest({ available }: { available: number }) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    payoutRequestSchema,
    requestPayoutAction,
    () => {
      toast.success(t.requested);
      router.refresh();
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="mt-4 grid max-w-sm gap-4">
      <FormField
        name="amount"
        label={t.amount}
        hint={t.amountHint
          .replace("{min}", String(PAYOUT_MIN))
          .replace("{max}", String(available))}
        error={errors.amount}
        type="number"
        inputMode="numeric"
        min={PAYOUT_MIN}
        max={available}
        step={1}
        defaultValue={available}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.request}
      </Button>
    </form>
  );
}
