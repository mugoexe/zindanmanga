"use client";

import { useState } from "react";
import { toast } from "sonner";
import { setShowActivityAction } from "@/app/hesap/listeler/actions";
import { useAction } from "@/components/forms/use-action";
import tr from "@/messages/tr.json";

const t = tr.activity;

/** Kutu tıklanınca hemen değişir; kayıt başarısız olursa eski hâline döner. */
export function ActivityToggle({ checked }: { checked: boolean }) {
  const [value, setValue] = useState(checked);
  const { disabled, run } = useAction();
  return (
    <label className="flex min-h-8 items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-primary"
        checked={value}
        disabled={disabled}
        onChange={() => {
          const next = !value;
          setValue(next);
          run(
            async () => {
              const result = await setShowActivityAction(next);
              if (result.error) setValue(!next);
              return result;
            },
            () => toast.success(t.settingSaved),
          );
        }}
      />
      <span className="pt-0.5 text-pretty">{t.setting}</span>
    </label>
  );
}
