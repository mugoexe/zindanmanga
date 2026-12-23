"use client";

import { Trash2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  deleteListAction,
  removeFromListAction,
} from "@/app/hesap/listeler/actions";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.lists;

export function DeleteListButton({
  listId,
  title,
  redirectTo,
}: {
  listId: string;
  title: string;
  /** Liste sayfasından silinince gidilecek yer. */
  redirectTo?: string;
}) {
  const router = useRouter();
  return (
    <ConfirmDelete
      trigger={
        <Button variant="outline" size="sm">
          <Trash2Icon />
          {t.delete}
        </Button>
      }
      title={t.delete}
      text={t.deleteConfirm.replace("{title}", () => title)}
      confirm={t.delete}
      action={() => deleteListAction(listId)}
      onDeleted={() => {
        toast(t.deleted);
        if (redirectTo) router.push(redirectTo);
      }}
    />
  );
}

/** Liste sayfasında, yalnızca sahibine görünür. */
export function RemoveFromList({
  listId,
  workId,
  title,
}: {
  listId: string;
  workId: string;
  title: string;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="icon"
      disabled={disabled}
      aria-label={t.removeWork.replace("{title}", () => title)}
      title={t.removeWork.replace("{title}", () => title)}
      onClick={() => run(() => removeFromListAction(listId, workId))}
    >
      <XIcon />
    </Button>
  );
}
