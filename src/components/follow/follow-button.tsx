"use client";

import { BellOffIcon, BellPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { setFollowAction } from "@/app/(public)/bildirimler/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";
import type { FollowTarget } from "@/server/follows";

const t = tr.follow;

export function FollowButton({
  target,
  isFollowing,
}: {
  target: FollowTarget;
  isFollowing: boolean;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="lg"
      disabled={disabled}
      onClick={() =>
        run(
          () => setFollowAction(target, !isFollowing),
          () => {
            if (isFollowing) toast(t.unfollowed);
            else
              toast.success(
                target.kind === "work" ? t.workFollowed : t.authorFollowed,
              );
          },
        )
      }
    >
      {isFollowing ? <BellOffIcon /> : <BellPlusIcon />}
      {isFollowing ? t.unfollow : t.follow}
    </Button>
  );
}
