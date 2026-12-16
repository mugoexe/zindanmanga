"use client";

import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { formErrorMessage } from "@/components/forms/form-error";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

const MAX_BYTES = 5 * 1024 * 1024;

/** Tek görsel seçtirir ve seçilince hemen yükler. */
export function ImageForm({
  preview,
  hasImage,
  upload,
  remove,
  text,
}: {
  preview: React.ReactNode;
  hasImage: boolean;
  upload: (data: FormData) => Promise<ActionResult>;
  remove: () => Promise<ActionResult>;
  text: { hint: string; saved: string; removed: string };
}) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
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

  function onSelect(event: React.ChangeEvent<HTMLInputElement>) {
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
    run(() => upload(data), text.saved);
  }

  return (
    <div className="flex flex-wrap items-center gap-6">
      {preview}
      <div className="grid flex-1 basis-56 gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={tr.image.choose}
            className="hidden"
            onChange={onSelect}
          />
          <Button
            variant="outline"
            disabled={pending}
            aria-describedby={hintId}
            onClick={() => input.current?.click()}
          >
            {pending ? tr.image.uploading : tr.image.choose}
          </Button>
          {hasImage && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => run(remove, text.removed)}
            >
              {tr.image.remove}
            </Button>
          )}
        </div>
        <p id={hintId} className="text-sm text-muted-foreground">
          {text.hint}
        </p>
        <FormError message={error} />
      </div>
    </div>
  );
}
