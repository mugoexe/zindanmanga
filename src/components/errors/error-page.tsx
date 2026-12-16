"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/client-errors";
import tr from "@/messages/tr.json";

export function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    void reportError(error);
  }, [error]);
  const digest =
    error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center px-4 py-16 sm:px-6">
      <h1 className="text-5xl leading-none font-bold tracking-tighter sm:text-6xl">
        {tr.errorPage.title}
      </h1>
      <p className="mt-5 max-w-lg text-xl text-pretty text-muted-foreground">
        {tr.errorPage.text}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button onClick={retry}>{tr.errorPage.retry}</Button>
        {/* Tam sayfa geçişi: bozulan durum geride kalsın. */}
        {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination */}
        <Button variant="outline" onClick={() => location.assign("/")}>
          {tr.errorPage.home}
        </Button>
      </div>
      {digest && (
        <p className="mt-8 text-sm text-muted-foreground">
          {tr.errorPage.code.replace("{code}", () => digest)}
        </p>
      )}
    </main>
  );
}
