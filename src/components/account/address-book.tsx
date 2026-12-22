"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  createAddressAction,
  deleteAddressAction,
  setDefaultAddressAction,
  updateAddressAction,
} from "@/app/hesap/address-actions";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import {
  CheckboxField,
  FormError,
  FormField,
} from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ADDRESS_LIMIT, addressSchema } from "@/lib/validators/address";
import tr from "@/messages/tr.json";
import type { AddressView } from "@/server/addresses";

const t = tr.addresses;

function AddressForm({
  address,
  onDone,
}: {
  address?: AddressView;
  onDone: () => void;
}) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    addressSchema,
    (values) =>
      address
        ? updateAddressAction(address.id, values)
        : createAddressAction(values),
    () => {
      toast.success(address ? t.saved : t.added);
      onDone();
      router.refresh();
    },
  );
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={address ? `${t.edit}: ${address.label}` : t.new}
      className="grid gap-4 sm:grid-cols-2"
    >
      <FormField
        name="label"
        label={t.label}
        hint={t.labelHint}
        maxLength={40}
        defaultValue={address?.label}
        error={errors.label}
      />
      <FormField
        name="fullName"
        label={t.fullName}
        autoComplete="name"
        maxLength={100}
        defaultValue={address?.fullName}
        error={errors.fullName}
      />
      <FormField
        name="phone"
        label={t.phone}
        hint={t.phoneHint}
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        maxLength={20}
        defaultValue={address?.phone}
        error={errors.phone}
      />
      <FormField
        name="city"
        label={t.city}
        autoComplete="address-level1"
        maxLength={60}
        defaultValue={address?.city}
        error={errors.city}
      />
      <FormField
        name="district"
        label={t.district}
        autoComplete="address-level2"
        maxLength={60}
        defaultValue={address?.district}
        error={errors.district}
      />
      <FormField
        name="postalCode"
        label={t.postalCode}
        autoComplete="postal-code"
        inputMode="numeric"
        maxLength={5}
        defaultValue={address?.postalCode ?? ""}
        error={errors.postalCode}
      />
      <div className="sm:col-span-2">
        <FormField
          name="line"
          label={t.line}
          hint={t.lineHint}
          autoComplete="street-address"
          maxLength={300}
          defaultValue={address?.line}
          error={errors.line}
        />
      </div>
      {address?.isDefault ? null : (
        <div className="sm:col-span-2">
          <CheckboxField name="isDefault" label={t.isDefault} />
        </div>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <FormError message={formError} />
        <Button type="submit" disabled={disabled}>
          {pending ? tr.auth.working : address ? t.save : t.add}
        </Button>
        {address ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            {t.cancel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function AddressCard({ address }: { address: AddressView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const makeDefault = useAction();

  if (editing) {
    return (
      <li className="rounded-lg border border-border p-5">
        <AddressForm address={address} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="grid gap-3 rounded-lg border border-border p-5">
      <p className="flex flex-wrap items-center gap-2 font-medium">
        {address.label}
        {address.isDefault ? <Badge>{t.default}</Badge> : null}
      </p>
      <address className="text-sm leading-relaxed not-italic">
        {address.fullName}
        <br />
        {address.line}
        <br />
        {address.district} / {address.city}
        {address.postalCode ? ` ${address.postalCode}` : ""}
        <br />
        {address.phone}
      </address>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          {t.edit}
        </Button>
        {address.isDefault ? null : (
          <Button
            variant="outline"
            size="sm"
            disabled={makeDefault.disabled}
            onClick={() =>
              makeDefault.run(
                () => setDefaultAddressAction(address.id),
                () => {
                  toast.success(t.defaultSet);
                  router.refresh();
                },
              )
            }
          >
            {t.makeDefault}
          </Button>
        )}
        <ConfirmDelete
          trigger={
            <Button variant="ghost" size="sm">
              {t.delete}
            </Button>
          }
          title={t.deleteTitle}
          text={t.deleteText.replace("{label}", () => address.label)}
          confirm={t.delete}
          action={() => deleteAddressAction(address.id)}
          onDeleted={() => {
            toast.success(t.deleted);
            router.refresh();
          }}
        />
      </div>
    </li>
  );
}

export function AddressBook({ addresses }: { addresses: AddressView[] }) {
  const [formKey, setFormKey] = useState(0);
  return (
    <div className="grid gap-10">
      {addresses.length === 0 ? (
        <p className="text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="grid gap-4">
          {addresses.map((address) => (
            <AddressCard
              key={`${address.id}-${address.isDefault}`}
              address={address}
            />
          ))}
        </ul>
      )}
      <section aria-labelledby="new-address" className="grid gap-4">
        <h3 id="new-address" className="text-lg font-semibold">
          {t.new}
        </h3>
        {addresses.length >= ADDRESS_LIMIT ? (
          <p className="text-muted-foreground">{t.limit}</p>
        ) : (
          <AddressForm key={formKey} onDone={() => setFormKey((k) => k + 1)} />
        )}
      </section>
    </div>
  );
}
