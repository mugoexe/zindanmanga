import type { Metadata } from "next";
import { z } from "zod";
import { ButtonLink } from "@/components/ui/button-link";
import { OrderStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";

const t = tr.checkout.result;

export const instant = false;

export const metadata: Metadata = {
  title: t.title,
  robots: { index: false },
};

export default async function PaymentResultPage({
  searchParams,
}: PageProps<"/odeme/sonuc">) {
  const user = await requireUser("/odeme/sonuc");
  const { siparis } = await searchParams;
  const id = z.uuid().safeParse(siparis);
  const order = id.success
    ? await db.order.findFirst({
        where: { id: id.data, userId: user.id },
        select: { id: true, number: true, status: true },
      })
    : null;

  let heading = t.notFound;
  let lead: string | null = null;
  let action = <ButtonLink href="/magaza">{t.toShop}</ButtonLink>;
  if (order?.status === OrderStatus.PENDING) {
    heading = t.pending;
    lead = t.pendingLead;
    action = (
      <ButtonLink href={`/odeme/sonuc?siparis=${order.id}`}>
        {t.refresh}
      </ButtonLink>
    );
  } else if (order?.status === OrderStatus.CANCELLED) {
    heading = t.failed;
    lead = t.failedLead;
    action = <ButtonLink href="/sepet">{tr.checkout.backToCart}</ButtonLink>;
  } else if (order) {
    heading = t.paid.replace("{number}", String(order.number));
    lead = t.paidLead;
  }

  return (
    <div className="mx-auto grid w-full max-w-2xl justify-items-start gap-4 px-4 py-16 sm:px-6">
      <div role="status" className="grid gap-4">
        <h1 className="text-3xl font-bold tracking-tight">{heading}</h1>
        {lead ? (
          <p className="text-pretty text-muted-foreground">{lead}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
