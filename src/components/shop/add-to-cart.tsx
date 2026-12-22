"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addToCartAction } from "@/app/(public)/sepet/actions";
import { useAction } from "@/components/forms/use-action";
import { readGuestCart, writeGuestCart } from "@/components/shop/guest-cart";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.cart;

/** Girişli okurda hesaba, misafirde tarayıcıya ekler; adet stoğa göre kırpılır. */
export function AddToCart({
  variantId,
  disabled: soldOut,
}: {
  variantId: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const { pending, disabled, run } = useAction();

  function add() {
    const local = readGuestCart();
    const current = local.find((line) => line.variantId === variantId);
    run(
      () =>
        addToCartAction({
          variantId,
          quantity: 1,
          current: current?.quantity ?? 0,
        }),
      (result) => {
        if (result.mode === "guest" && result.quantity) {
          const line = {
            variantId,
            quantity: result.quantity,
            seenPriceKurus: result.priceKurus,
          };
          writeGuestCart(
            current
              ? local.map((item) => (item === current ? line : item))
              : [...local, line],
          );
        }
        toast.success(t.added, {
          action: { label: t.goToCart, onClick: () => router.push("/sepet") },
        });
      },
    );
  }

  return (
    <Button
      size="lg"
      disabled={disabled || soldOut}
      onClick={add}
      className="justify-self-start"
    >
      {pending ? t.adding : t.add}
    </Button>
  );
}
