"use client";

import { cn } from "cn";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { srcSet } from "@/components/reader/page-image";
import type { StripPage } from "@/components/reader/page-strip";
import { useReaderProgress } from "@/components/reader/reader-progress";
import { useReaderSettings } from "@/components/reader/use-reader-settings";
import { useRefreshOnError } from "@/components/reader/visual-pages";
import { Button } from "@/components/ui/button";
import {
  keyStep,
  pageToPosition,
  positionToPage,
  spreadOf,
  spreads,
  swipeStep,
  tapStep,
} from "@/lib/paged-reader";
import { FINISHED } from "@/lib/reading-position";
import tr from "@/messages/tr.json";

const t = tr.reader;

// Çift sayfa yalnızca iki sayfanın okunur sığdığı genişlikte açılır.
const WIDE = "(min-width: 1024px)";
// Sonraki sayfalar çevrilmeden indirilir; veri tasarrufunda yalnızca biri.
const PRELOAD = 3;
const SAVE_DELAY = 1500;
const ZOOM = 2;
// Bundan az kıpırdayan basış dokunma sayılır.
const TAP_SLOP = 10;

function subscribeWide(onChange: () => void) {
  const query = matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function Frame({
  page,
  label,
  priority,
  saver,
  half,
  onError,
}: {
  page: StripPage;
  label: string;
  priority: boolean;
  saver: boolean;
  half: boolean;
  onError: () => void;
}) {
  // Uzun sayfa parçalı gelir: parçalar alt alta, kutu içinde kaydırılır.
  const isLong = page.segments.length > 1;
  return (
    <div
      className={cn(
        "flex h-full min-w-0 items-center justify-center",
        half ? "w-1/2" : "w-full",
        isLong && "block overflow-y-auto",
      )}
    >
      {page.segments.map((segment, index) => {
        const shown = saver
          ? { ...segment, variants: segment.variants.slice(0, 1) }
          : segment;
        const sizes = half ? "50vw" : "(min-width: 768px) 720px, 100vw";
        return (
          <picture key={index} className={isLong ? "block" : "contents"}>
            <source
              type="image/avif"
              srcSet={srcSet(shown, "avif")}
              sizes={sizes}
            />
            <img
              src={shown.variants.at(-1)?.webp}
              srcSet={srcSet(shown, "webp")}
              sizes={sizes}
              width={segment.width}
              height={segment.height}
              alt={index === 0 ? label : ""}
              fetchPriority={priority && index === 0 ? "high" : undefined}
              decoding="async"
              draggable={false}
              onError={onError}
              className={cn(
                isLong
                  ? "block h-auto w-full"
                  : "max-h-full w-auto max-w-full object-contain",
              )}
            />
          </picture>
        );
      })}
    </div>
  );
}

/**
 * Manga için sayfa sayfa okuyucu. Tek sayfa veya geniş ekranda karşılıklı iki
 * sayfa; sağdan sola ya da soldan sağa. Ok tuşları, kenara dokunma, kaydırma
 * ve düğmelerle çevrilir; yakınlaştırınca sürüklenir.
 */

/** Hareket azaltmayı seçen okur için kaydırma anlık olur. */
function scrollBehavior(): ScrollBehavior {
  return matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}
export function PagedPages({
  pages,
  initialSettings,
}: {
  pages: StripPage[];
  initialSettings: string;
}) {
  const { settings } = useReaderSettings(initialSettings);
  const { direction } = settings;
  const saver = settings.saver === "on";
  const isWide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE).matches,
    () => false,
  );
  const groups = spreads(pages.length, settings.spread === "double" && isWide);
  const progress = useReaderProgress();
  const onError = useRefreshOnError();
  const stage = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState({ on: false, x: 0, y: 0 });
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pointer = useRef<{
    x: number;
    y: number;
    zoomX: number;
    zoomY: number;
  }>(null);

  const current = spreadOf(groups, page);
  const [first, last] = groups[current] ?? [0, 0];

  function flush() {
    clearTimeout(timer.current);
    if (pending.current === null) return;
    progress.save(pending.current);
    pending.current = null;
  }

  function remember(lastPage: number) {
    const position = pageToPosition(lastPage, pages.length);
    progress.show(Math.round(position / 10));
    pending.current = position;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }

  function go(step: number) {
    const target = current + step;
    if (target < 0) return;
    const group = groups[target];
    if (!group) {
      // Son sayfadan sonra bölüm sonu: sonraki bölüm ve yorumlar.
      document
        .getElementById("bolum-sonu")
        ?.scrollIntoView({ behavior: scrollBehavior() });
      return;
    }
    setPage(group[0]);
    setZoom({ on: false, x: 0, y: 0 });
    remember(group[1]);
  }

  // Kalınan sayfa yalnızca tarayıcıda bilinir (misafirde yerel kayıt).
  const resume = useEffectEvent(() => {
    // Dikey okumadan geçilince sayfa aşağıda kalmış olabilir.
    if ((stage.current?.getBoundingClientRect().top ?? 0) < 0) {
      stage.current?.scrollIntoView({ block: "start" });
    }
    const saved = progress.getInitial();
    const start = positionToPage(saved, pages.length);
    progress.show(Math.round(pageToPosition(start, pages.length) / 10));
    if (start === 0 || saved >= FINISHED) return;
    setPage(start);
    toast(t.resumed, {
      action: {
        label: t.toTop,
        onClick: () => {
          setPage(0);
          remember(0);
        },
      },
    });
  });
  const flushOnLeave = useEffectEvent(flush);
  useEffect(() => {
    // Sunucu çizimiyle aynı başlar, kalınan yere bir kare sonra geçilir.
    const frame = requestAnimationFrame(resume);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushOnLeave();
    };
    addEventListener("pagehide", flushOnLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("pagehide", flushOnLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      flushOnLeave();
    };
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey) return;
    if (event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable], dialog")) {
      return;
    }
    // Okur aşağıda yorumlardaysa oklar sayfayı çevirmesin.
    const box = stage.current?.getBoundingClientRect();
    if (!box || box.bottom < innerHeight / 2 || box.top > innerHeight / 2) {
      return;
    }
    const step = keyStep(event.key, direction);
    if (step === 0) return;
    event.preventDefault();
    go(step);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    addEventListener("keydown", listener);
    return () => removeEventListener("keydown", listener);
  }, []);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    pointer.current = {
      x: event.clientX,
      y: event.clientY,
      zoomX: zoom.x,
      zoomY: zoom.y,
    };
    if (zoom.on) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || !zoom.on) return;
    setZoom({
      on: true,
      x: start.zoomX + event.clientX - start.x,
      y: start.zoomY + event.clientY - start.y,
    });
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    pointer.current = null;
    if (!start || zoom.on) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      const step = swipeStep(dx, direction);
      if (step !== 0) return go(step);
    }
    if (Math.abs(dx) > TAP_SLOP || Math.abs(dy) > TAP_SLOP) return;
    const box = event.currentTarget.getBoundingClientRect();
    const step = tapStep((event.clientX - box.left) / box.width, direction);
    if (step !== 0) go(step);
  }

  const toggleZoom = () => setZoom((value) => ({ on: !value.on, x: 0, y: 0 }));
  const counter =
    first === last
      ? t.paged.counter.replace("{current}", String(first + 1))
      : t.paged.counterSpread
          .replace("{from}", String(first + 1))
          .replace("{to}", String(last + 1));
  // Sağdan sola okurken sol düğme ilerletir.
  const leftStep = direction === "rtl" ? 1 : -1;
  const label = (step: number) =>
    step === 1 && current === groups.length - 1
      ? t.paged.end
      : step === 1
        ? t.paged.next
        : t.paged.previous;
  const shown = pages.slice(first, last + 1);
  const upcoming = pages.slice(last + 1, last + 1 + (saver ? 1 : PRELOAD));

  return (
    <section aria-label={t.paged.pages} aria-describedby="sayfa-yardim">
      <p id="sayfa-yardim" className="sr-only">
        {t.paged.help}
      </p>
      <div
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (pointer.current = null)}
        onDoubleClick={toggleZoom}
        className={cn(
          "relative h-[calc(100dvh-9rem)] min-h-80 scroll-mt-16 overflow-hidden select-none",
          zoom.on ? "cursor-grab touch-none" : "touch-pan-y",
        )}
      >
        <div
          className={cn(
            "flex h-full items-center justify-center transition-transform duration-150",
            // Sağdan sola okunan kitapta ilk sayfa sağda durur.
            direction === "rtl" && "flex-row-reverse",
          )}
          style={
            zoom.on
              ? {
                  transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${ZOOM})`,
                }
              : undefined
          }
        >
          {shown.map((item, index) => (
            <Frame
              key={item.id}
              page={item}
              label={tr.reader.page.replace(
                "{number}",
                String(first + index + 1),
              )}
              priority={first === 0}
              saver={saver}
              half={shown.length > 1}
              onError={onError}
            />
          ))}
        </div>
      </div>
      {/* Sonraki sayfalar görünmeden iner, çevirince beklenmez. */}
      <div hidden>
        {upcoming.map((item) =>
          item.segments.map((segment, index) => (
            <picture key={`${item.id}-${index}`}>
              <source
                type="image/avif"
                srcSet={srcSet(segment, "avif")}
                sizes="(min-width: 768px) 720px, 100vw"
              />
              <img
                src={segment.variants.at(-1)?.webp}
                srcSet={srcSet(segment, "webp")}
                sizes="(min-width: 768px) 720px, 100vw"
                alt=""
              />
            </picture>
          )),
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 px-4 sm:px-6">
        <Button
          variant="outline"
          size="icon"
          aria-label={label(leftStep)}
          disabled={leftStep === -1 && current === 0}
          onClick={() => go(leftStep)}
        >
          <ChevronLeftIcon />
        </Button>
        <div className="flex items-center gap-2">
          <p aria-live="polite" className="text-sm tabular-nums">
            {counter.replace("{total}", String(pages.length))}
          </p>
          <Button
            variant="ghost"
            size="icon"
            aria-label={zoom.on ? t.paged.zoomOut : t.paged.zoomIn}
            aria-pressed={zoom.on}
            onClick={toggleZoom}
          >
            {zoom.on ? <ZoomOutIcon /> : <ZoomInIcon />}
          </Button>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label={label(-leftStep)}
          disabled={-leftStep === -1 && current === 0}
          onClick={() => go(-leftStep)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </section>
  );
}
