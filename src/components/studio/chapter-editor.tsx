"use client";

import { Editor } from "@tiptap/core";
import { Blockquote } from "@tiptap/extension-blockquote";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import {
  createAutosave,
  type SaveOutcome,
  type SaveStatus,
} from "@/components/studio/autosave";
import { EditorToolbar } from "@/components/studio/editor-toolbar";
import { LockDialog, lockSummary } from "@/components/studio/lock-dialog";
import { PublishDialog } from "@/components/studio/publish-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ChapterStatus } from "@/generated/prisma/enums";
import { countWords, type ChapterDocument } from "@/lib/chapter-document";
import { formatDateTime } from "@/lib/format-date";
import { AUTHOR_NOTE_MAX, CHAPTER_TITLE_MAX } from "@/lib/validators/chapter";
import tr from "@/messages/tr.json";

const t = tr.chapter;

export interface EditorChapter {
  id: string;
  workId: string;
  number: number;
  title: string;
  authorNote: string;
  status: ChapterStatus;
  publishAt: Date | null;
  unlockAt: Date | null;
  unlockPrice: number | null;
  wordCount: number;
  content: ChapterDocument;
  revision: number;
}

const OUTCOMES: Record<number, SaveOutcome> = {
  400: "rejected",
  401: "signedOut",
  404: "gone",
  409: "conflict",
  413: "rejected",
};

async function send(
  body: object,
): Promise<{ outcome: SaveOutcome; revision?: number }> {
  try {
    const response = await fetch("/api/chapters", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      return { outcome: OUTCOMES[response.status] ?? "failed" };
    }
    const result = (await response.json()) as { revision: number };
    return { outcome: "saved", revision: result.revision };
  } catch {
    return { outcome: "failed" };
  }
}

function createSession(
  chapter: EditorChapter,
  onStatus: (status: SaveStatus) => void,
  onWords: (count: number) => void,
) {
  const fields = { title: chapter.title, authorNote: chapter.authorNote };
  let revision = chapter.revision;

  const autosave = createAutosave({
    onStatus,
    save: async (overwrite) => {
      const result = await send({
        id: chapter.id,
        revision,
        overwrite,
        ...fields,
        content: editor.getJSON(),
      });
      revision = result.revision ?? revision;
      return result.outcome;
    },
  });
  const editor: Editor = new Editor({
    extensions: [
      // Sunucudaki izin listesiyle (chapter-document.ts) aynı türler.
      StarterKit.configure({
        blockquote: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        heading: { levels: [2] },
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        underline: false,
      }),
      Blockquote.extend({ content: "paragraph+" }),
      Placeholder.configure({ placeholder: t.form.placeholder }),
    ],
    content: chapter.content,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t.form.body,
        class: "chapter-text min-h-[55vh] py-6 text-lg outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      onWords(countWords(current.getText()));
      autosave.changed();
    },
  });

  return {
    editor,
    autosave,
    setField(name: keyof typeof fields, value: string) {
      fields[name] = value;
      autosave.changed();
    },
  };
}

export default function ChapterEditor({ chapter }: { chapter: EditorChapter }) {
  const noteId = useId();
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [words, setWords] = useState(chapter.wordCount);
  // Next.js ayrılınan sayfayı bellekte tutar ve etkileri kapatıp yeniden açar.
  // useEditor o sırada editörü ilk metinle baştan kurardı, bu yüzden elle.
  const [{ editor, autosave, setField }] = useState(() =>
    createSession(chapter, setStatus, setWords),
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void autosave.flush();
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (autosave.hasUnsaved()) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      void autosave.flush();
    };
  }, [autosave]);

  const isProblem = !["saved", "dirty", "saving"].includes(status);

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="flex items-center gap-3 font-semibold">
          {tr.work.chapterNumber.replace("{number}", String(chapter.number))}
          <Badge
            variant={chapter.status === "PUBLISHED" ? "default" : "secondary"}
          >
            {tr.work.chapterStatus[chapter.status]}
          </Badge>
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            href={`/studyo/${chapter.workId}/bolum/${chapter.id}/gecmis`}
            className="rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t.history.open}
          </Link>
          <LockDialog
            chapterId={chapter.id}
            unlockAt={chapter.unlockAt}
            unlockPrice={chapter.unlockPrice}
          />
          <PublishDialog
            chapterId={chapter.id}
            status={chapter.status}
            publishAt={chapter.publishAt}
            flush={autosave.flush}
          />
        </div>
      </div>
      {chapter.status === "PUBLISHED" && (
        <p className="mt-3 text-sm text-muted-foreground">{t.publish.live}</p>
      )}
      {chapter.publishAt && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t.scheduledFor.replace("{date}", formatDateTime(chapter.publishAt))}
        </p>
      )}
      {lockSummary(chapter.unlockAt, chapter.unlockPrice) && (
        <p className="mt-3 text-sm text-muted-foreground">
          {lockSummary(chapter.unlockAt, chapter.unlockPrice)}
        </p>
      )}

      <input
        aria-label={t.form.title}
        placeholder={t.form.titlePlaceholder}
        defaultValue={chapter.title}
        maxLength={CHAPTER_TITLE_MAX}
        autoComplete="off"
        onChange={(event) => setField("title", event.target.value)}
        className="mt-8 w-full rounded-sm bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      />

      <div className="sticky top-16 z-10 mt-4 flex flex-wrap items-center gap-x-4 border-b border-border bg-background py-1">
        <EditorToolbar editor={editor} />
        <p className="ml-auto flex flex-wrap gap-x-4 py-2 text-sm text-muted-foreground">
          <span>
            {tr.work.wordCount.replace(
              "{count}",
              words.toLocaleString("tr-TR"),
            )}
          </span>
          <span
            role="status"
            className={isProblem ? "font-medium text-destructive" : undefined}
          >
            {t.save[status]}
          </span>
        </p>
      </div>

      {status === "conflict" && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-destructive bg-card p-5"
        >
          <p className="font-semibold">{t.conflict.title}</p>
          <p className="mt-1 text-sm">{t.conflict.text}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <Button onClick={() => void autosave.overwrite()}>
                {t.conflict.keepMine}
              </Button>
              <p className="mt-2 text-sm text-muted-foreground">
                {t.conflict.keepMineHint}
              </p>
            </div>
            <div>
              <Button variant="outline" onClick={() => location.reload()}>
                {t.conflict.openOther}
              </Button>
              <p className="mt-2 text-sm text-muted-foreground">
                {t.conflict.openOtherHint}
              </p>
            </div>
          </div>
        </div>
      )}

      <EditorContent editor={editor} />

      <div className="mt-6 grid gap-2 border-t border-border pt-6">
        <Label htmlFor={noteId}>{t.form.note}</Label>
        <Textarea
          id={noteId}
          defaultValue={chapter.authorNote}
          maxLength={AUTHOR_NOTE_MAX}
          aria-describedby={`${noteId}-aciklama`}
          onChange={(event) => setField("authorNote", event.target.value)}
        />
        <p id={`${noteId}-aciklama`} className="text-sm text-muted-foreground">
          {t.form.noteHint}
        </p>
      </div>
    </>
  );
}
