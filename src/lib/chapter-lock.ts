// Zamanlı kilit: bölüm yayında ve listede görünür, açılış anına dek okunamaz.
// Faz 8'de jetonla erken açma buraya eklenecek (okurun hakkı da sorulacak).
export const LOCK_MAX_DAYS = 90;

/** Kilit sürüyorsa açılış anı, sürmüyorsa null. */
export function lockedUntil(
  unlockAt: Date | null | undefined,
  now = Date.now(),
): Date | null {
  return unlockAt && unlockAt.getTime() > now ? unlockAt : null;
}
