"use client";

import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { ReaderSettingsMenu } from "@/components/reader/reader-settings-menu";
import { useReaderSettings } from "@/components/reader/use-reader-settings";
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
}) {
  const text = useRef<HTMLDivElement>(null);
  const { settings, change } = useReaderSettings(initialSettings);
  const { size, font, leading } = settings;
  const themeClass = THEME_CLASS[settings.theme];

  const percent = useReadingPosition(text, {
    // Görsellerin ölçüsü önceden bilinir, yazı ayarları boyu değiştirmez.
    layoutKey: visual ? "visual" : `${size} ${font} ${leading}`,
    getInitial() {
      if (isSignedIn) return initialPosition;
      const saved = findGuestProgress(readGuestStore(), work.slug);
      return saved?.chapter.id === chapter.id ? saved.position : 0;
    },
    save(position) {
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
    },
    onResume() {
      toast(t.resumed, {
        action: { label: t.toTop, onClick: () => scrollTo({ top: 0 }) },
      });
    },
  });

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
          visual ? "max-w-[720px]" : "max-w-2xl px-5 sm:px-6",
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
          {children}
        </div>
        <div className={visual ? "px-5 sm:px-6" : undefined}>{footer}</div>
      </main>
    </div>
  );
}
