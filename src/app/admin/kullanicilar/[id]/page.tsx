import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { RoleForm, StatusForm } from "@/components/admin/admin-forms";
import { AuthLink } from "@/components/auth/auth-link";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { getUserDetail } from "@/server/admin";
import { requireStaff } from "@/server/guards";

const t = tr.admin;

export const metadata: Metadata = { title: t.tabs.users };
export const instant = false;

export default async function UserPage({
  params,
}: PageProps<"/admin/kullanicilar/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const admin = await requireStaff(`/admin/kullanicilar/${id}`);
  const user = await getUserDetail(id);
  if (!user) notFound();
  const isSelf = user.id === admin.id;
  const actions: Partial<Record<string, string>> = t.actions;

  return (
    <div className="mt-6">
      <AuthLink href="/admin/kullanicilar">{t.user.back}</AuthLink>
      <h2 className="mt-4 text-2xl font-semibold tracking-tight wrap-anywhere">
        {user.name}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {user.username && (
          <Link href={`/yazar/${user.username}`} className="underline">
            @{user.username}
          </Link>
        )}{" "}
        · {user.email}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">{tr.roles[user.role]}</Badge>
        <Badge variant={user.status === "ACTIVE" ? "outline" : "destructive"}>
          {t.user.statuses[user.status]}
        </Badge>
        {user.twoFactorEnabled && (
          <Badge variant="outline">{t.users.twoFactor}</Badge>
        )}
        <span className="text-muted-foreground">
          {t.user.joined.replace("{date}", user.joined)} ·{" "}
          {t.user.works.replace("{count}", String(user._count.works))} ·{" "}
          {t.user.comments.replace("{count}", String(user._count.comments))}
        </span>
      </p>
      {isSelf ? (
        <p className="mt-8 text-muted-foreground">{t.user.self}</p>
      ) : (
        <>
          <SettingsSection title={t.user.role}>
            <RoleForm userId={user.id} role={user.role} />
          </SettingsSection>
          <SettingsSection title={t.user.status} lead={t.user.statusHint}>
            <StatusForm userId={user.id} status={user.status} />
          </SettingsSection>
        </>
      )}
      <SettingsSection title={t.user.history}>
        {user.actions.length === 0 ? (
          <p className="text-muted-foreground">{t.user.none}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {user.actions.map((item) => (
              <li key={item.id}>
                <span className="font-medium">
                  {tr.moderation.kinds[item.kind]}
                </span>{" "}
                <span className="text-muted-foreground">
                  {item.date}: {item.note}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      <SettingsSection title={t.user.audits}>
        {user.audits.length === 0 ? (
          <p className="text-muted-foreground">{t.user.none}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {user.audits.map((item) => (
              <li key={item.id}>
                <span className="font-medium">
                  {actions[item.action] ?? item.action}
                </span>{" "}
                <span className="text-muted-foreground">
                  {item.actor.name}, {item.date}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </div>
  );
}
