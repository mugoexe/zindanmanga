"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { formErrorMessage } from "@/components/forms/form-error";
import { useIsReady } from "@/components/forms/use-is-ready";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

/** Formsuz düğmeler için: işlemi yürütür, hatayı bildirim olarak gösterir. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const isReady = useIsReady();

  function run<T extends ActionResult>(
    action: () => Promise<T>,
    onSuccess?: (result: T) => void,
  ): void {
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) toast.error(formErrorMessage(result.error));
        else onSuccess?.(result);
      } catch {
        toast.error(tr.auth.errors.generic);
      }
    });
  }

  return {
    pending,
    isReady,
    /** Düğmenin `disabled` değeri. */
    disabled: pending || !isReady,
    run,
  };
}
