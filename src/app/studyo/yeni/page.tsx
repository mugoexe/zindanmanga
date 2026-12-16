import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthLink } from "@/components/auth/auth-link";
import { NewWorkForm } from "@/components/studio/work-form";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listGenres } from "@/server/works";

const t = tr.studio;

export const metadata: Metadata = { title: t.new };
export const instant = false;

export default async function NewWorkPage() {
  const user = await requireUser("/studyo/yeni");
  if (!user.username) redirect("/studyo");

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12">
      <AuthLink href="/studyo">{t.back}</AuthLink>
      <h1 className="mt-3 mb-8 text-4xl font-bold tracking-tight">{t.new}</h1>
      <NewWorkForm genres={await listGenres()} />
    </div>
  );
}
