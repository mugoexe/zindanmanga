"use client";

import { useEffect } from "react";

/** Service worker'ı kaydeder. Geliştirmede bayat önbellek olmasın diye kapalı. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
