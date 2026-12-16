"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import tr from "@/messages/tr.json";

interface FormFieldProps extends React.ComponentProps<typeof Input> {
  name: string;
  label: string;
  hint?: string;
  error?: string;
}

export function FormField({
  name,
  label,
  hint,
  error,
  type,
  ...props
}: FormFieldProps) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  const message = error ?? hint;

  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <div className="relative">
        <Input
          id={name}
          name={name}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? `${name}-aciklama` : undefined}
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
      {message && (
        <p
          id={`${name}-aciklama`}
          className={
            error ? "text-sm text-destructive" : "text-sm text-muted-foreground"
          }
        >
          {message}
        </p>
      )}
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
