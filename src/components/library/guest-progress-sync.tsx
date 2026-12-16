"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  clearGuestStore,
  listGuestPlaces,
  readGuestStore,
} from "@/lib/guest-progress";

let isRunning = false;

/** Girişten sonra misafirken okunan yerleri bir kez hesaba taşır. */
export function GuestProgressSync() {
  const router = useRouter();

  useEffect(() => {
    const raw = readGuestStore();
    const places = listGuestPlaces(raw);
    if (!raw || places.length === 0 || isRunning) return;

    isRunning = true;
    fetch("/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ places }),
    })
      .then((response) => {
        // Başarısızsa kayıt tarayıcıda kalır, sonraki sayfada yine denenir.
        if (!response.ok) return;
        clearGuestStore(raw);
        router.refresh();
      })
      .catch(() => undefined)
      .finally(() => {
        isRunning = false;
      });
  }, [router]);

  return null;
}
