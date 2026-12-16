"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { changePasswordSchema } from "@/lib/validators/account";
import tr from "@/messages/tr.json";

const t = tr.account.password;

export function PasswordForm() {
  const router = useRouter();
  const [formKey, setFormKey] = useState(0);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    changePasswordSchema,
    ({ currentPassword, password }) =>
      authClient.changePassword({
        currentPassword,
        newPassword: password,
        revokeOtherSessions: true,
      }),
    () => {
      toast.success(t.saved);
      setFormKey((key) => key + 1);
      router.refresh();
    },
  );

  return (
    <form key={formKey} onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="currentPassword"
        type="password"
        label={t.current}
        autoComplete="current-password"
        error={errors.currentPassword}
      />
      <FormField
        name="password"
        type="password"
        label={tr.auth.newPassword}
        hint={tr.auth.passwordHint}
        autoComplete="new-password"
        error={errors.password}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.submit}
      </Button>
    </form>
  );
}
