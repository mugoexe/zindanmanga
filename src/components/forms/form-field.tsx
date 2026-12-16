"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import tr from "@/messages/tr.json";

// Kimlikler useId ile üretilir: Next.js önceki sayfayı gizli tuttuğu için aynı
// alan adı belgede iki kez bulunabilir.

interface FieldProps {
  name: string;
  label: string;
  hint?: string;
  error?: string;
}

function FieldMessage({
  id,
  hint,
  error,
}: {
  id: string;
  hint?: string;
  error?: string;
}) {
  const message = error ?? hint;
  return (
    message && (
      <p
        id={id}
        className={
          error ? "text-sm text-destructive" : "text-sm text-muted-foreground"
        }
      >
        {message}
      </p>
    )
  );
}

export function TextareaField({
  name,
  label,
  hint,
  error,
  ...props
}: FieldProps & React.ComponentProps<typeof Textarea>) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={(error ?? hint) ? `${id}-aciklama` : undefined}
        {...props}
      />
      <FieldMessage id={`${id}-aciklama`} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({
  name,
  label,
  hint,
  error,
  ...props
}: FieldProps & React.ComponentProps<"select">) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {/* Tarayıcının kendi listesi: telefonda da klavyede de en rahatı. */}
      <select
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={(error ?? hint) ? `${id}-aciklama` : undefined}
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm"
        {...props}
      />
      <FieldMessage id={`${id}-aciklama`} hint={hint} error={error} />
    </div>
  );
}

export function CheckboxField({
  label,
  error,
  ...props
}: Omit<FieldProps, "hint"> & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label className="flex min-h-8 items-start gap-3 text-sm">
        <input
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-aciklama` : undefined}
          className="mt-0.5 size-5 shrink-0 accent-primary"
          {...props}
        />
        <span className="pt-0.5 text-pretty">{label}</span>
      </label>
      <FieldMessage id={`${id}-aciklama`} error={error} />
    </div>
  );
}

export function FormField({
  name,
  label,
  hint,
  error,
  type,
  ...props
}: FieldProps & React.ComponentProps<typeof Input>) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={(error ?? hint) ? `${id}-aciklama` : undefined}
          className={isPassword ? "pr-11" : undefined}
          {...props}
        />
        {isPassword && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-0 right-0"
            aria-label={visible ? tr.auth.hidePassword : tr.auth.showPassword}
            onClick={() => setVisible((value) => !value)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
        )}
      </div>
      <FieldMessage id={`${id}-aciklama`} hint={hint} error={error} />
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  // Alan hep durur ki ekran okuyucu sonradan gelen hatayı duyursun.
  return (
    <p role="alert" className="text-sm text-destructive empty:hidden">
      {message}
    </p>
  );
}
