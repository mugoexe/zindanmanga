"use client";

import { restoreVersionAction } from "@/app/studyo/chapter-actions";
import { useStudioAction } from "@/components/studio/use-studio-action";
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
  const { pending, run } = useStudioAction();

  return (
    <Button
      disabled={pending}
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
