"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { formErrorMessage } from "@/components/forms/form-error";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

/** Formsuz düğmeler için: işlemi yürütür, hatayı bildirim olarak gösterir. */
export function useStudioAction() {
  const [pending, startTransition] = useTransition();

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

  return { pending, run };
}
