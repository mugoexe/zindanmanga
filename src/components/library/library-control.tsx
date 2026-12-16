import { BookmarkIcon } from "lucide-react";
import { LibraryButton } from "@/components/library/library-button";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { isInLibrary } from "@/server/library";

/** Misafir girişe gider, sonra eser sayfasına döner. */
export async function LibraryControl({
  workId,
  slug,
}: {
  workId: string;
  slug: string;
}) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <ButtonLink
        href={signInPath(`/eser/${slug}`)}
        variant="outline"
        size="lg"
      >
        <BookmarkIcon />
        {tr.library.add}
      </ButtonLink>
    );
  }
  return (
    <LibraryButton
      workId={workId}
      isSaved={await isInLibrary(user.id, workId)}
    />
  );
}
