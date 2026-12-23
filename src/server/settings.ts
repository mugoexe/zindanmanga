import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { DEFAULT_FEE_PERCENT, FEE_PERCENT_MAX } from "@/lib/tips";

// Yöneticinin değiştirdiği ayarlar. Satır yoksa buradaki varsayılan geçer.
const DEFAULTS = {
  /** Yeni yazarın ilk bölümü moderatör onayından geçer. Yayından önce açılmalı. */
  firstChapterReview: false,
  /** Jeton harcamasından platformun aldığı yüzde (0-50). Yeni kayıtlara uygulanır. */
  platformFeePercent: DEFAULT_FEE_PERCENT,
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
    platformFeePercent:
      Number.isInteger(saved.platformFeePercent) &&
      Number(saved.platformFeePercent) >= 0 &&
      Number(saved.platformFeePercent) <= FEE_PERCENT_MAX
        ? Number(saved.platformFeePercent)
        : DEFAULTS.platformFeePercent,
  };
}

/** Verilmeyen ayar değişmez. */
export async function saveSettings(
  adminId: string,
  changes: Partial<Settings>,
): Promise<void> {
  const before = await getSettings();
  const settings = { ...before, ...changes };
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
