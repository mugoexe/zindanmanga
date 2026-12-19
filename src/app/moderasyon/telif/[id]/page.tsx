import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthLink } from "@/components/auth/auth-link";
import { ClaimDecisionForm } from "@/components/copyright/claim-decision-form";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { getClaim, REPEAT_LIMIT } from "@/server/copyright";
import { requireStaff } from "@/server/guards";
import { canModerate } from "@/server/moderation-rules";

const t = tr.copyright.queue;

export const metadata: Metadata = { title: t.tab, robots: { index: false } };
export const instant = false;

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

export default async function ClaimPage({
  params,
}: PageProps<"/moderasyon/telif/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const moderator = await requireStaff(
    `/moderasyon/telif/${id}`,
    Role.MODERATOR,
  );
  const claim = await getClaim(id);
  if (!claim) notFound();
  const { current, owner } = claim;
  const isOpen = claim.status === "OPEN";
  const allowed = owner && canModerate(moderator, owner);
  const text =
    "rounded-lg bg-card p-4 wrap-anywhere whitespace-pre-line text-card-foreground";

  return (
    <article className="mt-6">
      <AuthLink href="/moderasyon/telif">{t.back}</AuthLink>
      <p className="mt-6 text-sm text-muted-foreground">
        {t.from
          .replace("{name}", () => claim.claimantName)
          .replace("{email}", () => claim.claimantEmail)
          .replace("{date}", claim.date)}
      </p>
      <Block title={t.target}>
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{tr.report.targets[claim.targetType]}</Badge>
          {current?.hiddenAt && (
            <Badge variant="destructive">{tr.moderation.case.hidden}</Badge>
          )}
          {current && (
            <Link
              href={current.path}
              className="text-sm text-primary underline underline-offset-4"
            >
              {tr.moderation.case.view}
            </Link>
          )}
        </p>
        <p className={`mt-3 ${text}`}>{current?.snapshot ?? claim.snapshot}</p>
      </Block>
      <Block title={t.original}>
        <p className={text}>{claim.original}</p>
      </Block>
      <Block title={t.evidence}>
        <p className={text}>{claim.evidence}</p>
      </Block>
      {owner && (
        <Block title={tr.moderation.case.owner}>
          <p>
            <Link
              href={`/yazar/${owner.username ?? ""}`}
              className="font-semibold underline underline-offset-4"
            >
              {owner.name}
            </Link>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.strikes.replace("{count}", String(claim.strikes))}
          </p>
          {claim.strikes >= REPEAT_LIMIT - 1 && (
            <p
              role="alert"
              className="mt-2 rounded-md bg-destructive/10 p-3 text-destructive"
            >
              {t.repeat}{" "}
              <Link
                href={`/moderasyon/sikayet/user/${owner.id}`}
                className="underline"
              >
                {t.repeatLink}
              </Link>
            </p>
          )}
        </Block>
      )}
      {isOpen && (
        <Block title={t.decision}>
          {allowed ? (
            <ClaimDecisionForm
              claimId={claim.id}
              canRemove={Boolean(current)}
            />
          ) : (
            <p className="text-muted-foreground">{tr.moderation.case.staff}</p>
          )}
        </Block>
      )}
    </article>
  );
}
