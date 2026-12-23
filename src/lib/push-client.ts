// Tarayıcı tarafı: service worker'ın bildirim aboneliği. Service worker yalnızca
// canlı derlemede kayıtlıdır, geliştirmede tarayıcı bildirimi desteklenmez.

export async function pushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window))
    return null;
  if (process.env.NODE_ENV !== "production")
    return (await navigator.serviceWorker.getRegistration()) ?? null;
  // İlk ziyarette kayıt bu sayfayla aynı anda başlar; yinelenen kayıt aynı
  // nesneyi hemen döner. Abone olmadan önce `ready` beklenmeli.
  // Kayıt engellenirse (gizli pencere, kurumsal ayar) söz hiç bitmeyebilir.
  return Promise.race([
    navigator.serviceWorker.register("/sw.js"),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
  ]);
}

/** Beklemeden bakar; service worker hiç kayıtlı değilse abonelik de yoktur. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Sunucunun verdiği base64url açık anahtarı tarayıcının beklediği biçime çevirir. */
export function applicationServerKey(
  base64url: string,
): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
