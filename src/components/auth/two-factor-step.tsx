"use client";

import { useState } from "react";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { nextPathFromLocation } from "@/lib/next-path";
import { backupCodeSchema, totpSchema } from "@/lib/validators/two-factor";
import tr from "@/messages/tr.json";

const t = tr.twoFactor;

function CodeForm({ isBackup }: { isBackup: boolean }) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    isBackup ? backupCodeSchema : totpSchema,
    async ({ code }) => {
      const { error } = isBackup
        ? await authClient.twoFactor.verifyBackupCode({ code })
        : await authClient.twoFactor.verifyTotp({ code });
      return { error: error && { status: error.status, code: error.code } };
    },
    () => location.assign(nextPathFromLocation()),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="code"
        label={isBackup ? t.backupCode : t.code}
        inputMode={isBackup ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoFocus
        error={errors.code}
      />
      <FormError message={formError} />
      <Button type="submit" size="lg" disabled={disabled}>
        {pending ? tr.auth.working : t.verifySignIn}
      </Button>
    </form>
  );
}

/** Şifre doğruysa ve hesapta iki aşamalı giriş açıksa ikinci adım. */
export function TwoFactorStep() {
  const [isBackup, setIsBackup] = useState(false);
  return (
    <div className="grid gap-4">
      <h2 className="text-xl font-semibold">{t.signInTitle}</h2>
      <p className="text-muted-foreground">{t.signInLead}</p>
      <CodeForm key={String(isBackup)} isBackup={isBackup} />
      <Button
        variant="link"
        className="justify-self-start px-0"
        onClick={() => setIsBackup(!isBackup)}
      >
        {isBackup ? t.useApp : t.useBackup}
      </Button>
    </div>
  );
}
