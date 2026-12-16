import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.nav.explore };

export default function ExplorePage() {
  return <ComingSoon title={tr.nav.explore} description={tr.soon.explore} />;
}
