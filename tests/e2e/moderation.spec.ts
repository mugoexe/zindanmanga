import { randomUUID } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function openAs(browser: Browser, email: string, path: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/giris?sonra=${encodeURIComponent(path)}`);
  await fillSignIn(page, email);
  await expect(page).toHaveURL(path);
  return { page, main: page.getByRole("main") };
}

test("şikâyet, kaldırma, bildirim, itiraz ve geri getirme", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const [author, writer, reader, mod, mod2] = await Promise.all([
    createUser({}),
    createUser({}),
    createUser({}),
    createUser({ role: "MODERATOR" }),
    createUser({ role: "MODERATOR" }),
  ]);
  const now = new Date();
  const body = `Kaba söz ${randomUUID().slice(0, 8)}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Taş Köprü",
      slug: `kopru-${randomUUID()}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      comments: { create: { userId: writer.id, body } },
    },
  });
  const path = `/eser/${work.slug}`;

  // Okur yorumu şikâyet eder.
  const r = await openAs(browser, reader.email, path);
  const comment = r.main.getByRole("article", { name: "Deniz" });
  await comment.getByRole("button", { name: "Şikâyet et" }).click();
  const dialog = r.page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Şikâyeti gönder" }).click();
  await expect(dialog.getByText("Bir neden seç.")).toBeVisible();
  await dialog.getByLabel("Taciz veya zorbalık").check();
  await dialog.getByLabel(/Açıklama/).fill("Bana hakaret ediyor.");
  await dialog.getByRole("button", { name: "Şikâyeti gönder" }).click();
  await expect(r.page.getByText("Şikâyetin alındı")).toBeVisible();

  // Moderatör kaldırır.
  const m = await openAsStaff(browser, mod.email, "/moderasyon");
  const row = m.main.getByRole("listitem").filter({ hasText: body });
  await expect(row.getByText("Taciz veya zorbalık")).toBeVisible();
  await row.getByRole("link", { name: "İncele" }).click();
  await expect(m.main.getByText("Bana hakaret ediyor.")).toBeVisible();
  await expect(m.main.getByText("Önerilen adım: uyarı")).toBeVisible();
  await m.main.getByLabel("Ne yapılsın?").selectOption("İçeriği kaldır");
  await m.main
    .getByLabel("Kişiye gösterilecek açıklama")
    .fill("Hakaret içeriyor.");
  await m.main.getByRole("button", { name: "Kararı uygula" }).click();
  await expect(m.page).toHaveURL("/moderasyon");
  // Önceki sayfa gizli olarak bellekte kalır, yalnızca görüneni say.
  await expect(m.main.getByText(body).filter({ visible: true })).toHaveCount(0);
  await r.page.reload();
  await expect(r.main.getByText(body)).toHaveCount(0);

  // Yazan kişi haber alır, itiraz eder.
  const w = await openAs(browser, writer.email, "/bildirimler");
  await w.main.getByRole("link", { name: /kaldırıldı/ }).click();
  await expect(w.page).toHaveURL("/hesap/kararlar");
  await expect(w.main.getByText("Hakaret içeriyor.")).toBeVisible();
  await w.main.getByRole("button", { name: "İtiraz et" }).click();
  await w.main.getByLabel("İtirazın").fill(`Şaka yapıyordum ${body}`);
  await w.main.getByRole("button", { name: "İtirazı gönder" }).click();
  await expect(w.main.getByText("İtirazın inceleniyor")).toBeVisible();

  // Kararı veren moderatör sonuçlandıramaz, başkası geri getirir.
  await m.page.goto("/moderasyon/itirazlar");
  const own = m.main
    .getByRole("listitem")
    .filter({ hasText: `Şaka yapıyordum ${body}` });
  await expect(own.getByText(/başka bir moderatör/)).toBeVisible();
  const m2 = await openAsStaff(browser, mod2.email, "/moderasyon/itirazlar");
  const item = m2.main
    .getByRole("listitem")
    .filter({ hasText: `Şaka yapıyordum ${body}` });
  await item
    .getByLabel("Karar", { exact: true })
    .selectOption("Kabul et, kararı geri al");
  await item.getByLabel("Kişiye gösterilecek açıklama").fill("Bu seferlik.");
  await item.getByRole("button", { name: "Uygula" }).click();
  await expect(m2.page.getByText("İtiraz sonuçlandı")).toBeVisible();
  await r.page.reload();
  await expect(r.main.getByText(body)).toBeVisible();

  // Sıradan okur moderasyon sayfasını açamaz.
  await r.page.goto("/moderasyon");
  await expect(r.page.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );
});

test("eser şikâyeti: reddedilen şikâyet eseri bırakır, kaldırma okurlardan gizler", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const [author, reader, reader2, mod] = await Promise.all([
    createUser({}),
    createUser({}),
    createUser({}),
    createUser({ role: "MODERATOR" }),
  ]);
  const now = new Date();
  const title = `Kara Kule ${randomUUID().slice(0, 8)}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title,
      slug: `kule-${randomUUID()}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Kapı",
          status: "PUBLISHED",
          publishedAt: now,
          text: {
            create: {
              content: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Kule sessizdi." }],
                  },
                ],
              },
            },
          },
        },
      },
    },
    include: { chapters: true },
  });
  const path = `/eser/${work.slug}`;
  const chapterPath = `/oku/${work.slug}/${work.chapters[0]?.id ?? ""}`;

  async function report(email: string, reason: string, details: string) {
    const r = await openAs(browser, email, path);
    await r.main.getByRole("button", { name: "Şikâyet et" }).click();
    const dialog = r.page.getByRole("dialog");
    await dialog.getByLabel(reason).check();
    await dialog.getByLabel(/Açıklama/).fill(details);
    await dialog.getByRole("button", { name: "Şikâyeti gönder" }).click();
    await expect(r.page.getByText("Şikâyetin alındı")).toBeVisible();
    return r;
  }

  async function decide(kind: string, note: string) {
    await m.page.goto("/moderasyon");
    const row = m.main.getByRole("listitem").filter({ hasText: title });
    await row.getByRole("link", { name: "İncele" }).click();
    await m.main.getByLabel("Ne yapılsın?").selectOption(kind);
    await m.main.getByLabel("Kişiye gösterilecek açıklama").fill(note);
    await m.main.getByRole("button", { name: "Kararı uygula" }).click();
    await expect(m.page).toHaveURL("/moderasyon");
    await expect(m.main.getByText(title).filter({ visible: true })).toHaveCount(
      0,
    );
  }

  // Asılsız şikâyet reddedilir: eser yerinde kalır, sıradan düşer.
  await report(reader.email, "Spam veya reklam", "Reklam gibi duruyor.");
  const m = await openAsStaff(browser, mod.email, "/moderasyon");
  await decide("Şikâyeti reddet", "Eser kurallara uygun.");
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(title);

  // Haklı şikâyet: eser ve bölümü okurlardan gizlenir.
  const r2 = await report(
    reader2.email,
    "Nefret söylemi",
    "Bir grubu aşağılıyor.",
  );
  await decide("İçeriği kaldır", "Nefret söylemi içeriyor.");
  for (const page of [guest, r2.page]) {
    for (const url of [path, chapterPath]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Sayfa bulunamadı",
      );
    }
  }

  // Yazar stüdyoda kaldırıldığını, kararlar sayfasında gerekçeyi görür.
  const a = await openAs(browser, author.email, `/studyo/${work.id}`);
  await expect(a.main.getByText(/okurlardan gizlendi/)).toBeVisible();
  await a.page.goto("/hesap/kararlar");
  await expect(a.main.getByText("Nefret söylemi içeriyor.")).toBeVisible();
  await expect(a.main.getByRole("button", { name: "İtiraz et" })).toBeVisible();
  // Reddedilen şikâyet yazara karar olarak görünmez.
  await expect(a.main.getByText("Eser kurallara uygun.")).toHaveCount(0);
});
