"use client";

import { toast } from "sonner";
import { chooseUsernameAction } from "@/app/hesap/actions";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { usernameSchema } from "@/lib/validators/account";
import tr from "@/messages/tr.json";

export function UsernameForm() {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    usernameSchema,
    chooseUsernameAction,
    () => toast.success(tr.account.saved),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="username"
        label={tr.auth.username}
        hint={tr.auth.usernameHint}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.username}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : tr.account.username.submit}
      </Button>
    </form>
  );
}
