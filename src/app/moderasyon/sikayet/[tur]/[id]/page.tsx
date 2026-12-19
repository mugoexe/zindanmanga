import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthLink } from "@/components/auth/auth-link";
import { DecisionForm } from "@/components/moderation/decision-forms";
import { Badge } from "@/components/ui/badge";
import { ReportTarget, Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { getCase } from "@/server/moderation";
import { canModerate } from "@/server/moderation-rules";

const t = tr.moderation;

export const metadata: Metadata = {
  title: t.title,
  robots: { index: false },
};
export const instant = false;

const paramsSchema = z.object({
  tur: z
    .string()
    .transform((value) => value.toUpperCase())
    .pipe(z.enum(ReportTarget)),
  id: z.uuid(),
});

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function CasePage({
  params,
}: PageProps<"/moderasyon/sikayet/[tur]/[id]">) {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { tur: type, id } = parsed.data;
  const moderator = await requireStaff(
    `/moderasyon/sikayet/${type.toLowerCase()}/${id}`,
    Role.MODERATOR,
  );
  const found = await getCase({ type, id });
  if (!found) notFound();
  const { current, reports, owner, history, suggested } = found;
  const allowed = canModerate(moderator, owner);
  const hasOpen = reports.some(({ status }) => status === "OPEN");

  return (
    <article className="mt-6">
      <AuthLink href="/moderasyon">{t.back}</AuthLink>
      <Section title={t.case.content}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{tr.report.targets[type]}</Badge>
          {current?.hiddenAt && (
            <Badge variant="destructive">{t.case.hidden}</Badge>
          )}
          {current && (
            <Link
              href={current.path}
              className="text-sm text-primary underline underline-offset-4"
            >
              {t.case.view}
            </Link>
          )}
        </div>
        <p className="mt-3 rounded-lg bg-card p-4 wrap-anywhere whitespace-pre-line text-card-foreground">
          {current?.snapshot ?? t.case.gone}
        </p>
      </Section>
      <Section title={t.case.reportsTitle}>
        <ul className="grid gap-4">
          {reports.map((item) => (
            <li key={item.id} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge
                  variant={
                    item.reason === "SEXUAL_MINOR" ? "destructive" : "secondary"
                  }
                >
                  {tr.report.reasons[item.reason]}
                </Badge>
                <span className="text-muted-foreground">
                  {t.case.by.replace("{name}", item.reporter?.name ?? t.system)}
                  , {item.date}
                </span>
              </div>
              {item.details && (
                <p className="mt-2 wrap-anywhere whitespace-pre-line">
                  {item.details}
                </p>
              )}
              {item.snapshot !== current?.snapshot && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">
                    {t.case.snapshot}
                  </summary>
                  <p className="mt-2 wrap-anywhere whitespace-pre-line">
                    {item.snapshot}
                  </p>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t.case.owner}>
        <p>
          <Link
            href={`/yazar/${owner.username ?? ""}`}
            className="font-semibold underline underline-offset-4"
          >
            {owner.name}
          </Link>{" "}
          <span className="text-muted-foreground">{tr.roles[owner.role]}</span>
        </p>
        <h3 className="mt-4 font-medium">{t.case.history}</h3>
        {history.length === 0 ? (
          <p className="mt-1 text-muted-foreground">{t.case.noHistory}</p>
        ) : (
          <ul className="mt-2 grid gap-2 text-sm">
            {history.map((action) => (
              <li key={action.id}>
                <span className={action.isReverted ? "line-through" : ""}>
                  {t.kinds[action.kind]}
                </span>{" "}
                <span className="text-muted-foreground">
                  {action.date}: {action.note}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {(hasOpen || reports.length === 0) && (
        <Section title={t.decision.title}>
          {allowed ? (
            <DecisionForm
              target={{ type, id }}
              suggested={suggested}
              canRemove={Boolean(current) && type !== "USER"}
            />
          ) : (
            <p className="text-muted-foreground">{t.case.staff}</p>
          )}
        </Section>
      )}
    </article>
  );
}
