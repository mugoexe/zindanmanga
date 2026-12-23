import Link from "next/link";
import type { PromoPlacement } from "@/generated/prisma/enums";
import { pickPromo, promosAllowed } from "@/lib/promos";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { getActivePromos } from "@/server/promos";

const t = tr.promos;

/**
 * Ev içi tanıtım kartı. Sabit yükseklik: kart geldiğinde altındaki içerik
 * zıplamaz. Takip ya da çerez yok; premium okura ve +18 esere çizilmez.
 */
export async function PromoSlot({
  placement,
  seed,
  ageRating,
}: {
  placement: PromoPlacement;
  seed: string;
  ageRating: string;
}) {
  const viewer = await getCurrentUser();
  if (!promosAllowed(viewer, ageRating)) return null;
  const promo = pickPromo(await getActivePromos(placement), seed);
  if (!promo) return null;
  const external = promo.href.startsWith("https://");
  return (
    <aside
      aria-label={t.label}
      data-promo={placement}
      className="relative flex h-28 flex-col justify-center overflow-hidden rounded-lg border border-border bg-muted/40 px-5"
    >
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {t.label}
      </span>
      <Link
        href={promo.href}
        rel={external ? "sponsored noopener noreferrer" : undefined}
        className="mt-1 line-clamp-1 font-semibold underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {promo.title}
      </Link>
      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
        {promo.body}
      </p>
    </aside>
  );
}
