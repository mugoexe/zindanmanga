"use client";

import { toast } from "sonner";
import {
  changeOrderStatusAction,
  shipOrderAction,
} from "@/app/admin/siparisler/actions";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import {
  FormError,
  FormField,
  SelectField,
} from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import type { OrderStatus } from "@/generated/prisma/enums";
import { CARRIERS, MANUAL_NEXT } from "@/lib/orders";
import { shipSchema } from "@/lib/validators/orders";
import tr from "@/messages/tr.json";

const t = tr.orders.admin;

function ShipForm({ orderId }: { orderId: string }) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    shipSchema,
    (values) => shipOrderAction(orderId, values),
    () => toast.success(t.shipped),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-md gap-4">
      <SelectField
        name="carrier"
        label={t.carrier}
        defaultValue=""
        error={errors.carrier}
      >
        <option value="" disabled>
          {t.validation.carrier}
        </option>
        {CARRIERS.map((carrier) => (
          <option key={carrier} value={carrier}>
            {tr.orders.carriers[carrier]}
          </option>
        ))}
      </SelectField>
      <FormField
        name="trackingNo"
        label={t.trackingNo}
        maxLength={60}
        autoComplete="off"
        error={errors.trackingNo}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.ship}
      </Button>
    </form>
  );
}

function StatusButton({
  orderId,
  to,
  label,
}: {
  orderId: string;
  to: "PREPARING" | "DELIVERED";
  label: string;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onClick={() =>
        run(
          () => changeOrderStatusAction(orderId, { to }),
          () => toast.success(t.updated),
        )
      }
    >
      {label}
    </Button>
  );
}

export function OrderActions({
  orderId,
  status,
}: {
  orderId: string;
  status: OrderStatus;
}) {
  const next = MANUAL_NEXT[status] ?? [];
  if (next.length === 0) {
    return <p className="text-sm text-muted-foreground">{t.noActions}</p>;
  }
  return (
    <div className="grid gap-6">
      {next.includes("SHIPPED") ? <ShipForm orderId={orderId} /> : null}
      <div className="flex flex-wrap gap-2">
        {next.includes("PREPARING") ? (
          <StatusButton orderId={orderId} to="PREPARING" label={t.prepare} />
        ) : null}
        {next.includes("DELIVERED") ? (
          <StatusButton orderId={orderId} to="DELIVERED" label={t.deliver} />
        ) : null}
        {next.includes("CANCELLED") ? (
          <ConfirmDelete
            trigger={<Button variant="destructive">{t.cancel}</Button>}
            title={t.cancelTitle}
            text={t.cancelText}
            confirm={t.cancel}
            action={() => changeOrderStatusAction(orderId, { to: "CANCELLED" })}
            onDeleted={() => toast.success(t.cancelled)}
          />
        ) : null}
      </div>
    </div>
  );
}
