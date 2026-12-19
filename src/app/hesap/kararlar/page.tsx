import type { Metadata } from "next";
import { SettingsSection } from "@/components/account/settings-section";
import { AppealForm } from "@/components/moderation/decision-forms";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listOwnDecisions } from "@/server/moderation";

const t = tr.decisions;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function DecisionsPage() {
  const user = await requireUser("/hesap/kararlar");
  const decisions = await listOwnDecisions(user.id);
  return (
    <SettingsSection title={t.title} lead={t.lead}>
      {decisions.length === 0 ? (
        <p className="text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="grid gap-6">
          {decisions.map((item) => (
            <li key={item.id} className="rounded-lg border border-border p-5">
              <p className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {tr.moderation.kinds[item.kind]}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  {item.date}
                  {item.until && `, ${t.until.replace("{date}", item.until)}`}
                </span>
              </p>
              <p className="mt-3 text-sm font-medium">{t.note}</p>
              <p className="mt-1 wrap-anywhere whitespace-pre-line">
                {item.note}
              </p>
              <div className="mt-4">
                {item.appeal ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t.status[item.appeal]}
                  </p>
                ) : (
                  item.canAppeal && (
                    <AppealForm
                      actionId={item.id}
                      isCounter={item.kind === "COPYRIGHT_REMOVED"}
                    />
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
