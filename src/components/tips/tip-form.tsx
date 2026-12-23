"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { sendTipAction } from "@/app/(public)/eser/[slug]/tip-actions";
import { FormError } from "@/components/forms/form-field";
import { formErrorMessage } from "@/components/forms/form-error";
import { useIsReady } from "@/components/forms/use-is-ready";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TIP_MAX, TIP_MESSAGE_MAX, TIP_PRESETS } from "@/lib/tips";
import tr from "@/messages/tr.json";

const t = tr.tips;

/** Tutar seçilir ya da yazılır; mesaj isteğe bağlı, yalnızca yazar görür. */
export function TipForm({
  workId,
  balance,
}: {
  workId: string;
  balance: number;
}) {
  const router = useRouter();
  const isReady = useIsReady();
  const amountId = useId();
  const messageId = useId();
  const hintId = useId();
  const [amount, setAmount] = useState<string>(String(TIP_PRESETS[0]));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Aynı gönderimin tekrarı aynı kimliği taşır; başarıdan sonra yenilenir.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  if (balance < 1) {
    return (
      <div className="mt-4 grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">{t.empty}</p>
        <ButtonLink href="/hesap/cuzdan">{tr.reader.buyTokens}</ButtonLink>
      </div>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const value = Number(amount);
    if (!Number.isInteger(value) || value < 1 || value > TIP_MAX) {
      setError(t.amountInvalid);
      return;
    }
    if (value > balance) {
      setError(tr.auth.errors.insufficientTokens);
      return;
    }
    const message = String(new FormData(form).get("message") ?? "");
    setError(null);
    setPending(true);
    try {
      const result = await sendTipAction({
        workId,
        amount: value,
        message,
        requestId,
      });
      if (result.error) {
        setError(formErrorMessage(result.error));
        return;
      }
      toast.success(t.sent.replace("{amount}", String(value)));
      form.reset();
      setAmount(String(TIP_PRESETS[0]));
      setRequestId(crypto.randomUUID());
      router.refresh();
    } catch {
      setError(tr.auth.errors.generic);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t.amount}</legend>
        <div className="flex flex-wrap gap-2">
          {TIP_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              variant={amount === String(preset) ? "default" : "outline"}
              aria-pressed={amount === String(preset)}
              onClick={() => setAmount(String(preset))}
            >
              {t.preset.replace("{amount}", String(preset))}
            </Button>
          ))}
        </div>
        <Label htmlFor={amountId} className="mt-2">
          {t.custom}
        </Label>
        <Input
          id={amountId}
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.min(TIP_MAX, balance)}
          step={1}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-describedby={hintId}
          className="max-w-40"
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          {tr.reader.balance.replace("{count}", String(balance))}
        </p>
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor={messageId}>{t.message}</Label>
        <textarea
          id={messageId}
          name="message"
          maxLength={TIP_MESSAGE_MAX}
          rows={3}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        />
      </div>
      <FormError message={error} />
      <Button
        type="submit"
        disabled={pending || !isReady}
        className="justify-self-start"
      >
        {pending ? tr.auth.working : t.send}
      </Button>
    </form>
  );
}
