import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.nav.library };

export default function LibraryPage() {
  return <ComingSoon title={tr.nav.library} description={tr.soon.library} />;
}
