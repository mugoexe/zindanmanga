"use client";

import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ReaderProgressContext } from "@/components/reader/reader-progress";
import { ReaderSettingsMenu } from "@/components/reader/reader-settings-menu";
import { useReaderSettings } from "@/components/reader/use-reader-settings";
import { isPaged } from "@/lib/reader-settings";
import { useReadingPosition } from "@/components/reader/use-reading-position";
import {
  findGuestProgress,
  readGuestStore,
  saveGuestProgress,
} from "@/lib/guest-progress";
import tr from "@/messages/tr.json";

const t = tr.reader;

const THEME_CLASS = {
  site: undefined,
  light: "reader-light",
  sepia: "reader-sepia",
  dark: "reader-dark",
};

interface ChapterRef {
  id: string;
  number: number;
}

/** Okuma ekranının çerçevesi. Metin sunucuda hazırlanır, `children` ile gelir. */
export function Reader({
  work,
  chapter,
  next,
  isSignedIn,
  initialPosition,
  initialSettings,
  heading,
  children,
  footer,
  visual = false,
  workType,
}: {
  work: { slug: string; title: string };
  chapter: ChapterRef;
  next: ChapterRef | null;
  isSignedIn: boolean;
  initialPosition: number;
  initialSettings: string;
  heading: React.ReactNode;
  children: React.ReactNode;
  footer: React.ReactNode;
  /** Görsel bölüm: sayfalar okuma sütununu kenardan kenara doldurur. */
  visual?: boolean;
  /** Görsel bölümün okunuşunu (sayfa sayfa ya da dikey) belirler. */
  workType: string;
}) {
  const text = useRef<HTMLDivElement>(null);
  const none = useRef<HTMLDivElement>(null);
  const [pagedPercent, setPagedPercent] = useState(0);
  const { settings, change } = useReaderSettings(initialSettings);
  const { size, font, leading } = settings;
  const themeClass = THEME_CLASS[settings.theme];
  // Sayfa sayfa okumada kaydırma izlenmez, yeri okuyucu bildirir.
  const paged = visual && isPaged(settings.mode, workType);
  // Okuma biçimi değişince yeni okuyucu en son kaydedilen yerden açılır.
  const latest = useRef<number | null>(null);

  function getInitial() {
    if (latest.current !== null) return latest.current;
    if (isSignedIn) return initialPosition;
    const saved = findGuestProgress(readGuestStore(), work.slug);
    return saved?.chapter.id === chapter.id ? saved.position : 0;
  }

  function save(position: number) {
    latest.current = position;
    if (!isSignedIn) {
      saveGuestProgress(work.slug, { chapter, next, position });
      return;
    }
    // keepalive: sekme kapanırken de ulaşır. Ulaşmazsa okuma bölünmez.
    fetch("/api/progress", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chapterId: chapter.id, position }),
      keepalive: true,
    }).catch(() => undefined);
  }

  const scrolled = useReadingPosition(paged ? none : text, {
    // Görsellerin ölçüsü önceden bilinir, yazı ayarları boyu değiştirmez.
    layoutKey: visual ? "visual" : `${size} ${font} ${leading}`,
    getInitial,
    save,
    onResume() {
      toast(t.resumed, {
        action: { label: t.toTop, onClick: () => scrollTo({ top: 0 }) },
      });
    },
  });

  const percent = paged ? pagedPercent : scrolled;

  // Tarayıcıdan sayılır: önden yüklenen ama açılmayan bölüm sayılmasın.
  useEffect(() => {
    fetch("/api/views", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chapterId: chapter.id }),
      keepalive: true,
    }).catch(() => undefined);
  }, [chapter.id]);

  return (
    <div
      className={cn(
        "flex flex-1 flex-col bg-background text-foreground",
        themeClass,
      )}
    >
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href={`/eser/${work.slug}`}
            className="flex min-w-0 items-center gap-2 rounded-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeftIcon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{work.title}</span>
          </Link>
          <ReaderSettingsMenu
            settings={settings}
            onChange={change}
            themeClass={themeClass}
            visual={visual}
            paged={paged}
          />
        </div>
        <div
          role="progressbar"
          aria-label={t.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="absolute inset-x-0 -bottom-px h-0.5"
        >
          <div
            className="h-full origin-left bg-primary"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
      </header>
      <main
        className={cn(
          "mx-auto w-full flex-1 py-10 sm:py-14",
          paged
            ? "max-w-6xl"
            : visual
              ? "max-w-[720px]"
              : "max-w-2xl px-5 sm:px-6",
        )}
      >
        <div className={visual ? "px-5 sm:px-6" : undefined}>{heading}</div>
        <div
          ref={text}
          className="scroll-mt-20"
          style={
            {
              fontSize: `${Number(size) / 16}rem`,
              "--reader-leading": leading,
              "--reader-font":
                font === "sans"
                  ? "var(--font-bricolage)"
                  : "var(--font-literata)",
            } as React.CSSProperties
          }
        >
          <ReaderProgressContext
            value={{ getInitial, save, show: setPagedPercent }}
          >
            {children}
          </ReaderProgressContext>
        </div>
        <div
          id="bolum-sonu"
          className={cn("scroll-mt-20", visual && "px-5 sm:px-6")}
        >
          {footer}
        </div>
      </main>
    </div>
  );
}
