import type { Metadata } from "next";
import { ClaimForm } from "@/components/copyright/claim-form";
import tr from "@/messages/tr.json";

const t = tr.copyright;

export const metadata: Metadata = { title: t.title, description: t.lead };
export const instant = false;

export default async function CopyrightPage({
  searchParams,
}: PageProps<"/telif">) {
  const { adres } = await searchParams;
  const url = typeof adres === "string" ? adres.slice(0, 500) : "";
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-4 text-pretty text-muted-foreground">{t.lead}</p>
      <div className="mt-8">
        <ClaimForm url={url} />
      </div>
    </div>
  );
}
