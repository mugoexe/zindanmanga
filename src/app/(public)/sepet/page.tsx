import type { Metadata } from "next";
import { CartView } from "@/components/shop/cart-view";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { paymentsEnabled } from "@/server/payments";

export const instant = false;

export const metadata: Metadata = {
  title: tr.cart.title,
  robots: { index: false },
};

export default async function CartPage() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{tr.cart.title}</h1>
      <CartView signedIn={Boolean(user)} checkoutEnabled={paymentsEnabled()} />
    </div>
  );
}
