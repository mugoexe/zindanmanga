"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";
import {
  createChapterAction,
  deleteChapterAction,
  importChapterAction,
  moveChapterAction,
} from "@/app/studyo/chapter-actions";
import { ConfirmDelete } from "@/components/studio/confirm-delete";
import { useStudioAction } from "@/components/studio/use-studio-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ChapterStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";

const t = tr.chapter;

interface ChapterRow {
  id: string;
  number: number;
  title: string;
  status: ChapterStatus;
  publishAt: Date | null;
  wordCount: number;
}

export function NewChapter({ workId }: { workId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const create = useStudioAction();
  const upload = useStudioAction();
  const pending = create.pending || upload.pending;
  const open = ({ chapterId }: { chapterId?: string }) =>
    router.push(`/studyo/${workId}/bolum/${chapterId}`);

  function onSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Aynı dosya yeniden seçilebilsin.
    event.target.value = "";
    if (!file) return;
    // Sunucuya sığmayan istek anlaşılmaz bir hata verirdi.
    if (file.size > 5 * 1024 * 1024) {
      toast.error(tr.auth.errors.fileSize);
      return;
    }
    const data = new FormData();
    data.set("file", file);
    upload.run(() => importChapterAction(workId, data), open);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() => create.run(() => createChapterAction(workId), open)}
        >
          {create.pending ? tr.auth.working : t.new}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".txt,.docx"
          aria-label={t.import}
          className="hidden"
          onChange={onSelect}
        />
        <Button
          variant="outline"
          disabled={pending}
          aria-describedby="import-hint"
          onClick={() => input.current?.click()}
        >
          {upload.pending ? t.importing : t.import}
        </Button>
      </div>
      <p id="import-hint" className="mt-3 text-sm text-muted-foreground">
        {t.importHint}
      </p>
    </div>
  );
}

export function ChapterList({
  workId,
  chapters,
}: {
  workId: string;
  chapters: ChapterRow[];
}) {
  const { pending, run } = useStudioAction();

  return (
    <ol className="divide-y divide-border border-y border-border">
      {chapters.map((chapter) => {
        const { id, number, title, status, publishAt, wordCount } = chapter;
        const name = tr.work.chapterNumber.replace("{number}", String(number));
        const label = (text: string) => text.replace("{chapter}", name);
        return (
          <li key={id} className="flex items-center gap-2 py-3">
            <div className="min-w-0 flex-1">
              <Link
                href={`/studyo/${workId}/bolum/${id}`}
                className="rounded-sm font-semibold wrap-break-word underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {name}
                {title && `: ${title}`}
              </Link>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <Badge
                  variant={status === "PUBLISHED" ? "default" : "secondary"}
                >
                  {tr.work.chapterStatus[status]}
                </Badge>
                {tr.work.wordCount.replace(
                  "{count}",
                  wordCount.toLocaleString("tr-TR"),
                )}
                {publishAt && (
                  <span>
                    {t.scheduledFor.replace(
                      "{date}",
                      formatDateTime(publishAt),
                    )}
                  </span>
                )}
              </p>
            </div>
            <div className="flex shrink-0">
              <Button
                variant="ghost"
                size="icon"
                disabled={pending}
                aria-label={label(t.moveUp)}
                onClick={() => run(() => moveChapterAction(id, "up"))}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={pending}
                aria-label={label(t.moveDown)}
                onClick={() => run(() => moveChapterAction(id, "down"))}
              >
                <ArrowDown />
              </Button>
              <ConfirmDelete
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={label(t.delete)}
                  >
                    <Trash2 />
                  </Button>
                }
                title={label(t.deleteTitle)}
                text={t.deleteText}
                confirm={t.deleteButton}
                action={() => deleteChapterAction(id)}
                onDeleted={() => toast.success(t.deleted)}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
