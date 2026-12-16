import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.nav.studio };

export default function StudioPage() {
  return <ComingSoon title={tr.nav.studio} description={tr.soon.studio} />;
}
