"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { reviewPayoutAction } from "@/app/admin/odemeler/actions";
import { FormError, FormField } from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { payoutPaySchema, payoutRejectSchema } from "@/lib/validators/payouts";
import tr from "@/messages/tr.json";

const t = tr.payouts.admin;

/** Açık talep için onay, ödendi ve ret. Para platform dışında gönderilir. */
export function PayoutReview({
  id,
  status,
}: {
  id: string;
  status: "PENDING" | "APPROVED";
}) {
  const router = useRouter();
  const done = (message: string) => () => {
    toast.success(message);
    router.refresh();
  };
  const approve = useAction();
  const pay = useForm(
    payoutPaySchema,
    (values) => reviewPayoutAction({ id, action: "PAY", ...values }),
    done(t.paid),
  );
  const reject = useForm(
    payoutRejectSchema,
    (values) => reviewPayoutAction({ id, action: "REJECT", ...values }),
    done(t.rejected),
  );

  return (
    <div className="grid gap-4">
      {status === "PENDING" && (
        <Button
          variant="outline"
          disabled={approve.disabled}
          className="justify-self-start"
          onClick={() =>
            approve.run(
              () => reviewPayoutAction({ id, action: "APPROVE" }),
              done(t.approved),
            )
          }
        >
          {t.approve}
        </Button>
      )}
      <form onSubmit={pay.onSubmit} noValidate className="grid max-w-md gap-3">
        <FormField
          name="reference"
          label={t.reference}
          hint={t.referenceHint}
          error={pay.errors.reference}
        />
        <FormError message={pay.formError} />
        <Button
          type="submit"
          disabled={pay.disabled}
          className="justify-self-start"
        >
          {t.markPaid}
        </Button>
      </form>
      <form
        onSubmit={reject.onSubmit}
        noValidate
        className="grid max-w-md gap-3"
      >
        <FormField
          name="reason"
          label={t.reason}
          error={reject.errors.reason}
        />
        <FormError message={reject.formError} />
        <Button
          type="submit"
          variant="destructive"
          disabled={reject.disabled}
          className="justify-self-start"
        >
          {t.reject}
        </Button>
      </form>
    </div>
  );
}
