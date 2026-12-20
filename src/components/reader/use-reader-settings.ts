import { useSyncExternalStore } from "react";
import {
  parseReaderSettings,
  READER_COOKIE,
  readerCookie,
  type ReaderSettings,
} from "@/lib/reader-settings";

const listeners = new Set<() => void>();
// Çerez kapalıysa seçim en azından sekme açıkken geçerli kalır.
let chosen: string | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Çerez yalnızca /oku altında görünür. Başka sayfadan istemci geçişinde adres
// henüz değişmemiş olabilir; o an sunucunun okuduğu değer geçerlidir.
function readCookie(): string | undefined {
  const prefix = `${READER_COOKIE}=`;
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith(prefix));
  return cookie?.slice(prefix.length) ?? chosen;
}

/** `initial`: sunucunun çerezden okuduğu değer, ilk çizim onunla aynı olur. */
export function useReaderSettings(initial: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => readCookie() ?? initial,
    () => initial,
  );
  const settings = parseReaderSettings(raw);

  function change(next: Partial<ReaderSettings>) {
    const cookie = readerCookie({ ...settings, ...next });
    chosen = cookie.slice(READER_COOKIE.length + 1, cookie.indexOf(";"));
    document.cookie = cookie;
    listeners.forEach((listener) => listener());
  }
  return { settings, change };
}
