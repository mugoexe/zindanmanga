import type { Metadata } from "next";
import { CheckoutView } from "@/components/shop/checkout-view";
import tr from "@/messages/tr.json";
import { listAddresses } from "@/server/addresses";
import { requireUser } from "@/server/guards";
import { paymentsEnabled } from "@/server/payments";

export const instant = false;

export const metadata: Metadata = {
  title: tr.checkout.title,
  robots: { index: false },
};

export default async function CheckoutPage() {
  const user = await requireUser("/odeme");
  const addresses = await listAddresses(user.id);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{tr.checkout.title}</h1>
      <p className="mt-3 max-w-2xl text-pretty text-muted-foreground">
        {tr.checkout.lead}
      </p>
      <CheckoutView addresses={addresses} enabled={paymentsEnabled()} />
    </div>
  );
}
