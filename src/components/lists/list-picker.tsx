"use client";

import { ListPlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  addToListAction,
  removeFromListAction,
} from "@/app/hesap/listeler/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import tr from "@/messages/tr.json";

const t = tr.lists;

/** Eser sayfasındaki "Listeye ekle": her liste için bir onay kutusu. */
export function ListPicker({
  workId,
  lists,
}: {
  workId: string;
  lists: { id: string; title: string; hasWork: boolean }[];
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="lg" />}>
        <ListPlusIcon />
        {t.addToList}
      </PopoverTrigger>
      <PopoverContent>
        <PopoverTitle>{t.pickerTitle}</PopoverTitle>
        {lists.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t.noLists}</p>
        ) : (
          <ul className="mt-3 grid max-h-72 gap-1 overflow-y-auto">
            {lists.map((list) => (
              <ListOption key={list.id} workId={workId} list={list} />
            ))}
          </ul>
        )}
        <Link
          href="/hesap/listeler"
          className="mt-4 inline-block text-sm text-primary underline underline-offset-4"
        >
          {t.manage}
        </Link>
      </PopoverContent>
    </Popover>
  );
}

/** Kutu tıklanınca hemen değişir; işlem başarısız olursa eski hâline döner. */
function ListOption({
  workId,
  list,
}: {
  workId: string;
  list: { id: string; title: string; hasWork: boolean };
}) {
  const [checked, setChecked] = useState(list.hasWork);
  const { disabled, run } = useAction();

  function toggle() {
    const next = !checked;
    setChecked(next);
    run(
      async () => {
        const result = next
          ? await addToListAction(list.id, workId)
          : await removeFromListAction(list.id, workId);
        if (result.error) setChecked(!next);
        return result;
      },
      () =>
        next
          ? toast.success(t.addedTo.replace("{title}", () => list.title))
          : toast(t.removedFrom.replace("{title}", () => list.title)),
    );
  }

  return (
    <li>
      <label className="flex min-h-10 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-primary"
          checked={checked}
          disabled={disabled}
          onChange={toggle}
        />
        <span className="min-w-0 break-words">{list.title}</span>
      </label>
    </li>
  );
}
