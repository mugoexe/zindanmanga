"use client";

import { restoreVersionAction } from "@/app/studyo/chapter-actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

export function RestoreVersion({
  chapterId,
  versionId,
  editorPath,
}: {
  chapterId: string;
  versionId: string;
  editorPath: string;
}) {
  const { pending, disabled, run } = useAction();

  return (
    <Button
      disabled={disabled}
      onClick={() =>
        run(
          () => restoreVersionAction(chapterId, versionId),
          // Bellekteki editör eski metni tutar, sayfa baştan yüklenmeli.
          () => location.assign(editorPath),
        )
      }
    >
      {pending ? tr.auth.working : tr.chapter.history.restore}
    </Button>
  );
}
