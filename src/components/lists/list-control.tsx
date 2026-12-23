import { ListPicker } from "@/components/lists/list-picker";
import { getCurrentUser } from "@/lib/session";
import { listsForWork } from "@/server/reading-lists";

/** Misafire gösterilmez: kütüphane düğmesi zaten girişe yönlendirir. */
export async function ListControl({ workId }: { workId: string }) {
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <ListPicker workId={workId} lists={await listsForWork(user.id, workId)} />
  );
}
