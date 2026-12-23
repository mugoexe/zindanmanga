import { describe, expect, it } from "vitest";
import { pickPromo, promosAllowed } from "@/lib/promos";

const now = new Date("2026-12-24T12:00:00Z");
const later = new Date(now.getTime() + 60_000);

describe("tanıtım kuralları", () => {
  it("premium okura ve +18 esere gösterilmez", () => {
    expect(promosAllowed(null, "GENERAL", now)).toBe(true);
    expect(promosAllowed({ premiumUntil: null }, "AGE_16", now)).toBe(true);
    expect(promosAllowed({ premiumUntil: later }, "GENERAL", now)).toBe(false);
    expect(promosAllowed({ premiumUntil: now }, "GENERAL", now)).toBe(true);
    expect(promosAllowed(null, "AGE_18", now)).toBe(false);
  });

  it("aynı sayfa aynı kartı seçer, liste boşsa kart yok", () => {
    const items = ["a", "b", "c"];
    expect(pickPromo(items, "sayfa-1")).toBe(pickPromo(items, "sayfa-1"));
    expect(
      new Set(["x", "y", "z", "w"].map((s) => pickPromo(items, s))).size,
    ).toBeGreaterThan(1);
    expect(pickPromo([], "sayfa-1")).toBeNull();
  });
});
