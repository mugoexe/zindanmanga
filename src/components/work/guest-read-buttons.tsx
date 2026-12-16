"use client";

import { useSyncExternalStore } from "react";
import {
  ReadButtons,
  type ReadButtonsProps,
} from "@/components/work/read-buttons";
import { findGuestProgress, readGuestStore } from "@/lib/guest-progress";
import { FINISHED } from "@/lib/reading-position";

function subscribe(listener: () => void) {
  addEventListener("storage", listener);
  return () => removeEventListener("storage", listener);
}

/** Misafirin kaldığı yer yalnızca tarayıcısında olduğu için orada okunur. */
export function GuestReadButtons(props: ReadButtonsProps) {
  const raw = useSyncExternalStore(subscribe, readGuestStore, () => null);
  const saved = findGuestProgress(raw, props.slug);
  const current =
    saved && saved.position >= FINISHED
      ? (saved.next ?? saved.chapter)
      : saved?.chapter;
  return <ReadButtons {...props} current={current} />;
}
