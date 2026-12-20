"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteAccountAction } from "@/app/hesap/actions";
import {
  CheckboxField,
  FormError,
  FormField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { deleteAccountSchema } from "@/lib/validators/account";
import tr from "@/messages/tr.json";

const t = tr.account.data;

export function DeleteAccountForm() {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    deleteAccountSchema,
    deleteAccountAction,
    () => {
      toast.success(t.deleted);
      router.replace("/");
      router.refresh();
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="password"
        type="password"
        label={t.password}
        autoComplete="current-password"
        error={errors.password}
      />
      <CheckboxField name="confirm" label={t.confirm} error={errors.confirm} />
      <FormError message={formError} />
      <Button
        type="submit"
        variant="destructive"
        disabled={disabled}
        className="justify-self-start"
      >
        {pending ? tr.auth.working : t.delete}
      </Button>
    </form>
  );
}
