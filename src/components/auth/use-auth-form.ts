import { useState } from "react";
import { z } from "zod";
import { authErrorMessage } from "@/components/auth/auth-error";
import tr from "@/messages/tr.json";

type Result = { error: { status: number; code?: string } | null };

/** Alanları Zod ile doğrular, sunucu hatasını Türkçe gösterir. */
export function useAuthForm<Schema extends z.ZodObject>(
  schema: Schema,
  send: (values: z.output<Schema>) => Promise<Result>,
  onSuccess: (values: z.output<Schema>) => void,
) {
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
    setFormError(null);

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setErrors(next);
      const first = form.elements.namedItem(Object.keys(next)[0] ?? "");
      if (first instanceof HTMLElement) first.focus();
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const { error } = await send(parsed.data);
      if (error) setFormError(authErrorMessage(error));
      else onSuccess(parsed.data);
    } catch {
      setFormError(tr.auth.errors.generic);
    } finally {
      setPending(false);
    }
  }

  return { errors, formError, pending, onSubmit };
}
