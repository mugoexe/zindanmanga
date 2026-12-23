import { describe, expect, it } from "vitest";
import { earningRange } from "@/lib/earning-period";

describe("kazanç dönemi", () => {
  it("ay sınırı Türkiye saatine göre", () => {
    // 1 Ocak 01:00 TSİ = 31 Aralık 22:00 UTC: yerelde Ocak.
    const now = new Date("2026-12-31T22:00:00Z");
    expect(earningRange("bu-ay", now)).toEqual({
      from: new Date("2026-12-31T21:00:00Z"),
      to: new Date("2027-01-31T21:00:00Z"),
    });
    expect(earningRange("gecen-ay", now)).toEqual({
      from: new Date("2026-11-30T21:00:00Z"),
      to: new Date("2026-12-31T21:00:00Z"),
    });
    expect(earningRange("tumu", now)).toEqual({});
  });
});
