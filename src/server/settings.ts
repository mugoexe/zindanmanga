import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";

// Yöneticinin değiştirdiği ayarlar. Satır yoksa buradaki varsayılan geçer.
const DEFAULTS = {
  /** Yeni yazarın ilk bölümü moderatör onayından geçer. Yayından önce açılmalı. */
  firstChapterReview: false,
};

export type Settings = typeof DEFAULTS;

export async function getSettings(): Promise<Settings> {
  const rows = await db.siteSetting.findMany();
  const saved = Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  return {
    firstChapterReview:
      typeof saved.firstChapterReview === "boolean"
        ? saved.firstChapterReview
        : DEFAULTS.firstChapterReview,
  };
}

export async function saveSettings(
  adminId: string,
  settings: Settings,
): Promise<void> {
  const before = await getSettings();
  await db.$transaction(
    Object.entries(settings).map(([key, value]) =>
      db.siteSetting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      }),
    ),
  );
  await recordAudit(adminId, "SETTING_CHANGED", "SETTING", undefined, {
    from: before,
    to: settings,
  });
}
