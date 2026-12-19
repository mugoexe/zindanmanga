import { EditorPickButton } from "@/components/home/editor-pick-button";
import { AgeRating, Role } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/session";
import { hasRole } from "@/server/guards";
import { isEditorPick } from "@/server/shelves";

/** Yalnızca editör ve yönetici görür. Yetki ayrıca işlemde denetlenir. */
export async function EditorPickControl({
  workId,
  ageRating,
}: {
  workId: string;
  ageRating: AgeRating;
}) {
  const user = await getCurrentUser();
  // İki aşamalı girişi kurmamış editör işlemi yapamaz, düğme de görünmez.
  if (!user?.twoFactorEnabled || !hasRole(user.role, [Role.EDITOR])) {
    return null;
  }
  if (ageRating === AgeRating.AGE_18) return null;
  return (
    <EditorPickButton workId={workId} isPicked={await isEditorPick(workId)} />
  );
}
