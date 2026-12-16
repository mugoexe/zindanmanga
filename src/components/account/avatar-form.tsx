"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { removeAvatarAction, setAvatarAction } from "@/app/hesap/actions";
import { Avatar } from "@/components/account/avatar";
import { formErrorMessage } from "@/components/forms/form-error";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

const t = tr.account.avatar;
const MAX_BYTES = 5 * 1024 * 1024;

export function AvatarForm({
  name,
  image,
}: {
  name: string;
  image: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, message: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setError(formErrorMessage(result.error));
        else toast.success(message);
      } catch {
        setError(tr.auth.errors.generic);
      }
    });
  }

  function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Aynı dosya yeniden seçilebilsin.
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(tr.auth.errors.imageSize);
      return;
    }
    const data = new FormData();
    data.set("file", file);
    run(() => setAvatarAction(data), t.saved);
  }

  return (
    <div className="flex flex-wrap items-center gap-6">
      <Avatar name={name} image={image} />
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={t.choose}
            className="hidden"
            onChange={upload}
          />
          <Button
            variant="outline"
            disabled={pending}
            aria-describedby="avatar-aciklama"
            onClick={() => input.current?.click()}
          >
            {pending ? t.uploading : t.choose}
          </Button>
          {image && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => run(removeAvatarAction, t.removed)}
            >
              {t.remove}
            </Button>
          )}
        </div>
        <p id="avatar-aciklama" className="text-sm text-muted-foreground">
          {t.hint}
        </p>
        <FormError message={error} />
      </div>
    </div>
  );
}
