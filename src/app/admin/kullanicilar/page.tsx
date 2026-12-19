import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import tr from "@/messages/tr.json";
import { searchUsers } from "@/server/admin";
import { requireStaff } from "@/server/guards";

const t = tr.admin;

export const metadata: Metadata = { title: t.tabs.users };
export const instant = false;

const searchSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  imlec: z.uuid().optional().catch(undefined),
});

export default async function UsersPage({
  searchParams,
}: PageProps<"/admin/kullanicilar">) {
  await requireStaff("/admin/kullanicilar");
  const { q, imlec } = searchSchema.parse(await searchParams);
  const { items, next } = await searchUsers(q, imlec);
  const query = q ? `q=${encodeURIComponent(q)}&` : "";
  return (
    <div className="mt-8">
      <form action="/admin/kullanicilar" role="search" className="flex gap-2">
        <Input
          type="search"
          name="q"
          defaultValue={q}
          aria-label={t.users.search}
          placeholder={t.users.search}
          className="h-10 max-w-md"
        />
        <Button type="submit">{t.users.searchButton}</Button>
      </form>
      {items.length === 0 ? (
        <p className="mt-8 text-muted-foreground">{t.users.empty}</p>
      ) : (
        <ul className="mt-6 divide-y divide-border">
          {items.map((user) => (
            <li
              key={user.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
            >
              <Link
                href={`/admin/kullanicilar/${user.id}`}
                className="font-semibold underline-offset-4 hover:underline"
              >
                {user.name}
              </Link>
              <span className="text-sm text-muted-foreground">
                {user.username ? `@${user.username} · ` : ""}
                {user.email}
              </span>
              <Badge variant="secondary">{tr.roles[user.role]}</Badge>
              {user.twoFactorEnabled && (
                <Badge variant="outline">{t.users.twoFactor}</Badge>
              )}
              {(user.status !== "ACTIVE" || user.deletedAt) && (
                <Badge variant="destructive">{t.users.closed}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      {(imlec || next) && (
        <div className="mt-6 flex gap-2">
          {imlec && (
            <ButtonLink href={`/admin/kullanicilar?${query}`} variant="outline">
              {t.users.first}
            </ButtonLink>
          )}
          {next && (
            <ButtonLink
              href={`/admin/kullanicilar?${query}imlec=${next}`}
              variant="outline"
            >
              {t.users.more}
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );
}
