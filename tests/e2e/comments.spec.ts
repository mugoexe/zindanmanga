import { randomUUID } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function createWork() {
  const author = await createUser({});
  const now = new Date();
  const slug = `fener-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Sönmeyen Fener",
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
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Kısa bölüm." }],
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
  return {
    author,
    path: `/eser/${slug}`,
    chapterPath: `/oku/${slug}/${work.chapters[0]?.id}`,
  };
}

async function openAs(browser: Browser, email: string, path: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/giris?sonra=${path}`);
  await fillSignIn(page, email);
  await expect(page).toHaveURL(path);
  return { page, main: page.getByRole("main") };
}

test("yorum, yanıt, beğeni, spoiler, düzenleme ve silme", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const work = await createWork();
  const user = await createUser({});
  const { page, main } = await openAs(browser, user.email, work.path);

  // Boş yorum gönderilmez. HTML, yazı olarak görünür.
  await main.getByRole("button", { name: "Yorum yap" }).click();
  await expect(main.getByLabel("Yorumun")).toBeFocused();
  await expect(main.getByText("Yorum boş olamaz")).toBeVisible();
  const html = "<img src=x onerror=alert(1)> Katil fenerci!";
  await main.getByLabel("Yorumun").fill(html);
  await main.getByLabel("Spoiler içeriyor").check();
  await main.getByRole("button", { name: "Yorum yap" }).click();
  await expect(page.getByText("Yorumun yayımlandı")).toBeVisible();
  await expect(main.getByLabel("Yorumun")).toHaveValue("");
  await expect(main.getByText("1 yorum", { exact: true })).toBeVisible();

  const { page: authorPage, main: authorMain } = await openAs(
    browser,
    work.author.email,
    work.path,
  );
  const comment = authorMain.getByRole("article", { name: "Deniz" }).first();
  await expect(comment).toBeVisible();
  await expect(comment.getByText("Katil fenerci")).toHaveCount(0);
  await comment.getByRole("button", { name: "Spoiler içeriyor" }).click();
  await expect(comment.getByText(html)).toBeVisible();

  const like = comment.getByRole("button", { name: /^Beğen/ });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveAccessibleName(/1 beğeni/);
  await expect(comment.getByRole("button", { name: "Sil" })).toHaveCount(0);
  await comment.getByRole("button", { name: "Yanıtla" }).click();
  await expect(authorMain.getByLabel("Yanıtın")).toBeFocused();
  await authorMain.getByLabel("Yanıtın").fill("Hiç belli etme!");
  await authorMain.getByRole("button", { name: "Yanıtı gönder" }).click();
  const replies = authorMain.getByRole("list", { name: "Yanıtlar" });
  await expect(replies.getByText("Hiç belli etme!")).toBeVisible();
  await expect(replies.getByText("Yazar", { exact: true })).toBeVisible();
  await expect(replies.getByRole("button", { name: "Yanıtla" })).toHaveCount(0);

  await page.reload();
  const own = main.getByRole("article", { name: "Deniz" }).first();
  await expect(own.getByRole("button", { name: /1 beğeni/ })).toBeDisabled();
  await own.getByRole("button", { name: "Düzenle" }).click();
  await main.getByLabel("Yorumu düzenle").fill("Fenerci iyi biri.");
  await own.getByLabel("Spoiler içeriyor").uncheck();
  await own.getByRole("button", { name: "Kaydet" }).click();
  await expect(own.getByText("Fenerci iyi biri.")).toBeVisible();
  await expect(own.getByText(/düzenlendi/)).toBeVisible();

  await own.getByRole("button", { name: "Sil" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sil" }).click();
  await expect(main.getByText("Bu yorum silindi.")).toBeVisible();
  await expect(main.getByText("Hiç belli etme!")).toBeVisible();
  await authorPage.close();
});

test("bölüm yorumları okuma sayfasında, misafir girişe yönlenir", async ({
  browser,
  page,
}) => {
  const work = await createWork();
  const user = await createUser({});
  const { page: reader, main } = await openAs(
    browser,
    user.email,
    work.chapterPath,
  );
  for (let i = 1; i <= 5; i++) {
    const target = i === 1 ? "Yorumun" : "Yanıtın";
    if (i > 1) {
      await main.getByRole("button", { name: "Yanıtla" }).click();
    }
    await main.getByLabel(target).fill(`Söz ${i}`);
    await main
      .getByRole("button", { name: i === 1 ? "Yorum yap" : "Yanıtı gönder" })
      .click();
    await expect(main.getByText(`Söz ${i}`)).toBeVisible();
  }
  await expect(main.getByText("Söz 2")).toHaveCount(0);
  await main.getByRole("link", { name: "4 yanıtın tamamını göster" }).click();
  await expect(main.getByText("Söz 2")).toBeVisible();
  await main.getByRole("link", { name: "Bütün yorumlar" }).click();
  await expect(main.getByLabel("Yorumun")).toBeVisible();
  await reader.close();

  // Eser sayfasında bölümün yorumu görünmez.
  await page.setViewportSize({ width: 375, height: 740 });
  const guest = page.getByRole("main");
  await page.goto(work.path);
  await expect(guest.getByText("Henüz yorum yok.")).toBeVisible();
  await page.goto(work.chapterPath);
  await expect(guest.getByText("Söz 1")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Yanıtla" })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBe(0);
  await guest
    .getByRole("link", { name: "Yorum yazmak için giriş yap" })
    .click();
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(work.chapterPath);
  await expect(guest.getByLabel("Yorumun")).toBeVisible();
});

test("sayfanın kodu yüklenmeden düğmeler basılamaz, tıklama yutulmaz", async ({
  page,
}) => {
  const work = await createWork();
  const user = await createUser({});
  await page.goto(`/giris?sonra=${work.path}`);
  await fillSignIn(page, user.email);
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: "Takip et" })).toBeEnabled();
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();
  for (const name of ["Takip et", "Kütüphaneye ekle", "Yorum yap"]) {
    await expect(main.getByRole("button", { name })).toBeDisabled();
  }
});
