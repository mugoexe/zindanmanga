import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.nav.shop };

export default function ShopPage() {
  return <ComingSoon title={tr.nav.shop} description={tr.soon.shop} />;
}
