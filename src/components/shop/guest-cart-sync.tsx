"use client";

import { useEffect } from "react";
import { mergeGuestCartAction } from "@/app/(public)/sepet/actions";
import { readGuestCart, writeGuestCart } from "@/components/shop/guest-cart";

let isRunning = false;

/** Girişten sonra misafir sepetini bir kez hesaba ekler, sonra tarayıcıdan siler. */
export function GuestCartSync() {
  useEffect(() => {
    const lines = readGuestCart();
    if (lines.length === 0 || isRunning) return;
    isRunning = true;
    mergeGuestCartAction(lines)
      .then((result) => {
        // Başarısızsa sepet tarayıcıda kalır, sonraki sayfada yine denenir.
        if (!result.error) writeGuestCart([]);
      })
      .catch(() => undefined)
      .finally(() => {
        isRunning = false;
      });
  }, []);

  return null;
}
