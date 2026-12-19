"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.cookieNotice;
const KEY = "zindan:cookie-notice";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
}

/**
 * Yalnızca zorunlu çerez kullanıldığı için onay değil bilgilendirmedir.
 * Sayfa akışında durur, hiçbir düğmenin üstünü örtmez.
 */
export function CookieNotice() {
  // Sunucuda gizli: kapatan kişiye bir an bile görünmesin.
  const isHidden = useSyncExternalStore(subscribe, isDismissed, () => true);
  if (isHidden) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Depolama kapalıysa bildirim yalnızca bu sayfada kapanır.
    }
    for (const listener of listeners) listener();
  };
  return (
    <aside aria-label={t.label} className="border-b border-border bg-muted">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm sm:px-6">
        <p className="text-pretty">
          {t.text}{" "}
          <Link href="/yasal/cerezler" className="underline underline-offset-4">
            {t.link}
          </Link>
        </p>
        <Button size="sm" variant="outline" onClick={dismiss}>
          {t.ok}
        </Button>
      </div>
    </aside>
  );
}
