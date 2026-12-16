"use client";

import { useState } from "react";
import { turnOffDigestAction } from "@/app/(public)/bildirimler/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.notifications.off;

/** Sayfa açılınca kapatmaz: bağlantıları tarayan yazılımlar da sayfayı açar. */
export function TurnOffDigest({ token }: { token: string }) {
  const [isDone, setIsDone] = useState(false);
  const { disabled, run } = useAction();
  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight">
        {isDone ? t.done : t.title}
      </h1>
      <p role="status" className="mt-4 text-pretty text-muted-foreground">
        {isDone ? t.doneLead : t.lead}
      </p>
      {!isDone && (
        <Button
          size="lg"
          className="mt-8"
          disabled={disabled}
          onClick={() =>
            run(
              () => turnOffDigestAction(token),
              () => setIsDone(true),
            )
          }
        >
          {t.button}
        </Button>
      )}
    </>
  );
}
