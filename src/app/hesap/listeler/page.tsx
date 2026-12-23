import type { Metadata } from "next";
import Link from "next/link";
import { SettingsSection } from "@/components/account/settings-section";
import { DeleteListButton } from "@/components/lists/list-buttons";
import { ListForm } from "@/components/lists/list-form";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listOwnLists } from "@/server/reading-lists";

const t = tr.lists;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function ReadingListsPage() {
  const user = await requireUser("/hesap/listeler");
  const lists = await listOwnLists(user.id);

  return (
    <>
      <SettingsSection title={t.title} lead={t.lead}>
        {lists.length === 0 ? (
          <p className="text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="grid gap-4">
            {lists.map((list) => (
              <li key={list.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/liste/${list.id}`}
                    className="min-w-0 flex-1 basis-48 font-semibold break-words underline-offset-4 hover:underline"
                  >
                    {list.title}
                  </Link>
                  <Badge variant="secondary">
                    {list.isPublic ? t.public : t.private}
                  </Badge>
                  {list.hiddenAt && (
                    <Badge variant="destructive">{t.removedBadge}</Badge>
                  )}
                  <span className="text-sm text-muted-foreground">
                    {t.count.replace(
                      "{count}",
                      list._count.items.toLocaleString("tr-TR"),
                    )}
                  </span>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-primary">
                    {t.edit}
                  </summary>
                  <div className="mt-4 grid gap-6">
                    <ListForm list={list} />
                    <DeleteListButton listId={list.id} title={list.title} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      <SettingsSection title={t.create}>
        <ListForm />
      </SettingsSection>
    </>
  );
}
