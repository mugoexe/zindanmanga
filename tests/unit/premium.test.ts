import { describe, expect, it } from "vitest";
import { extendPremium, isPremium, premiumOpens } from "@/lib/premium";

const now = new Date("2026-12-24T12:00:00Z");
const day = 24 * 60 * 60 * 1000;

describe("premium süresi", () => {
  it("bitmiş ya da hiç olmayan üyelik bugünden başlar", () => {
    expect(extendPremium(null, 30, now)).toEqual({
      startsAt: now,
      endsAt: new Date(now.getTime() + 30 * day),
    });
    const past = new Date(now.getTime() - day);
    expect(extendPremium(past, 30, now).startsAt).toEqual(now);
  });

  it("süren üyeliğin bitişine eklenir", () => {
    const later = new Date(now.getTime() + 5 * day);
    expect(extendPremium(later, 30, now)).toEqual({
      startsAt: later,
      endsAt: new Date(later.getTime() + 30 * day),
    });
  });

  it("premium yalnızca fiyatsız erken erişimi açar", () => {
    const member = { premiumUntil: new Date(now.getTime() + day) };
    const until = new Date(now.getTime() + 2 * day);
    expect(isPremium(member, now)).toBe(true);
    expect(isPremium({ premiumUntil: now }, now)).toBe(false);
    expect(premiumOpens({ until, price: null }, member, now)).toBe(true);
    expect(premiumOpens({ until, price: 10 }, member, now)).toBe(false);
    expect(premiumOpens({ until: null, price: 10 }, member, now)).toBe(false);
    expect(premiumOpens({ until, price: null }, null, now)).toBe(false);
  });
});
