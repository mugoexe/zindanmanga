import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("yönetici rol verir, duyuru yayımlar; okur yönetime giremez", async ({
  browser,
  page,
}) => {
  test.setTimeout(60_000);
  const [admin, user] = await Promise.all([
    createUser({ role: "ADMIN" }),
    createUser({}),
  ]);
  const { page: a, main } = await openAsStaff(browser, admin.email, "/admin");
  await expect(main.getByText("açık şikâyet")).toBeVisible();

  await a.goto(`/admin/kullanicilar?q=${user.username}`);
  await main.getByRole("link", { name: "Deniz" }).click();
  await expect(main.getByText(user.email)).toBeVisible();
  await main.getByLabel("Rol").selectOption("Moderatör");
  await main.getByRole("button", { name: "Rolü kaydet" }).click();
  await expect(a.getByText("Rol güncellendi")).toBeVisible();
  await expect(main.getByText("Rol değişti")).toBeVisible();

  const text = `Bakım ${randomUUID().slice(0, 6)}`;
  await a.goto("/admin/duyurular");
  await main.getByLabel("Bağlantı (isteğe bağlı)").fill("//kotu.example");
  await main.getByLabel("Duyuru metni").fill(text);
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(main.getByText("Site içi yol veya https")).toBeVisible();
  await main.getByLabel("Bağlantı (isteğe bağlı)").fill("/kesfet");
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(a.getByText("Duyuru yayımlandı")).toBeVisible();

  await page.goto("/");
  const banner = page.getByRole("complementary", { name: "Duyuru" });
  await expect(banner.getByRole("link", { name: text })).toHaveAttribute(
    "href",
    "/kesfet",
  );

  await a
    .getByRole("listitem")
    .filter({ hasText: text })
    .getByRole("button", { name: "Kaldır" })
    .click();
  await expect(a.getByText("Duyuru kaldırıldı")).toBeVisible();
  // Kaldırma önbelleği hemen düşürür; yük altında ilk yenileme yine de eski
  // yanıtla yarışabilir, kısa süre yeniden bakılır.
  await expect(async () => {
    await page.reload();
    await expect(page.getByText(text)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });

  // Yeni moderatör kurmadan ekip ekranına giremez; okur yönetimi hiç göremez.
  const reader = await (await browser.newContext()).newPage();
  await reader.goto("/giris?sonra=/admin");
  await fillSignIn(reader, user.email);
  await expect(reader.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );
  await reader.goto("/moderasyon");
  await expect(reader).toHaveURL("/hesap/guvenlik?iki-asama=gerekli");
});

// Faz 8 Blok E: yazar ödeme talebi açar, yönetici ödendi işaretler,
// mutabakat defterin tuttuğunu gösterir.
test("yazar ödeme talebi açar, yönetici öder, mutabakat tutar", async ({
  browser,
  page,
}) => {
  const [author, reader, admin] = await Promise.all([
    createUser({}),
    createUser({}),
    createUser({ role: "ADMIN" }),
  ]);
  // Okur 250 jetonluk bahşiş vermiş gibi: harcama, bahşiş ve kazanç birlikte.
  await db.wallet.create({
    data: {
      userId: reader.id,
      balance: 0,
      transactions: {
        create: [
          {
            kind: "ADJUSTMENT",
            amount: 250,
            balanceAfter: 250,
            key: `e2e:in:${reader.id}`,
          },
        ],
      },
    },
  });
  const spend = await db.walletTx.create({
    data: {
      userId: reader.id,
      kind: "SPEND",
      amount: -250,
      balanceAfter: 0,
      key: `e2e:tip:${reader.id}`,
    },
  });
  const tip = await db.tip.create({
    data: {
      senderId: reader.id,
      authorId: author.id,
      amount: 250,
      walletTxId: spend.id,
    },
  });
  await db.authorEarning.create({
    data: {
      authorId: author.id,
      source: "TIP",
      gross: 250,
      feePercent: 20,
      fee: 50,
      net: 200,
      walletTxId: spend.id,
      tipId: tip.id,
    },
  });

  await page.goto("/giris?sonra=/studyo/kazanc");
  await fillSignIn(page, author.email);
  await expect(page).toHaveURL("/studyo/kazanc");
  const studio = page.getByRole("main");
  await studio.getByLabel("Talep tutarı (jeton)").fill("150");
  await studio.getByRole("button", { name: "Ödeme talebi aç" }).click();
  await expect(page.getByText("Ödeme talebin alındı")).toBeVisible();
  await expect(studio.getByText("İncelemede")).toBeVisible();

  const { page: a, main } = await openAsStaff(
    browser,
    admin.email,
    "/admin/odemeler",
  );
  await expect(main.getByText(author.email)).toBeVisible();
  await main.getByLabel("Ödeme referansı (isteğe bağlı)").fill("DEKONT-42");
  await main.getByRole("button", { name: "Ödendi olarak işaretle" }).click();
  await expect(a.getByText("Talep ödendi olarak işaretlendi")).toBeVisible();

  await a.goto("/admin/mutabakat");
  await expect(main.getByText("Uyuşmuyor")).toHaveCount(0);
  await expect(main.getByText("Tutuyor").first()).toBeVisible();

  await page.reload();
  await expect(studio.getByText("Ödendi", { exact: true })).toBeVisible();
  await expect(studio.getByText("Ödeme referansı: DEKONT-42")).toBeVisible();
});

// Faz 8 Blok F: yönetici tanıtım kartı yayımlar; okur eser sayfasında
// görür, premium okur görmez.
test("tanıtım kartı okura görünür, premium okura görünmez", async ({
  browser,
  page,
}) => {
  const [admin, author, member] = await Promise.all([
    createUser({ role: "ADMIN" }),
    createUser({}),
    createUser({}),
  ]);
  await db.user.update({
    where: { id: member.id },
    data: { premiumUntil: new Date(Date.now() + 86_400_000) },
  });
  await db.promo.updateMany({
    where: { endedAt: null },
    data: { endedAt: new Date() },
  });
  const slug = `tanitim-${randomUUID()}`;
  const now = new Date();
  await db.work.create({
    data: {
      authorId: author.id,
      title: "Kış Masalı",
      slug,
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
    },
  });

  const { page: a, main } = await openAsStaff(
    browser,
    admin.email,
    "/admin/tanitimlar",
  );
  await main.getByLabel("Başlık").fill("Kış seçkisi");
  await main.getByLabel("Kısa metin").fill("Yeni eserler keşfet sayfasında.");
  await main.getByLabel("Bağlantı").fill("/kesfet");
  await main.getByLabel("Yer").selectOption("Eser sayfası");
  await main.getByRole("button", { name: "Kartı yayımla" }).click();
  await expect(a.getByText("Tanıtım kartı yayımlandı")).toBeVisible();

  await page.goto(`/eser/${slug}`);
  const promo = page.getByRole("complementary", { name: "Tanıtım" });
  await expect(promo.getByRole("link", { name: "Kış seçkisi" })).toBeVisible();
  await expect(promo).toHaveAttribute("data-promo", "WORK_PAGE");

  await page.goto(`/giris?sonra=/eser/${slug}`);
  await fillSignIn(page, member.email);
  await expect(page).toHaveURL(`/eser/${slug}`);
  await expect(page.getByRole("heading", { name: "Kış Masalı" })).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Tanıtım" }),
  ).toHaveCount(0);
});
