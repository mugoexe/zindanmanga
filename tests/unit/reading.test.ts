import { lockedUntil } from "@/lib/chapter-lock";
import { chapterLockSchema } from "@/lib/validators/chapter";
import { describe, expect, it } from "vitest";
import { ageOn } from "@/lib/age";
import {
  isPaged,
  parseReaderSettings,
  READER_COOKIE,
  readerCookie,
} from "@/lib/reader-settings";
import { toPosition, toScroll } from "@/lib/reading-position";
import { birthDateSchema } from "@/lib/validators/reading";

describe("yaş hesabı", () => {
  const now = new Date("2026-12-16T12:00:00Z");

  it.each([
    ["2008-12-16", 18],
    ["2008-12-17", 17],
    ["2009-01-01", 17],
    ["2008-11-30", 18],
  ])("%s doğumlu %d yaşında", (birthDate, age) => {
    expect(ageOn(birthDate, now)).toBe(age);
  });

  it("gün Türkiye saatine göre değişir", () => {
    // UTC'de hâlâ 15 Aralık, Türkiye'de 16 Aralık.
    expect(ageOn("2008-12-16", new Date("2026-12-15T21:30:00Z"))).toBe(18);
    expect(ageOn("2008-12-16", new Date("2026-12-15T20:30:00Z"))).toBe(17);
  });

  it.each(["", "2008-02-30", "16.12.2008", "1800-01-01", "2999-01-01"])(
    "geçersiz tarih cevap sayılmaz: %j",
    (birthDate) => {
      expect(birthDateSchema.safeParse({ birthDate }).success).toBe(false);
    },
  );
});

describe("okuma görünümü", () => {
  it("çerezden aynen geri gelir", () => {
    const settings = {
      theme: "sepia",
      size: "22",
      font: "sans",
      leading: "1.5",
      saver: "on",
      direction: "ltr",
      spread: "double",
      mode: "scroll",
    } as const;
    const value = readerCookie(settings).match(/=([^;]*);/)?.[1];
    expect(readerCookie(settings)).toContain(`${READER_COOKIE}=`);
    expect(parseReaderSettings(value)).toEqual(settings);
  });

  it("veri tasarrufu alanı olmayan eski çerez kapalı sayılır", () => {
    expect(parseReaderSettings("dark_18_serif_2").saver).toBe("off");
  });

  it("okuma biçimi esere göre seçilir, okurun tercihi türün önüne geçer", () => {
    expect(isPaged("auto", "MANGA")).toBe(true);
    expect(isPaged("auto", "WEBTOON")).toBe(false);
    expect(isPaged("auto", "MANHUA")).toBe(false);
    expect(isPaged("paged", "WEBTOON")).toBe(true);
    expect(isPaged("scroll", "MANGA")).toBe(false);
    expect(parseReaderSettings("dark_18_serif_2_on_rtl_single").mode).toBe(
      "auto",
    );
  });

  it("yön ve sayfa düzeni olmayan eski çerez sağdan sola, tek sayfa açar", () => {
    expect(parseReaderSettings("dark_18_serif_2_on")).toMatchObject({
      saver: "on",
      direction: "rtl",
      spread: "single",
    });
  });

  it("bozuk çerezde yalnızca tanınmayan alan varsayılana döner", () => {
    const defaults = parseReaderSettings();
    expect(defaults).toEqual({
      theme: "site",
      size: "20",
      font: "serif",
      leading: "1.75",
      saver: "off",
      direction: "rtl",
      spread: "single",
      mode: "auto",
    });
    expect(parseReaderSettings("dark_999_<script>_2")).toEqual({
      ...defaults,
      theme: "dark",
      leading: "2",
    });
  });
});

describe("okunan yer", () => {
  const box = { start: 200, end: 1200 };

  it("kaydırma ile oran birbirine çevrilir, sınır aşılmaz", () => {
    expect(toPosition(0, box)).toBe(0);
    expect(toPosition(700, box)).toBe(500);
    expect(toPosition(5000, box)).toBe(1000);
    expect(toScroll(500, box)).toBe(700);
  });

  it("ekrana sığan metin, sonu görününce biter", () => {
    expect(toPosition(0, { start: 200, end: -50 })).toBe(1000);
    expect(toPosition(0, { start: 200, end: 100 })).toBe(0);
  });
});

describe("zamanlı kilit", () => {
  const now = Date.UTC(2026, 11, 21, 12);
  const day = 24 * 60 * 60 * 1000;

  it("açılış anına dek kilitli, sonra açık", () => {
    const at = new Date(now + 60_000);
    expect(lockedUntil(at, now)).toEqual(at);
    expect(lockedUntil(at, now + 60_000)).toBeNull();
    expect(lockedUntil(null, now)).toBeNull();
  });

  it("tarih gelecekte ve en çok 90 gün sonra olmalı, null kilidi kaldırır", () => {
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    expect(chapterLockSchema.safeParse({ unlockAt: at(day) }).success).toBe(
      true,
    );
    expect(chapterLockSchema.safeParse({ unlockAt: null }).success).toBe(true);
    expect(chapterLockSchema.safeParse({ unlockAt: at(-60_000) }).success).toBe(
      false,
    );
    expect(
      chapterLockSchema.safeParse({ unlockAt: at(91 * day) }).success,
    ).toBe(false);
    expect(chapterLockSchema.safeParse({ unlockAt: "yarın" }).success).toBe(
      false,
    );
  });
});
