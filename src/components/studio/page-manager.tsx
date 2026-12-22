"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  deletePageAction,
  reorderPagesAction,
  saveChapterDetailsAction,
} from "@/app/studyo/page-actions";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import { formErrorMessage } from "@/components/forms/form-error";
import { useAction } from "@/components/forms/use-action";
import { PageStrip } from "@/components/reader/page-strip";
import { LockDialog, lockSummary } from "@/components/studio/lock-dialog";
import { PublishDialog } from "@/components/studio/publish-dialog";
import {
  postJson,
  usePageUploads,
  type UploadItem,
} from "@/components/studio/use-page-uploads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ChapterStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format-date";
import { PAGE_TYPES } from "@/lib/page-limits";
import { isZip, readZip, ZipError } from "@/lib/zip-import";
import { AUTHOR_NOTE_MAX, CHAPTER_TITLE_MAX } from "@/lib/validators/chapter";
import tr from "@/messages/tr.json";
import type { StudioPage } from "@/server/chapter-pages";

const t = tr.chapter;
const p = tr.chapter.pages;
const POLL_MS = 3000;
const PAGE_DRAG = "application/x-zindan-sayfa";

const pageLabel = (template: string, number: number) =>
  template.replace("{number}", String(number));

const errorText = (code?: string | null) =>
  (code && (p.errors as Record<string, string>)[code]) ||
  p.errors.PROCESSING_FAILED;

export type ManagedChapter = {
  id: string;
  workId: string;
  number: number;
  title: string;
  authorNote: string;
  status: ChapterStatus;
  publishAt: Date | null;
  unlockAt: Date | null;
  unlockPrice: number | null;
};

export function PageManager({
  chapter,
  initialPages,
}: {
  chapter: ManagedChapter;
  initialPages: StudioPage[];
}) {
  const [pages, setPages] = useState(initialPages);
  const [previewing, setPreviewing] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const refresh = useCallback(async () => {
    const result = await postJson<{ pages: StudioPage[] }>(
      "/api/chapters/pages/list",
      { chapterId: chapter.id },
    );
    if (result.pages) setPages(result.pages);
  }, [chapter.id]);

  const uploads = usePageUploads(chapter.id, () => void refresh());
  const zips = useZipImport(uploads.add, setAnnouncement);

  // İşlenen sayfa varken durum yoklanır, hepsi bitince durur.
  const working = pages.some(
    ({ status }) => status === "UPLOADED" || status === "PROCESSING",
  );
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => void refresh(), POLL_MS);
    return () => clearTimeout(timer);
  }, [working, pages, refresh]);

  useEffect(() => {
    if (!uploads.busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploads.busy]);

  const details = useDetails(chapter);
  const ready = pages.filter(
    (
      page,
    ): page is StudioPage & { segments: NonNullable<StudioPage["segments"]> } =>
      page.segments !== null,
  );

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
          <Button
            variant="outline"
            aria-expanded={previewing}
            onClick={() => setPreviewing((open) => !open)}
          >
            {previewing ? p.closePreview : p.preview}
          </Button>
          <LockDialog
            chapterId={chapter.id}
            unlockAt={chapter.unlockAt}
            unlockPrice={chapter.unlockPrice}
          />
          <PublishDialog
            chapterId={chapter.id}
            status={chapter.status}
            publishAt={chapter.publishAt}
            flush={details.flush}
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

      {details.form}

      {previewing ? (
        <section aria-labelledby="onizleme" className="mt-10">
          <h2 id="onizleme" className="mb-4 text-xl font-semibold">
            {p.previewTitle}
          </h2>
          {ready.length > 0 ? (
            <PageStrip pages={ready} />
          ) : (
            <p className="text-muted-foreground">{p.previewEmpty}</p>
          )}
        </section>
      ) : (
        <section aria-labelledby="sayfalar" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="sayfalar" className="text-xl font-semibold">
              {p.title}
            </h2>
            <p className="text-sm text-muted-foreground">
              {p.count.replace("{count}", String(pages.length))}
            </p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{p.lead}</p>

          <DropZone onFiles={zips.add} opening={zips.opening} />
          <UploadList
            items={uploads.items}
            onRetry={uploads.retry}
            onDismiss={uploads.dismiss}
          />
          <PageList
            chapterId={chapter.id}
            pages={pages}
            setPages={setPages}
            refresh={refresh}
            announce={setAnnouncement}
          />
        </section>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}

/** Başlık ve yazar notu; yayımlamadan önce kaydedilmemiş hâli yazılır. */
function useDetails(chapter: ManagedChapter) {
  const titleId = useId();
  const noteId = useId();
  const [title, setTitle] = useState(chapter.title);
  const [note, setNote] = useState(chapter.authorNote);
  const [dirty, setDirty] = useState(false);
  const { pending, disabled, run } = useAction();

  const input = { id: chapter.id, title, authorNote: note };
  const flush = async () => {
    if (!dirty) return true;
    const result = await saveChapterDetailsAction(input);
    if (result.error) return false;
    setDirty(false);
    return true;
  };

  const form = (
    <form
      className="mt-8 grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => saveChapterDetailsAction(input),
          () => {
            setDirty(false);
            toast.success(p.details.saved);
          },
        );
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={titleId}>{t.form.title}</Label>
        <Input
          id={titleId}
          value={title}
          placeholder={t.form.titlePlaceholder}
          maxLength={CHAPTER_TITLE_MAX}
          autoComplete="off"
          onChange={(event) => {
            setTitle(event.target.value);
            setDirty(true);
          }}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={noteId}>{t.form.note}</Label>
        <Textarea
          id={noteId}
          value={note}
          maxLength={AUTHOR_NOTE_MAX}
          rows={3}
          onChange={(event) => {
            setNote(event.target.value);
            setDirty(true);
          }}
        />
      </div>
      <div>
        <Button type="submit" disabled={disabled || !dirty}>
          {pending ? tr.auth.working : p.details.save}
        </Button>
      </div>
    </form>
  );
  return { form, flush };
}

const z = p.zip;

/**
 * Bırakılan ZIP arşivleri tarayıcıda açılır, içindeki görseller normal
 * yükleme kuyruğuna girer. Arşivler sırayla açılır, sayfa sırası korunur.
 */
function useZipImport(
  addFiles: (files: File[]) => void,
  announce: (text: string) => void,
) {
  const [opening, setOpening] = useState(false);
  const queue = useRef(Promise.resolve());

  async function open(zip: File) {
    setOpening(true);
    announce(z.opening);
    try {
      const { files, skipped } = await readZip(zip);
      if (files.length > 0) addFiles(files);
      const added = z.added
        .replace("{name}", zip.name)
        .replace("{count}", String(files.length));
      announce(added);
      if (skipped.length === 0) {
        toast.success(added);
        return;
      }
      const shown = skipped
        .slice(0, 5)
        .map(({ name, reason }) => `${name}: ${z.reasons[reason]}`);
      if (skipped.length > 5) {
        shown.push(z.more.replace("{count}", String(skipped.length - 5)));
      }
      toast.warning(
        `${added} ${z.skipped.replace("{count}", String(skipped.length))}`,
        { description: shown.join("\n"), duration: 15_000 },
      );
    } catch (error) {
      const code = error instanceof ZipError ? error.code : "NOT_ZIP";
      const message = `${zip.name}: ${z.errors[code]}`;
      announce(message);
      toast.error(message);
    } finally {
      setOpening(false);
    }
  }

  function add(files: File[]) {
    const images = files.filter((file) => !isZip(file));
    if (images.length > 0) addFiles(images);
    for (const zip of files.filter(isZip)) {
      queue.current = queue.current.then(() => open(zip));
    }
  }

  return { add, opening };
}

function DropZone({
  onFiles,
  opening,
}: {
  onFiles: (files: File[]) => void;
  opening: boolean;
}) {
  const inputId = useId();
  const [over, setOver] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(false);
        onFiles([...event.dataTransfer.files]);
      }}
      className={`mt-4 rounded-lg border-2 border-dashed p-8 text-center ${
        over ? "border-primary bg-accent" : "border-border"
      }`}
    >
      <p>
        {p.drop}{" "}
        <label
          htmlFor={inputId}
          className="cursor-pointer rounded-sm font-medium underline underline-offset-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          {p.choose}
          <input
            aria-describedby={`${inputId}-zip`}
            id={inputId}
            type="file"
            multiple
            accept={[...PAGE_TYPES, ".zip", "application/zip"].join(",")}
            className="sr-only"
            onChange={(event) => {
              onFiles([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
        </label>
      </p>
      <p id={`${inputId}-zip`} className="mt-2 text-sm text-muted-foreground">
        {opening ? z.opening : z.hint}
      </p>
    </div>
  );
}

function UploadList({
  items,
  onRetry,
  onDismiss,
}: {
  items: UploadItem[];
  onRetry: (key: string) => void;
  onDismiss: (key: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={p.upload.title} className="mt-4">
      <ul className="grid gap-2">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2 text-sm"
          >
            <span className="min-w-0 flex-1 truncate font-medium">
              {item.name}
            </span>
            {item.state === "failed" ? (
              <>
                <span role="alert" className="text-destructive">
                  {errorText(item.error)}
                </span>
                {item.error === "UPLOAD_FAILED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onRetry(item.key)}
                  >
                    {p.upload.retry}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onDismiss(item.key)}
                >
                  {p.upload.dismiss}
                </Button>
              </>
            ) : (
              <>
                <span className="text-muted-foreground">
                  {item.state === "uploading"
                    ? p.upload.uploading.replace(
                        "{percent}",
                        String(Math.round(item.progress * 100)),
                      )
                    : item.state === "finishing"
                      ? p.upload.finishing
                      : p.upload.waiting}
                </span>
                <progress
                  value={item.progress}
                  max={1}
                  aria-label={item.name}
                  className="h-2 w-24 accent-primary"
                />
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PageList({
  chapterId,
  pages,
  setPages,
  refresh,
  announce,
}: {
  chapterId: string;
  pages: StudioPage[];
  setPages: (pages: StudioPage[]) => void;
  refresh: () => Promise<void>;
  announce: (text: string) => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<string | null>(null);
  const focusDirection = useRef<"up" | "down">("up");

  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    // Taşınan sayfa uca vardıysa o yöndeki düğme kapanır; öteki odak alır.
    const up = buttons.current.get(`${id}-up`);
    const down = buttons.current.get(`${id}-down`);
    const preferred = focusDirection.current === "up" ? up : down;
    (preferred && !preferred.disabled
      ? preferred
      : up?.disabled
        ? down
        : up
    )?.focus();
  });

  async function save(next: StudioPage[]) {
    const previous = pages;
    setPages(next);
    const result = await reorderPagesAction({
      chapterId,
      pageIds: next.map(({ id }) => id),
    });
    if (result.error) {
      toast.error(formErrorMessage(result.error));
      setPages(previous);
      await refresh();
    }
  }

  function move(from: number, to: number, focus?: "up" | "down") {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    const [page] = next.splice(from, 1);
    if (!page) return;
    next.splice(to, 0, page);
    if (focus) {
      focusAfter.current = page.id;
      focusDirection.current = focus;
    }
    announce(pageLabel(p.moved, to + 1));
    void save(next);
  }

  if (pages.length === 0) {
    return <p className="mt-6 text-muted-foreground">{p.empty}</p>;
  }

  return (
    <>
      <p className="mt-6 text-sm text-muted-foreground">{p.orderHint}</p>
      <ol className="mt-3 grid gap-2">
        {pages.map((page, index) => {
          const number = index + 1;
          const thumb = page.segments?.[0]?.variants[0];
          return (
            <li
              key={page.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(PAGE_DRAG, page.id);
                event.dataTransfer.effectAllowed = "move";
                setDragged(page.id);
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes(PAGE_DRAG)) {
                  event.preventDefault();
                }
              }}
              onDrop={(event) => {
                const id = event.dataTransfer.getData(PAGE_DRAG);
                if (!id) return;
                event.preventDefault();
                setDragged(null);
                move(
                  pages.findIndex((candidate) => candidate.id === id),
                  index,
                );
              }}
              className={`flex items-center gap-3 rounded-md border border-border bg-card p-2 ${
                dragged === page.id ? "opacity-50" : ""
              }`}
            >
              <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted">
                {thumb && (
                  // Küçük önizleme: imzalı adres, en küçük sürüm.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumb.webp}
                    alt=""
                    width={48}
                    height={64}
                    loading="lazy"
                    className="size-full object-cover object-top"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{pageLabel(p.page, number)}</p>
                <p
                  className={`text-sm ${
                    page.status === "FAILED"
                      ? "text-destructive"
                      : "text-muted-foreground"
                  }`}
                >
                  {page.status === "FAILED"
                    ? errorText(page.error)
                    : p.status[page.status]}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={pageLabel(p.up, number)}
                  disabled={index === 0}
                  ref={(element) => {
                    if (element) buttons.current.set(`${page.id}-up`, element);
                  }}
                  onClick={() => move(index, index - 1, "up")}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={pageLabel(p.down, number)}
                  disabled={index === pages.length - 1}
                  ref={(element) => {
                    if (element)
                      buttons.current.set(`${page.id}-down`, element);
                  }}
                  onClick={() => move(index, index + 1, "down")}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <ConfirmDelete
                  trigger={
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={pageLabel(p.delete, number)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  }
                  title={p.deleteTitle}
                  text={pageLabel(p.deleteText, number)}
                  confirm={p.deleteConfirm}
                  action={() => deletePageAction(chapterId, page.id)}
                  onDeleted={() => {
                    toast.success(p.deleted);
                    setPages(pages.filter(({ id }) => id !== page.id));
                  }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
