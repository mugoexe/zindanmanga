"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { readSaved, removeChapter, type SavedChapter } from "@/lib/offline";
import tr from "@/messages/tr.json";

const t = tr.offline;

/** Bu cihazdaki kayıtlı bölümler. Çevrimdışıyken de çalışır. */
export function OfflineList() {
  const [items, setItems] = useState<SavedChapter[] | null>(null);
  useEffect(() => {
    queueMicrotask(() => setItems(readSaved()));
  }, []);
  if (items === null) return null;
  if (items.length === 0)
    return <p className="mt-6 text-muted-foreground">{t.empty}</p>;
  return (
    <ul className="mt-6 grid gap-3">
      {items.map((item) => (
        <li
          key={item.path}
          className="flex items-center justify-between gap-3 rounded-lg border border-border p-4"
        >
          {/* Düz bağlantı: tam sayfa açılır, service worker kaydı verir. */}
          <a
            href={item.path}
            className="min-w-0 font-medium underline-offset-4 hover:underline"
          >
            <span className="block truncate">{item.title}</span>
            <span className="block truncate text-sm font-normal text-muted-foreground">
              {item.work}
            </span>
          </a>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await removeChapter(item.path);
              setItems(readSaved());
            }}
          >
            {t.remove}
          </Button>
        </li>
      ))}
    </ul>
  );
}
