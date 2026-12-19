import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { listClaims } from "@/server/copyright";
import { requireStaff } from "@/server/guards";

const t = tr.copyright.queue;

export const metadata: Metadata = { title: t.tab, robots: { index: false } };
export const instant = false;

export default async function ClaimsPage() {
  await requireStaff("/moderasyon/telif", Role.MODERATOR);
  const claims = await listClaims();
  if (claims.length === 0) {
    return <p className="mt-10 text-muted-foreground">{t.empty}</p>;
  }
  return (
    <ul className="mt-6 divide-y divide-border">
      {claims.map((claim) => (
        <li key={claim.id} className="py-5">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">
              {tr.report.targets[claim.targetType]}
            </Badge>
            <span className="text-muted-foreground">
              {claim.claimantName}, {claim.date}
            </span>
          </p>
          <p className="mt-2 line-clamp-3 wrap-anywhere whitespace-pre-line">
            {claim.snapshot}
          </p>
          <Link
            href={`/moderasyon/telif/${claim.id}`}
            className="mt-2 inline-block font-medium text-primary underline underline-offset-4"
          >
            {t.open}
          </Link>
        </li>
      ))}
    </ul>
  );
}
