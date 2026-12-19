import type { Metadata } from "next";
import { AppealDecisionForm } from "@/components/moderation/decision-forms";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listAppeals } from "@/server/moderation";

const t = tr.moderation;

export const metadata: Metadata = {
  title: t.appeals,
  robots: { index: false },
};
export const instant = false;

export default async function AppealsPage() {
  const moderator = await requireStaff("/moderasyon/itirazlar", Role.MODERATOR);
  const appeals = await listAppeals();
  if (appeals.length === 0) {
    return <p className="mt-10 text-muted-foreground">{t.emptyAppeals}</p>;
  }
  return (
    <ul className="mt-6 grid gap-8">
      {appeals.map((item) => (
        <li key={item.id} className="rounded-lg border border-border p-5">
          <p className="text-sm text-muted-foreground">
            {t.appeal.from.replace("{name}", item.user.name)}, {item.date}
          </p>
          <p className="mt-2 wrap-anywhere whitespace-pre-line">{item.text}</p>
          <div className="mt-4 rounded-md bg-card p-4 text-sm text-card-foreground">
            <p className="font-medium">{t.appeal.decision}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{t.kinds[item.action.kind]}</Badge>
              <span className="text-muted-foreground">
                {t.appeal.decidedBy.replace(
                  "{name}",
                  item.action.moderator?.name ?? t.system,
                )}
                , {item.action.date}
              </span>
            </p>
            <p className="mt-2 wrap-anywhere whitespace-pre-line">
              {item.action.note}
            </p>
          </div>
          <div className="mt-5">
            {item.action.moderatorId === moderator.id &&
            moderator.role !== Role.ADMIN ? (
              <p className="text-sm text-muted-foreground">
                {tr.auth.errors.sameModerator}
              </p>
            ) : (
              <AppealDecisionForm appealId={item.id} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
