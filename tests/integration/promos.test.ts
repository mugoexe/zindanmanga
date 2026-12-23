import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetDatabase } from "./reset";

// Faz 8 Blok F: ev içi tanıtım kartları.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { createPromo, endPromo, getActivePromos, listPromos } =
  await import("@/server/promos");

let adminId: string;
const input = {
  title: "Yeni dönem",
  body: "Kış seçkisi yayında.",
  href: "/kesfet",
  placement: "WORK_PAGE" as const,
};

beforeEach(async () => {
  await resetDatabase();
  ({ id: adminId } = await db.user.create({
    data: { name: "yonetici", email: "yonetici@example.com", role: "ADMIN" },
  }));
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

describe("tanıtım kartı", () => {
  it("yere göre listelenir, bitince kaybolur, kararlar denetimde", async () => {
    await createPromo({ id: adminId }, input);
    await createPromo({ id: adminId }, { ...input, placement: "CHAPTER_END" });
    const work = await getActivePromos("WORK_PAGE");
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({ title: "Yeni dönem", href: "/kesfet" });

    expect((await endPromo({ id: adminId }, work[0]!.id)).error).toBeNull();
    expect(await getActivePromos("WORK_PAGE")).toHaveLength(0);
    expect(await getActivePromos("CHAPTER_END")).toHaveLength(1);
    // Bitmiş kart yeniden bitirilemez.
    expect((await endPromo({ id: adminId }, work[0]!.id)).error?.code).toBe(
      "NOT_FOUND",
    );
    expect((await listPromos()).map((item) => item.isActive)).toEqual([
      true,
      false,
    ]);
    const actions = await db.auditLog.findMany({
      where: { targetType: "PROMO" },
      orderBy: { id: "asc" },
      select: { action: true },
    });
    expect(actions.map((row) => row.action)).toEqual([
      "PROMO_CREATED",
      "PROMO_CREATED",
      "PROMO_ENDED",
    ]);
  });
});
