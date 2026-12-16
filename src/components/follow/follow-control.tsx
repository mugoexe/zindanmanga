import { BellPlusIcon } from "lucide-react";
import { FollowButton } from "@/components/follow/follow-button";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { isFollowing, type FollowTarget } from "@/server/follows";

/** Misafir girişe gider. Kişi kendini ve kendi eserini takip edemez. */
export async function FollowControl({
  target,
  ownerId,
  path,
}: {
  target: FollowTarget;
  ownerId: string;
  path: string;
}) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <ButtonLink href={signInPath(path)} variant="outline" size="lg">
        <BellPlusIcon />
        {tr.follow.follow}
      </ButtonLink>
    );
  }
  if (user.id === ownerId) return null;
  return (
    <FollowButton
      target={target}
      isFollowing={await isFollowing(user.id, target)}
    />
  );
}
