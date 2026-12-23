import { describe, expect, it } from "vitest";
import { computeStreak, earnedBadges, istanbulDay } from "@/lib/reading-streak";

const day = (date: string) => new Date(`${date}T00:00:00Z`);

describe("Türkiye günü", () => {
  it("gece yarısından sonrasını yeni güne sayar", () => {
    // 21:30 UTC, İstanbul'da ertesi gün 00:30.
    expect(istanbulDay(new Date("2026-12-22T21:30:00Z"))).toEqual(
      day("2026-12-23"),
    );
    expect(istanbulDay(new Date("2026-12-22T20:59:00Z"))).toEqual(
      day("2026-12-22"),
    );
  });
});

describe("okuma serisi", () => {
  const now = new Date("2026-12-23T09:00:00Z");

  it("bugüne ya da düne kadar süren seriyi sayar", () => {
    const days = ["2026-12-21", "2026-12-22", "2026-12-23"].map(day);
    expect(computeStreak(days, now)).toEqual({ current: 3, longest: 3 });
    expect(computeStreak(days.slice(0, 2), now)).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("atlanan gün seriyi sıfırlar, en uzun seri kalır", () => {
    const days = [
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-20",
    ].map(day);
    expect(computeStreak(days, now)).toEqual({ current: 0, longest: 4 });
  });

  it("sırasız ve tekrarlı günleri doğru sayar, boş liste sıfır", () => {
    const days = ["2026-12-23", "2026-12-22", "2026-12-23"].map(day);
    expect(computeStreak(days, now)).toEqual({ current: 2, longest: 2 });
    expect(computeStreak([], now)).toEqual({ current: 0, longest: 0 });
  });
});

describe("rozetler", () => {
  const none = {
    readingDays: 0,
    longestStreak: 0,
    worksStarted: 0,
    comments: 0,
    publishedWorks: 0,
    premium: false,
  };

  it("hiç etkinlik yoksa rozet yok", () => {
    expect(earnedBadges(none)).toEqual([]);
  });

  it("eşikleri sırasıyla verir", () => {
    expect(
      earnedBadges({
        ...none,
        worksStarted: 10,
        longestStreak: 7,
        comments: 1,
        publishedWorks: 1,
        premium: true,
      }),
    ).toEqual([
      "firstRead",
      "tenWorks",
      "streak7",
      "commenter",
      "author",
      "premium",
    ]);
    expect(
      earnedBadges({ ...none, worksStarted: 9, longestStreak: 30 }),
    ).toEqual(["firstRead", "streak7", "streak30"]);
  });
});
