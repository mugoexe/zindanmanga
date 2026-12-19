"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { twoFactorEnabledAction } from "@/app/hesap/actions";
import { QrCode } from "@/components/account/qr-code";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { passwordSchema, totpSchema } from "@/lib/validators/two-factor";
import tr from "@/messages/tr.json";

const t = tr.twoFactor;

/** Better Auth yanıtını formların beklediği biçime çevirir. */
async function call<T>(
  request: Promise<{
    data: T | null;
    error: { status: number; code?: string } | null;
  }>,
) {
  const { data, error } = await request;
  return {
    data,
    error: error && { status: error.status, code: error.code },
  };
}

function PasswordStep({
  submit,
  onDone,
}: {
  submit: string;
  onDone: (
    password: string,
  ) => Promise<{ error: { status: number; code?: string } | null }>;
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    passwordSchema,
    ({ password }) => onDone(password),
    () => undefined,
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-sm gap-4">
      <FormField
        name="password"
        type="password"
        label={t.password}
        autoComplete="current-password"
        error={errors.password}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : submit}
      </Button>
    </form>
  );
}

function SetupStep({
  uri,
  onVerified,
}: {
  uri: string;
  onVerified: () => void;
}) {
  const key = new URL(uri).searchParams.get("secret") ?? "";
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    totpSchema,
    ({ code }) => call(authClient.twoFactor.verifyTotp({ code })),
    onVerified,
  );
  return (
    <div className="grid gap-5">
      <p className="max-w-prose text-pretty">{t.scan}</p>
      <QrCode value={uri} label={t.qr} />
      <p className="text-sm">
        <span className="text-muted-foreground">{t.key}: </span>
        <code className="font-mono break-all select-all">{key}</code>
      </p>
      <form onSubmit={onSubmit} noValidate className="grid max-w-sm gap-4">
        <FormField
          name="code"
          label={t.code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          error={errors.code}
        />
        <FormError message={formError} />
        <Button
          type="submit"
          disabled={disabled}
          className="justify-self-start"
        >
          {pending ? tr.auth.working : t.verify}
        </Button>
      </form>
    </div>
  );
}

export function TwoFactorSection({
  isEnabled,
  isRequired,
}: {
  isEnabled: boolean;
  isRequired: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<
    | { name: "idle" | "password" }
    | { name: "setup"; uri: string; codes: string[] }
    | { name: "codes"; codes: string[] }
  >({ name: "idle" });

  if (step.name === "setup") {
    return (
      <SetupStep
        uri={step.uri}
        onVerified={() => setStep({ name: "codes", codes: step.codes })}
      />
    );
  }
  if (step.name === "codes") {
    return (
      <div className="grid gap-4">
        <h3 className="font-semibold">{t.backupTitle}</h3>
        <p className="max-w-prose text-pretty text-muted-foreground">
          {t.backupLead}
        </p>
        <ul className="grid max-w-sm grid-cols-2 gap-2 font-mono">
          {step.codes.map((code) => (
            <li key={code} className="rounded bg-muted px-2 py-1 select-all">
              {code}
            </li>
          ))}
        </ul>
        <Button
          className="justify-self-start"
          onClick={async () => {
            await twoFactorEnabledAction();
            toast.success(t.enabled);
            setStep({ name: "idle" });
            router.refresh();
          }}
        >
          {t.backupDone}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {isRequired && !isEnabled && (
        <p role="alert" className="rounded-lg bg-primary/10 p-4">
          {t.required}
        </p>
      )}
      <p>
        <Badge variant={isEnabled ? "default" : "secondary"}>
          {isEnabled ? t.on : t.off}
        </Badge>
      </p>
      {isEnabled && <p className="text-muted-foreground">{t.disableLead}</p>}
      {step.name === "password" ? (
        <PasswordStep
          submit={isEnabled ? t.disable : t.start}
          onDone={async (password) => {
            if (isEnabled) {
              const result = await call(
                authClient.twoFactor.disable({ password }),
              );
              if (!result.error) {
                toast(t.disabled);
                setStep({ name: "idle" });
                router.refresh();
              }
              return result;
            }
            const result = await call(
              authClient.twoFactor.enable({ password }),
            );
            const data = result.data;
            if (data && "totpURI" in data) {
              setStep({
                name: "setup",
                uri: data.totpURI,
                codes: data.backupCodes,
              });
            }
            return result;
          }}
        />
      ) : (
        <Button
          variant={isEnabled ? "outline" : "default"}
          className="justify-self-start"
          onClick={() => setStep({ name: "password" })}
        >
          {isEnabled ? t.disable : t.enable}
        </Button>
      )}
    </div>
  );
}
