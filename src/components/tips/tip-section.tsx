import { TipForm } from "@/components/tips/tip-form";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { getBalance } from "@/server/wallet";

const t = tr.tips;

/** Eser sayfasında bahşiş. Yazar kendi eserinde görmez. */
export async function TipSection({
  workId,
  authorId,
  authorName,
  path,
}: {
  workId: string;
  authorId: string;
  authorName: string;
  path: string;
}) {
  const user = await getCurrentUser();
  if (user?.id === authorId) return null;
  return (
    <section
      aria-labelledby="bahsis"
      className="rounded-lg border border-border p-5"
    >
      <h2 id="bahsis" className="text-xl font-semibold">
        {t.title.replace("{name}", authorName)}
      </h2>
      <p className="mt-1 text-pretty text-muted-foreground">{t.lead}</p>
      {user ? (
        <TipForm workId={workId} balance={await getBalance(user.id)} />
      ) : (
        <ButtonLink href={signInPath(path)} className="mt-4">
          {t.signIn}
        </ButtonLink>
      )}
    </section>
  );
}
