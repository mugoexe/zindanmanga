const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Örnek veri gibi işlemler canlı veritabanında çalışmasın diye kullanılır. */
export function assertLocalDatabase(
  url: string | undefined,
  nodeEnv: string | undefined,
): void {
  if (nodeEnv === "production") {
    throw new Error("Bu komut canlı ortamda çalışmaz.");
  }
  if (!url || !URL.canParse(url)) {
    throw new Error("DATABASE_URL tanımlı veya geçerli değil.");
  }
  const { hostname, searchParams } = new URL(url);
  // `?host=` parametresi adresteki sunucunun yerine geçer.
  if (!LOCAL_HOSTS.has(hostname) || searchParams.has("host")) {
    throw new Error("Bu komut yalnızca yerel veritabanında çalışır.");
  }
}
