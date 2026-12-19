import { ReportButton } from "@/components/moderation/report-button";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import type { Target } from "@/lib/validators/moderation";

/** Sunucu sayfaları için: kişi kendi içeriğini şikâyet etmez. */
export async function ReportControl({
  target,
  ownerId,
  path,
  className,
}: {
  target: Target;
  ownerId: string;
  path: string;
  className?: string;
}) {
  const user = await getCurrentUser();
  if (user?.id === ownerId) return null;
  return (
    <ReportButton
      target={target}
      signIn={user ? null : signInPath(path)}
      className={className}
    />
  );
}
