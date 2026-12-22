"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { unlockChapterAction } from "@/app/oku/[slug]/[bolum]/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

const t = tr.reader;

/**
 * Jetonla açma düğmesi. Asıl denetim sunucuda: bakiye, fiyat ve hak orada
 * yeniden sorulur; açılınca sayfa sunucudan yeniden çizilir ve metin gelir.
 */
export function UnlockChapter({
  chapterId,
  price,
  balance,
  signInHref,
}: {
  chapterId: string;
  price: number;
  /** Giriş yapılmamışsa null. */
  balance: number | null;
  signInHref: string;
}) {
  const router = useRouter();
  const { pending, disabled, run } = useAction();
  const label = t.unlock.replace("{price}", String(price));

  if (balance === null) {
    return (
      <ButtonLink href={signInHref} className="mt-5">
        {t.signInToUnlock}
      </ButtonLink>
    );
  }
  const balanceText = t.balance.replace("{count}", String(balance));
  if (balance < price) {
    return (
      <div className="mt-5 grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">
          {t.notEnough} {balanceText}
        </p>
        <ButtonLink href="/hesap/cuzdan">{t.buyTokens}</ButtonLink>
      </div>
    );
  }
  return (
    <div className="mt-5 flex flex-wrap items-center gap-4">
      <Button
        disabled={disabled}
        onClick={() =>
          run(
            () => unlockChapterAction({ chapterId, price }),
            () => {
              toast.success(t.unlocked);
              router.refresh();
            },
          )
        }
      >
        {pending ? t.unlocking : label}
      </Button>
      <p className="text-sm text-muted-foreground">{balanceText}</p>
    </div>
  );
}
