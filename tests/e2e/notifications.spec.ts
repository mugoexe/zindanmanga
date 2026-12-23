import { createHmac, randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContextOptions,
} from "@playwright/test";
import { appEnv } from "../../playwright.config";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function openAs(
  browser: Browser,
  email: string,
  path: string,
  options?: BrowserContextOptions,
) {
  const page = await (await browser.newContext(options)).newPage();
  await page.goto(`/giris?sonra=${path}`);
  await fillSignIn(page, email);
  await expect(page).toHaveURL(path);
  return {
    page,
    main: page.getByRole("main"),
    bell: page.getByRole("banner").getByRole("link", { name: /^Bildirimler/ }),
  };
}

async function createWork(authorId: string) {
  const now = new Date();
  const slug = `kopru-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId,
      title: "Asma Köprü",
      slug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "",
          status: "PUBLISHED",
          publishedAt: now,
          text: {
            create: {
              content: {
                type: "doc",
                content: Array.from({ length: 60 }, (_, i) => ({
                  type: "paragraph",
                  content: [
                    { type: "text", text: `Satır ${i}. ${"Sis. ".repeat(40)}` },
                  ],
                })),
              },
            },
          },
        },
      },
    },
    include: { chapters: true },
  });
  return { id: work.id, slug, chapterId: work.chapters[0]?.id ?? "" };
}

test("takip, bildirim ve okundu", async ({ browser }) => {
  test.setTimeout(60_000);
  const [author, reader] = await Promise.all([createUser({}), createUser({})]);
  const work = await createWork(author.id);

  const profile = `/yazar/${author.username}`;
  const r = await openAs(browser, reader.email, profile);
  await r.main.getByRole("button", { name: "Takip et" }).click();
  await expect(
    r.main.getByRole("button", { name: "Takibi bırak" }),
  ).toBeVisible();
  await expect(r.main.getByText("1 takipçi")).toBeVisible();
  await r.page.goto(`/eser/${work.slug}`);
  await r.main.getByRole("button", { name: "Takip et" }).click();
  await expect(
    r.main.getByRole("button", { name: "Takibi bırak" }),
  ).toBeVisible();

  const a = await openAs(browser, author.email, "/bildirimler");
  await expect(a.bell).toHaveAccessibleName("Bildirimler, 1 okunmamış");
  await a.main.getByRole("link", { name: /Deniz seni takip etmeye/ }).click();
  await expect(a.page).toHaveURL(`/yazar/${reader.username}`);
  await expect(a.bell).toHaveAccessibleName("Bildirimler");
  // Kendi eserinde takip düğmesi yoktur.
  await a.page.goto(`/eser/${work.slug}`);
  await expect(a.main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(a.main.getByLabel("Yorumun")).toBeVisible();
  await expect(a.main.getByRole("button", { name: "Takip et" })).toHaveCount(0);
});

test("yanıt bildirimi yoruma götürür, kalınan yeri bozmaz", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const [author, reader] = await Promise.all([createUser({}), createUser({})]);
  const work = await createWork(author.id);
  const place = { workId: work.id, chapterId: work.chapterId };
  await db.readingProgress.create({
    data: { userId: reader.id, ...place, position: 300 },
  });
  await db.comment.create({
    data: { userId: reader.id, ...place, body: "Köprü neden sallanıyor?" },
  });
  const path = `/oku/${work.slug}/${work.chapterId}`;
  const a = await openAs(browser, author.email, path);
  await a.main.getByRole("button", { name: "Yanıtla" }).click();
  await a.main.getByLabel("Yanıtın").fill("Sekizinci bölümde anlaşılacak.");
  await a.main.getByRole("button", { name: "Yanıtı gönder" }).click();
  await expect(a.page.getByText("Yanıtın yayımlandı")).toBeVisible();

  const r = await openAs(browser, reader.email, "/bildirimler");
  await r.main.getByRole("link", { name: /yorumuna yanıt verdi/ }).click();
  await expect(r.page).toHaveURL(/\?yorum=.*#yorumlar$/);
  await expect(
    r.main.getByText("Sekizinci bölümde anlaşılacak."),
  ).toBeInViewport();
  // Kayıt gecikmesinden uzun bekle: okunan yer yorumlara atlamamalı.
  await r.page.waitForTimeout(2500);
  await r.page.goto(path);
  await expect(
    r.page.getByText("Kaldığın yerden devam ediyorsun"),
  ).toBeVisible();
  const percent = Number(
    await r.page
      .getByRole("progressbar", { name: "Okuma ilerlemesi" })
      .getAttribute("aria-valuenow"),
  );
  expect(percent).toBeGreaterThan(25);
  expect(percent).toBeLessThan(35);
});

test("bildirim ayarları saklanır, özet e-postadaki bağlantıyla kapanır", async ({
  browser,
  page,
}) => {
  const user = await createUser({});
  const { page: settings, main } = await openAs(
    browser,
    user.email,
    "/hesap/bildirimler",
  );
  await expect(main.getByLabel("Günlük özet gönder")).not.toBeChecked();
  await main.getByLabel("Yorumuma yanıt").uncheck();
  await main.getByLabel("Günlük özet gönder").check();
  await main.getByRole("button", { name: "Kaydet" }).click();
  await expect(settings.getByText("Kaydedildi")).toBeVisible();
  await settings.reload();
  await expect(main.getByLabel("Yorumuma yanıt")).not.toBeChecked();
  await expect(main.getByLabel("Yeni takipçi")).toBeChecked();
  await expect(main.getByLabel("Günlük özet gönder")).toBeChecked();

  // Bağlantı giriş istemez. Açmak yetmez, düğmeye basılır.
  const signature = createHmac("sha256", appEnv.AUTH_SECRET)
    .update(`zindan:unsubscribe:${user.id}`)
    .digest("base64url");
  await page.goto(`/bildirim-kapat?anahtar=${user.id}.${signature}`);
  await settings.reload();
  await expect(main.getByLabel("Günlük özet gönder")).toBeChecked();
  await page.getByRole("button", { name: "Özeti kapat" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Özet kapatıldı",
  );
  await settings.reload();
  await expect(main.getByLabel("Günlük özet gönder")).not.toBeChecked();
  await page.goto(`/bildirim-kapat?anahtar=${user.id}.sahte`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Bağlantı geçersiz",
  );
});

test("tarayıcı bildirimi bölümü bu tarayıcıdaki durumu gösterir", async ({
  browser,
}) => {
  const user = await createUser({});
  const { page, main } = await openAs(
    browser,
    user.email,
    "/hesap/bildirimler",
    // Yapılandırma service worker'ı engeller; bu bölüm ona bağlı.
    { serviceWorkers: "allow" },
  );
  // Başsız Chromium izni her zaman "denied" bildirir: sorulmamış gibi yapılır.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
  });
  await page.reload();
  await expect(main.getByText("Bu tarayıcıda kapalı.")).toBeVisible();
  await expect(
    main.getByRole("button", { name: "Bu tarayıcıda aç" }),
  ).toBeEnabled();

  // İzin engellenmişse açma düğmesi yerine nasıl açılacağı yazılır.
  const context = await browser.newContext({ serviceWorkers: "allow" });
  await context.addCookies(await page.context().cookies());
  await context.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "denied" });
  });
  const blocked = await context.newPage();
  await blocked.goto("/hesap/bildirimler");
  await expect(
    blocked.getByText("Bu site için bildirim izni engellenmiş", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    blocked.getByRole("button", { name: "Bu tarayıcıda aç" }),
  ).toHaveCount(0);
});
