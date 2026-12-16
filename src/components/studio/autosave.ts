export type SaveOutcome =
  "saved" | "failed" | "conflict" | "signedOut" | "rejected" | "gone";
export type SaveStatus = SaveOutcome | "dirty" | "saving";

interface Options {
  save: (overwrite: boolean) => Promise<SaveOutcome>;
  onStatus: (status: SaveStatus) => void;
  /** Yazmaya ara verince beklenen süre. */
  delay?: number;
  /** Hiç ara verilmese de en geç bu sürede kaydedilir. */
  maxWait?: number;
  retryDelay?: number;
}

/**
 * Aynı anda tek kayıt yürütür, o sırada yazılanı sonrakine bırakır. Yalnızca
 * bağlantı hatasında kendiliğinden yeniden dener. Çakışmada yazar seçene dek
 * durur.
 */
export function createAutosave({
  save,
  onStatus,
  delay = 800,
  maxWait = 10_000,
  retryDelay = 5_000,
}: Options) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirtySince: number | null = null;
  let running: Promise<boolean> | null = null;
  let conflicted = false;

  function schedule(wait: number): void {
    clearTimeout(timer);
    timer = setTimeout(() => void saveOnce(), wait);
  }

  function scheduleNext(): void {
    if (dirtySince === null) return;
    const left = dirtySince + maxWait - Date.now();
    schedule(Math.max(0, Math.min(delay, left)));
  }

  async function run(overwrite: boolean): Promise<boolean> {
    clearTimeout(timer);
    dirtySince = null;
    onStatus("saving");
    const outcome = await save(overwrite);
    if (outcome === "saved") {
      conflicted = false;
      onStatus(dirtySince === null ? "saved" : "dirty");
      scheduleNext();
      return true;
    }
    dirtySince ??= Date.now();
    conflicted = outcome === "conflict";
    onStatus(outcome);
    if (outcome === "failed") schedule(retryDelay);
    return false;
  }

  function saveOnce(overwrite = false): Promise<boolean> {
    running ??= run(overwrite).finally(() => {
      running = null;
    });
    return running;
  }

  return {
    changed(): void {
      dirtySince ??= Date.now();
      if (conflicted || running) return;
      onStatus("dirty");
      scheduleNext();
    },
    /** Bekleyen her şeyi hemen kaydeder. Kaydedilemeyen kaldıysa false döner. */
    async flush(): Promise<boolean> {
      if (running) await running;
      while (dirtySince !== null) {
        if (conflicted || !(await saveOnce())) return false;
      }
      return true;
    },
    /** Çakışmada "buradaki hâli kaydet" seçimi. */
    async overwrite(): Promise<boolean> {
      if (running) await running;
      return saveOnce(true);
    },
    hasUnsaved: (): boolean => dirtySince !== null || running !== null,
  };
}
