import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  FINISHED,
  toPosition,
  toScroll,
  type TextBox,
} from "@/lib/reading-position";

const SAVE_DELAY = 1500;
// Birkaç satırlık ilerleme için sayfa kendiliğinden kaymasın.
const STARTED = 20;

function measure(text: HTMLElement): TextBox {
  const { top, bottom } = text.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(text).scrollMarginTop) || 0;
  return {
    start: top + scrollY - margin,
    end: bottom + scrollY - innerHeight,
  };
}

/**
 * Okunan yeri izler: açılışta kalınan yere götürür, kaydırma durunca veya
 * sayfadan çıkılınca `save` çağırır. Dönen değer okunan yüzdedir.
 */
export function useReadingPosition(
  ref: RefObject<HTMLElement | null>,
  {
    getInitial,
    save,
    onResume,
    layoutKey,
  }: {
    getInitial: () => number;
    save: (position: number) => void;
    onResume: () => void;
    /** Metnin boyunu değiştiren ayarlar. Değişince okur yerini kaybetmez. */
    layoutKey: string;
  },
): number {
  const [percent, setPercent] = useState(0);
  const position = useRef<number | null>(null);
  const readInitial = useEffectEvent(getInitial);
  const savePosition = useEffectEvent(save);
  const notifyResume = useEffectEvent(onResume);

  const lastLayout = useRef(layoutKey);
  useLayoutEffect(() => {
    const text = ref.current;
    if (!text || lastLayout.current === layoutKey) return;
    lastLayout.current = layoutKey;
    if (!position.current) return;
    scrollTo({ top: toScroll(position.current, measure(text)) });
  }, [ref, layoutKey]);

  useEffect(() => {
    const text = ref.current;
    if (!text) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Yoruma giden bağlantı (#yorumlar) okuru sona atlatır. Kaldığı yere
    // kendisi dönene dek yeri değişmez.
    let skipAfter = location.hash ? (position.current ?? readInitial()) : null;

    const flush = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = undefined;
      savePosition(position.current ?? 0);
    };
    const update = () => {
      // Başka sayfaya geçerken metin gizlenir ve ölçüsü sıfır olur. O anda
      // gelen kaydırma olayı kalınan yeri bozmasın.
      if (text.getClientRects().length === 0) return;
      const now = toPosition(scrollY, measure(text));
      setPercent(Math.round(now / 10));
      if (skipAfter !== null && now > skipAfter) return;
      skipAfter = null;
      position.current = now;
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    // Next.js yeni sayfada önce başa kaydırır, bir kare sonra yerine gidilir.
    const frame = requestAnimationFrame(() => {
      // Sayfa gizlenip yeniden gösterildiyse son bilinen yer geçerlidir.
      const target = position.current ?? readInitial();
      const top = toScroll(target, measure(text));
      // Tarayıcı yeri zaten geri getirdiyse (yenileme, geri tuşu) dokunulmaz.
      const isThere = Math.abs(top - scrollY) < innerHeight / 4;
      if (!location.hash && target > STARTED && target < FINISHED && !isThere) {
        scrollTo({ top });
        notifyResume();
      }
      update();
      addEventListener("scroll", update, { passive: true });
      addEventListener("resize", update);
      addEventListener("pagehide", flush);
      document.addEventListener("visibilitychange", onVisibility);
    });

    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [ref]);

  return percent;
}
