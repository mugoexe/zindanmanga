"use client";

import { AwardIcon } from "lucide-react";
import { toast } from "sonner";
import { setEditorPickAction } from "@/app/(public)/eser/[slug]/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.editorPick;

export function EditorPickButton({
  workId,
  isPicked,
}: {
  workId: string;
  isPicked: boolean;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="lg"
      disabled={disabled}
      onClick={() =>
        run(
          () => setEditorPickAction(workId, !isPicked),
          () => toast.success(isPicked ? t.removed : t.added),
        )
      }
    >
      <AwardIcon />
      {isPicked ? t.remove : t.add}
    </Button>
  );
}
