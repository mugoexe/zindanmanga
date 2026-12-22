import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createAddress } from "@/server/addresses";
import { FakeIyzico } from "../fake-iyzico";
import { resetDatabase } from "./reset";

// Faz 8 Blok A: cüzdan, değiştirilemez hareket kaydı ve jeton satın alma.

vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return {
    env: {
      ...actual.env,
      IYZICO_BASE_URL: "http://iyzico.test",
      IYZICO_API_KEY: "sahte-api",
      IYZICO_SECRET_KEY: "sahte-gizli",
    },
  };
});
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
const sent = vi.hoisted(() => [] as { subject: string; text: string }[]);
vi.mock("@/lib/mail", () => ({
  sendMail: vi.fn(async (mail: { subject: string; text: string }) => {
    sent.push(mail);
  }),
}));

const {
  confirmTokenPurchase,
  expirePendingPurchases,
  getOwnPurchase,
  startTokenPurchase,
} = await import("@/server/token-purchases");
const { creditTokens, getBalance, listWalletTx, spendTokens } =
  await import("@/server/wallet");
const { POST: webhook } = await import("@/app/api/odeme/iyzico/bildirim/route");
const { webhookSignature } = await import("@/lib/payments/iyzico");
const { exportUserData } = await import("@/server/data-export");

let fake: FakeIyzico;
let reader: { id: string; email: string };

afterAll(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  sent.length = 0;
  fake = new FakeIyzico("http://iyzico.test");
  vi.stubGlobal("fetch", fake.fetch);
  reader = await db.user.create({
    data: { name: "okur", email: "okur@example.com", username: "okur" },
    select: { id: true, email: true },
  });
  await createAddress(reader.id, {
    label: "Ev",
    fullName: "Ada Nur Yılmaz",
    phone: "05321234567",
    city: "İzmir",
    district: "Bornova",
    line: "Kazımdirik Mah. 1. Sok. No: 3",
    postalCode: undefined,
    isDefault: true,
  });
});

async function started(packId = "jeton-100") {
  const result = await startTokenPurchase(
    reader,
    { packId, acceptWaiver: true },
    "10.0.0.1",
  );
  expect(result.error).toBeNull();
  const token = result.url!.split("/").at(-1)!;
  const purchase = await db.tokenPurchase.findUniqueOrThrow({
    where: { paymentToken: token },
  });
  return { token, purchase };
}

/** Bakiye her zaman hareketlerin toplamıdır. */
async function expectConsistent(userId: string) {
  const sum = await db.walletTx.aggregate({
    where: { userId },
    _sum: { amount: true },
  });
  expect(await getBalance(userId)).toBe(sum._sum.amount ?? 0);
}

describe("jeton satın alma", () => {
  it("ödeme doğrulanınca jeton bir kez yüklenir, onay e-postası gider", async () => {
    const { token, purchase } = await started();
    expect(purchase).toMatchObject({
      status: "PENDING",
      tokens: 100,
      priceKurus: 2990,
      termsVersion: "2026-12-23",
    });
    expect(purchase.waiverAcceptedAt).not.toBeNull();
    // iyzico'ya sanal ürün olarak gider, kargo adresi yok.
    fake.pay(token);
    await Promise.all([
      confirmTokenPurchase(token),
      confirmTokenPurchase(token),
      confirmTokenPurchase(token),
    ]);
    await confirmTokenPurchase(token);
    expect(await getBalance(reader.id)).toBe(100);
    const txs = await db.walletTx.findMany({ where: { userId: reader.id } });
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({
      kind: "PURCHASE",
      amount: 100,
      balanceAfter: 100,
      purchaseId: purchase.id,
    });
    expect(
      await db.tokenPurchase.findUniqueOrThrow({ where: { id: purchase.id } }),
    ).toMatchObject({ status: "PAID", expiresAt: null });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toContain("100 jeton");
    expect(sent[0]!.text).toContain("cayma hakkının bulunmadığını");
    await expectConsistent(reader.id);
  });

  it("onaysız, bilinmeyen paketle ya da adressiz satın alma başlamaz", async () => {
    expect(
      (
        await startTokenPurchase(
          reader,
          { packId: "jeton-100", acceptWaiver: false },
          "10.0.0.1",
        )
      ).error,
    ).toMatchObject({ code: "WAIVER_REQUIRED" });
    expect(
      (
        await startTokenPurchase(
          reader,
          { packId: "bedava", acceptWaiver: true },
          "10.0.0.1",
        )
      ).error,
    ).toMatchObject({ code: "INVALID_INPUT" });
    await db.address.deleteMany();
    expect(
      (
        await startTokenPurchase(
          reader,
          { packId: "jeton-100", acceptWaiver: true },
          "10.0.0.1",
        )
      ).error,
    ).toMatchObject({ code: "ADDRESS_REQUIRED" });
    expect(await db.tokenPurchase.count()).toBe(0);
  });

  it("başarısız ödeme iptal eder; süresi dolan iptal olur, sonradan gelen ödeme yine yüklenir", async () => {
    const failed = await started();
    fake.pay(failed.token, "FAILURE");
    await confirmTokenPurchase(failed.token);
    expect(
      (
        await db.tokenPurchase.findUniqueOrThrow({
          where: { id: failed.purchase.id },
        })
      ).status,
    ).toBe("CANCELLED");

    const late = await started("jeton-350");
    expect(
      await expirePendingPurchases(new Date(Date.now() + 60 * 60_000)),
    ).toBe(1);
    expect(
      (
        await db.tokenPurchase.findUniqueOrThrow({
          where: { id: late.purchase.id },
        })
      ).status,
    ).toBe("CANCELLED");
    fake.pay(late.token);
    await confirmTokenPurchase(late.token);
    expect(
      await db.tokenPurchase.findUniqueOrThrow({
        where: { id: late.purchase.id },
      }),
    ).toMatchObject({ status: "PAID", cancelledAt: null });
    expect(await getBalance(reader.id)).toBe(350);
  });

  it("yanlış tutar yüklenmez, ödeme numarası iade için kaydedilir", async () => {
    const { token, purchase } = await started();
    fake.pay(token);
    fake.tampered.set(token, { paidKurus: 1 });
    await confirmTokenPurchase(token);
    const saved = await db.tokenPurchase.findUniqueOrThrow({
      where: { id: purchase.id },
    });
    expect(saved.status).toBe("PENDING");
    expect(saved.paymentRef).toBe(fake.sessions.get(token)!.paymentId);
    expect(await getBalance(reader.id)).toBe(0);
  });

  it("tek bildirim adresi: jeton ödemesinin bildirimi de işlenir", async () => {
    const { token, purchase } = await started();
    fake.pay(token);
    const body = {
      iyziEventType: "CHECKOUT_FORM_AUTH",
      iyziPaymentId: 1,
      token,
      paymentConversationId: purchase.id,
      status: "SUCCESS",
      merchantId: 1,
    };
    const response = await webhook(
      new Request("http://localhost/api/odeme/iyzico/bildirim", {
        method: "POST",
        headers: {
          "x-iyz-signature-v3": webhookSignature("sahte-gizli", body),
        },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(200);
    expect(await getBalance(reader.id)).toBe(100);
  });

  it("başkasının satın alma sonucu görünmez (IDOR)", async () => {
    const { purchase } = await started();
    const stranger = await db.user.create({
      data: { name: "y", email: "y@example.com", username: "yabanci" },
    });
    expect(await getOwnPurchase(stranger.id, purchase.id)).toBeNull();
    expect(await getOwnPurchase(reader.id, purchase.id)).not.toBeNull();
  });
});

describe("cüzdan", () => {
  async function fund(amount: number) {
    await db.$transaction((tx) =>
      creditTokens(tx, {
        userId: reader.id,
        amount,
        kind: "ADJUSTMENT",
        key: `test:${amount}:${Math.random()}`,
      }),
    );
  }

  it("aynı anda gelen harcamalar bakiyeyi eksiye düşürmez", async () => {
    await fund(100);
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        spendTokens({ userId: reader.id, amount: 30, key: `bolum:${index}` }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(
      results.filter((r) => !r.ok && r.reason === "INSUFFICIENT"),
    ).toHaveLength(5);
    expect(await getBalance(reader.id)).toBe(10);
    await expectConsistent(reader.id);
    const after = await db.walletTx.findMany({
      where: { userId: reader.id, kind: "SPEND" },
      orderBy: { id: "asc" },
    });
    expect(after.map((tx) => tx.balanceAfter).sort((a, b) => b - a)).toEqual([
      70, 40, 10,
    ]);
  });

  it("aynı anahtarla ikinci harcama ücret almaz", async () => {
    await fund(100);
    const key = "bolum:abc";
    const results = await Promise.all([
      spendTokens({ userId: reader.id, amount: 20, key }),
      spendTokens({ userId: reader.id, amount: 20, key }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      reason: "DUPLICATE",
    });
    expect(await getBalance(reader.id)).toBe(80);
    await expectConsistent(reader.id);
  });

  it("cüzdanı olmayan okur harcayamaz; sıfır ya da eksi tutar reddedilir", async () => {
    expect(
      await spendTokens({ userId: reader.id, amount: 1, key: "x" }),
    ).toEqual({ ok: false, reason: "INSUFFICIENT" });
    await expect(
      spendTokens({ userId: reader.id, amount: -5, key: "y" }),
    ).rejects.toThrow();
  });

  it("hareket kaydı değiştirilemez ve silinemez; bakiye eksiye yazılamaz", async () => {
    await fund(50);
    const tx = await db.walletTx.findFirstOrThrow({
      where: { userId: reader.id },
    });
    await expect(
      db.walletTx.update({ where: { id: tx.id }, data: { amount: 5000 } }),
    ).rejects.toThrow();
    await expect(
      db.walletTx.delete({ where: { id: tx.id } }),
    ).rejects.toThrow();
    await expect(
      db.wallet.update({
        where: { userId: reader.id },
        data: { balance: -1 },
      }),
    ).rejects.toThrow();
    expect(await getBalance(reader.id)).toBe(50);
  });

  it("hareketler yeniden eskiye sayfalanır; başkasınınki görünmez", async () => {
    for (let i = 1; i <= 23; i += 1) await fund(i);
    const first = await listWalletTx(reader.id);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]!.amount).toBe(23);
    const second = await listWalletTx(reader.id, first.next!);
    expect(second.items.map((item) => item.amount)).toEqual([3, 2, 1]);
    expect(second.next).toBeNull();
    const stranger = await db.user.create({
      data: { name: "y", email: "y@example.com", username: "yabanci" },
    });
    expect((await listWalletTx(stranger.id)).items).toHaveLength(0);
    // Başkasının imleci başka okurun sayfasını açmaz.
    expect((await listWalletTx(stranger.id, first.next!)).items).toHaveLength(
      0,
    );
  });

  it("veri dışa aktarımında cüzdan ve satın almalar var", async () => {
    const { token } = await started();
    fake.pay(token);
    await confirmTokenPurchase(token);
    const data = await exportUserData(reader.id);
    expect(data.wallet?.balance).toBe(100);
    expect(data.wallet?.transactions).toHaveLength(1);
    expect(data.wallet?.purchases[0]).toMatchObject({
      amount: 100,
      status: "PAID",
    });
  });
});
