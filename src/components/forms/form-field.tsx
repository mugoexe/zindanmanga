"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import tr from "@/messages/tr.json";

interface FieldProps {
  name: string;
  label: string;
  hint?: string;
  error?: string;
}

function FieldMessage({ name, hint, error }: Omit<FieldProps, "label">) {
  const message = error ?? hint;
  return (
    message && (
      <p
        id={`${name}-aciklama`}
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
  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Textarea
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={(error ?? hint) ? `${name}-aciklama` : undefined}
        {...props}
      />
      <FieldMessage name={name} hint={hint} error={error} />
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
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <div className="relative">
        <Input
          id={name}
          name={name}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={(error ?? hint) ? `${name}-aciklama` : undefined}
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
      <FieldMessage name={name} hint={hint} error={error} />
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
