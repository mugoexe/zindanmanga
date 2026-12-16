"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteWorkAction } from "@/app/studyo/actions";
import { ConfirmDelete } from "@/components/studio/confirm-delete";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.studio.delete;

export function DeleteWork({ id, title }: { id: string; title: string }) {
  const router = useRouter();

  return (
    <ConfirmDelete
      trigger={<Button variant="destructive">{t.button}</Button>}
      title={t.confirmTitle.replace("{title}", () => title)}
      text={`${t.lead} ${t.confirmText}`}
      confirm={t.button}
      action={() => deleteWorkAction(id)}
      onDeleted={() => {
        toast.success(t.deleted);
        router.push("/studyo");
      }}
    />
  );
}
