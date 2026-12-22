import { describe, expect, it } from "vitest";
import { chapterLock } from "@/lib/chapter-lock";
import { chapterLockSchema } from "@/lib/validators/chapter";

const now = Date.parse("2026-12-24T12:00:00Z");
const later = new Date(now + 60_000);
const earlier = new Date(now - 60_000);

describe("chapterLock", () => {
  it("kilit yoksa ya da tarih geçtiyse bölüm açık", () => {
    expect(chapterLock({ unlockAt: null, unlockPrice: null }, now)).toBeNull();
    expect(
      chapterLock({ unlockAt: earlier, unlockPrice: null }, now),
    ).toBeNull();
    // Erken erişim bitti: fiyat artık sorulmaz.
    expect(chapterLock({ unlockAt: earlier, unlockPrice: 30 }, now)).toBeNull();
  });

  it("zamanlı kilit, erken erişim ve kalıcı ücretli bölüm", () => {
    expect(chapterLock({ unlockAt: later, unlockPrice: null }, now)).toEqual({
      until: later,
      price: null,
    });
    expect(chapterLock({ unlockAt: later, unlockPrice: 30 }, now)).toEqual({
      until: later,
      price: 30,
    });
    expect(chapterLock({ unlockAt: null, unlockPrice: 30 }, now)).toEqual({
      until: null,
      price: 30,
    });
  });
});

describe("chapterLockSchema", () => {
  it("fiyat 1 ile 500 arası tam sayı, verilmezse null", () => {
    const parse = (unlockPrice: unknown) =>
      chapterLockSchema.safeParse({ unlockAt: null, unlockPrice });
    expect(parse(1).success).toBe(true);
    expect(parse(500).success).toBe(true);
    expect(parse(0).success).toBe(false);
    expect(parse(501).success).toBe(false);
    expect(parse(2.5).success).toBe(false);
    expect(parse("10").success).toBe(false);
    expect(chapterLockSchema.parse({ unlockAt: null }).unlockPrice).toBeNull();
  });
});
