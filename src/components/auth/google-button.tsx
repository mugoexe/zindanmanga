"use client";

import { useState } from "react";
import { FormError } from "@/components/auth/form-field";
import { authErrorMessage } from "@/components/auth/auth-error";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import tr from "@/messages/tr.json";

export function GoogleButton() {
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/giris",
    });
    if (result.error) setError(authErrorMessage(result.error));
  }

  return (
    <div className="grid gap-4">
      <Button type="button" variant="outline" onClick={signIn}>
        {tr.auth.google}
      </Button>
      <FormError message={error} />
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {tr.auth.or}
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
