"use client";

import { CheckIcon, DownloadIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readSaved, removeChapter, saveChapter } from "@/lib/offline";
import tr from "@/messages/tr.json";

const t = tr.offline;

/** Novel bölümünü bu cihaza kaydeder; bağlantı yokken de açılır. */
export function SaveOffline({
  path,
  title,
  work,
}: {
  path: string;
  title: string;
  work: string;
}) {
  const [state, setState] = useState<"none" | "saved" | "busy" | "off">("off");
  useEffect(() => {
    // Tarayıcı desteklemiyorsa düğme hiç görünmez.
    if (typeof caches === "undefined" || !("serviceWorker" in navigator))
      return;
    const saved = readSaved().some((item) => item.path === path);
    queueMicrotask(() => setState(saved ? "saved" : "none"));
  }, [path]);
  if (state === "off") return null;

  async function toggle() {
    const wasSaved = state === "saved";
    setState("busy");
    try {
      if (wasSaved) {
        await removeChapter(path);
        setState("none");
        toast(t.removed);
      } else {
        await saveChapter({ path, title, work });
        setState("saved");
        toast.success(t.savedToast);
      }
    } catch {
      setState(wasSaved ? "saved" : "none");
      toast.error(t.failed);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-5"
      disabled={state === "busy"}
      aria-pressed={state === "saved"}
      onClick={toggle}
    >
      {state === "saved" ? <CheckIcon /> : <DownloadIcon />}
      {state === "busy" ? t.saving : state === "saved" ? t.saved : t.save}
    </Button>
  );
}
