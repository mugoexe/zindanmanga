import { useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { formErrorMessage } from "@/components/forms/form-error";
import tr from "@/messages/tr.json";

type Result = { error: { status: number; code?: string } | null };

/** Aynı adlı alanlar (işaret kutuları) dizi olur. */
function readForm(form: HTMLFormElement): Record<string, unknown> {
  const data = new FormData(form);
  return Object.fromEntries(
    [...new Set(data.keys())].map((key) => {
      const values = data.getAll(key);
      return [key, values.length > 1 ? values : values[0]];
    }),
  );
}

const noSubscription = () => () => undefined;

/** Alanları Zod ile doğrular, sunucu hatasını Türkçe gösterir. */
export function useForm<Schema extends z.ZodObject, Sent extends Result>(
  schema: Schema,
  send: (values: z.output<Schema>) => Promise<Sent>,
  onSuccess: (values: z.output<Schema>, result: Sent) => void,
) {
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Sayfanın kodu yüklenmeden gönderilen formu tarayıcı kendisi gönderir ve
  // alanları (şifre dahil) adrese yazar. O ana dek gönder düğmesi kapalı durur.
  const isReady = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const parsed = schema.safeParse(readForm(form));
    setFormError(null);

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] ??= issue.message;
      }
      setErrors(next);
      const found = form.elements.namedItem(Object.keys(next)[0] ?? "");
      // Aynı adlı seçenekler (yıldızlar gibi) liste olarak gelir.
      const first = found instanceof RadioNodeList ? found[0] : found;
      if (first instanceof HTMLElement) first.focus();
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const result = await send(parsed.data);
      if (result.error) setFormError(formErrorMessage(result.error));
      else onSuccess(parsed.data, result);
    } catch {
      setFormError(tr.auth.errors.generic);
    } finally {
      setPending(false);
    }
  }

  return {
    errors,
    formError,
    pending,
    /** Gönder düğmesinin `disabled` değeri. */
    disabled: pending || !isReady,
    onSubmit,
  };
}
