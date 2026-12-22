"use client";

import { toast } from "sonner";
import { useRef, useState, useTransition } from "react";
import {
  approveReturnAction,
  attachInvoiceAction,
  changeOrderStatusAction,
  rejectReturnAction,
  shipOrderAction,
} from "@/app/admin/siparisler/actions";
import { formErrorMessage } from "@/components/forms/form-error";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import {
  FormError,
  FormField,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import type { OrderStatus } from "@/generated/prisma/enums";
import { CARRIERS, INVOICE_MAX_BYTES, MANUAL_NEXT } from "@/lib/orders";
import { shipSchema } from "@/lib/validators/orders";
import { invoiceSchema, rejectReturnSchema } from "@/lib/validators/returns";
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
  refundable,
}: {
  orderId: string;
  status: OrderStatus;
  /** Ödemesi alınmış ve henüz iade edilmemiş. */
  refundable: boolean;
}) {
  const next = MANUAL_NEXT[status] ?? [];
  const shipped = status === "SHIPPED" || status === "DELIVERED";
  if (next.length === 0 && !refundable) {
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
        {refundable ? (
          <ConfirmDelete
            trigger={
              <Button variant="destructive">
                {shipped || status === "CANCELLED" ? t.refundShipped : t.refund}
              </Button>
            }
            title={t.refundTitle}
            text={shipped ? t.refundShippedText : t.refundText}
            confirm={
              shipped || status === "CANCELLED" ? t.refundShipped : t.refund
            }
            action={() => changeOrderStatusAction(orderId, { to: "REFUNDED" })}
            onDeleted={() => toast.success(t.refunded)}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Okurun iade talebi: onay parayı iade eder, ret gerekçesi okura gider. */
export function ReturnDecision({
  requestId,
  shipped,
}: {
  requestId: string;
  shipped: boolean;
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    rejectReturnSchema,
    (values) => rejectReturnAction(requestId, values),
    () => toast.success(t.rejected),
  );
  return (
    <div className="grid gap-4">
      <ConfirmDelete
        trigger={<Button className="justify-self-start">{t.approve}</Button>}
        title={t.refundTitle}
        text={shipped ? t.refundShippedText : t.refundText}
        confirm={t.approve}
        action={() => approveReturnAction(requestId)}
        onDeleted={() => toast.success(t.refunded)}
      />
      <form onSubmit={onSubmit} noValidate className="grid max-w-md gap-3">
        <TextareaField
          name="note"
          label={t.rejectNote}
          maxLength={500}
          rows={2}
          error={errors.note}
        />
        <FormError message={formError} />
        <Button
          type="submit"
          variant="outline"
          disabled={disabled}
          className="justify-self-start"
        >
          {pending ? tr.auth.working : t.reject}
        </Button>
      </form>
    </div>
  );
}

/** Elle kesilen faturanın PDF'i; yeniden yüklenen eskisinin yerine geçer. */
export function InvoiceForm({
  orderId,
  current,
  orderNumber,
}: {
  orderId: string;
  current: string | null;
  orderNumber: number;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [numberError, setNumberError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const number = invoiceSchema.safeParse({ number: data.get("number") });
    const file = data.get("file");
    const fileOk =
      file instanceof File &&
      file.size > 0 &&
      file.size <= INVOICE_MAX_BYTES &&
      (file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf"));
    setNumberError(
      number.success ? undefined : number.error.issues[0]?.message,
    );
    setFileError(fileOk ? undefined : tr.auth.errors.invoiceFile);
    setError(null);
    if (!number.success || !fileOk) return;
    startTransition(async () => {
      try {
        const result = await attachInvoiceAction(orderId, data);
        if (result.error) setError(formErrorMessage(result.error));
        else {
          toast.success(t.invoiceUploaded);
          form.current?.reset();
        }
      } catch {
        setError(tr.auth.errors.generic);
      }
    });
  }

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      className="grid max-w-md gap-4"
    >
      {current ? (
        <p className="text-sm">
          {t.invoiceCurrent.replace("{number}", current)}{" "}
          <a
            href={`/api/fatura/${orderNumber}`}
            className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t.invoiceDownload}
          </a>
        </p>
      ) : null}
      <FormField
        name="number"
        label={t.invoiceNumber}
        maxLength={40}
        autoComplete="off"
        defaultValue={current ?? undefined}
        error={numberError}
      />
      <FormField
        name="file"
        type="file"
        accept="application/pdf"
        label={t.invoiceFile}
        hint={t.invoiceHint}
        error={fileError}
      />
      <FormError message={error} />
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? tr.auth.working : t.invoiceUpload}
      </Button>
    </form>
  );
}
