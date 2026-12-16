"use client";

import { BookmarkIcon, BookmarkXIcon } from "lucide-react";
import { toast } from "sonner";
import {
  addToLibraryAction,
  removeFromLibraryAction,
} from "@/app/(public)/kutuphane/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.library;

/** Eser sayfasındaki ekle / çıkar düğmesi. */
export function LibraryButton({
  workId,
  isSaved,
}: {
  workId: string;
  isSaved: boolean;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="lg"
      disabled={disabled}
      onClick={() =>
        isSaved
          ? run(
              () => removeFromLibraryAction(workId),
              () => toast(t.removed),
            )
          : run(
              () => addToLibraryAction(workId),
              () => toast.success(t.added),
            )
      }
    >
      {isSaved ? <BookmarkXIcon /> : <BookmarkIcon />}
      {isSaved ? t.remove : t.add}
    </Button>
  );
}

/** Kütüphane listesindeki küçük çıkarma düğmesi. */
export function RemoveFromLibrary({
  workId,
  title,
}: {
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
      title={t.remove}
      onClick={() =>
        run(
          () => removeFromLibraryAction(workId),
          () => toast(t.removed),
        )
      }
    >
      <BookmarkXIcon />
    </Button>
  );
}
