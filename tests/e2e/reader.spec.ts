import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

const longText = {
  type: "doc",
  content: Array.from({ length: 60 }, (_, i) => ({
    type: "paragraph",
    content: [
      {
        type: "text",
        text: `Paragraf ${i + 1}. ${"Deniz çekildi. ".repeat(20)}`,
      },
    ],
  })),
};

async function createWork(ageRating: "AGE_13" | "AGE_18") {
  const author = await createUser({});
  const now = new Date();
  const slug = `fener-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Saklı Fener",
      slug,
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating,
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: [1, 2].map((number) => ({
          number,
          title: number === 1 ? "İlk Gece" : "Beyaz Yol",
          authorNote: number === 1 ? "Okuduğun için teşekkürler." : null,
          status: "PUBLISHED" as const,
          publishedAt: now,
          text: { create: { content: longText } },
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  const [first, second] = work.chapters.map(({ id }) => `/oku/${slug}/${id}`);
  return { path: `/eser/${slug}`, first: first ?? "", second: second ?? "" };
}

const percent = (page: Page) =>
  page
    .getByRole("progressbar", { name: "Okuma ilerlemesi" })
    .getAttribute("aria-valuenow")
    .then(Number);

const scrollTo = (page: Page, paragraph: number) =>
  page
    // Next.js önceki bölümü gizli tutar, görünen sayfadaki aranır.
    .getByRole("main")
    .getByText(`Paragraf ${paragraph}.`)
    .evaluate((element) => element.scrollIntoView());

test("misafir okur, bölüm değiştirir ve kaldığı yere döner", async ({
  page,
}) => {
  const work = await createWork("AGE_13");
  await page.goto(work.path);
  await page.getByRole("link", { name: "Okumaya başla" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("İlk Gece");
  await expect(page.getByText("Bu eser 13 yaş ve üstü içindir.")).toBeVisible();
  await expect(page.getByText("Okuduğun için teşekkürler.")).toBeAttached();
  expect(await percent(page)).toBe(0);

  await page.getByRole("link", { name: "Sonraki bölüm" }).click();
  await expect(page).toHaveURL(work.second);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Beyaz Yol");
  await scrollTo(page, 30);
  await expect.poll(() => percent(page)).toBeGreaterThan(35);
  const before = await percent(page);

  await page.getByRole("link", { name: "Saklı Fener" }).click();
  await page.getByRole("link", { name: "Devam et: Bölüm 2" }).click();
  await expect(page).toHaveURL(work.second);
  await expect(page.getByText("Kaldığın yerden devam ediyorsun")).toBeVisible();
  await expect
    .poll(async () => Math.abs((await percent(page)) - before))
    .toBeLessThanOrEqual(1);
});

test("görünüm ayarı hemen uygulanır, yenileyince ve sonraki bölümde durur", async ({
  page,
}) => {
  const work = await createWork("AGE_13");
  await page.goto(work.first);
  const text = page.getByRole("main").getByText("Paragraf 30.");
  const style = () =>
    text.evaluate((element) => {
      const { fontSize, lineHeight, color } = getComputedStyle(element);
      return {
        fontSize,
        ratio: parseFloat(lineHeight) / parseFloat(fontSize),
        color,
      };
    });
  expect((await style()).fontSize).toBe("20px");
  await scrollTo(page, 30);
  await expect.poll(() => percent(page)).toBeGreaterThan(35);
  const before = await percent(page);

  await page.getByRole("button", { name: "Görünüm" }).click();
  await page.getByText("Sepya").click();
  await page.getByText("Çok büyük").click();
  await page.getByText("Geniş").click();
  const chosen = { fontSize: "25px", ratio: 2, color: "rgb(51, 38, 26)" };
  expect(await style()).toEqual(chosen);
  // Yazı büyüyünce okur yerini kaybetmez.
  await expect
    .poll(async () => Math.abs((await percent(page)) - before))
    .toBeLessThanOrEqual(1);

  await page.reload();
  expect(await style()).toEqual(chosen);
  await page.getByRole("link", { name: "Sonraki bölüm" }).click();
  await expect(page).toHaveURL(work.second);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Beyaz Yol");
  expect(await style()).toEqual(chosen);
});

test("üyenin yeri hesabında durur, başka cihazda oradan sürer", async ({
  page,
  browser,
}) => {
  const work = await createWork("AGE_13");
  const user = await createUser({});
  await page.goto("/giris");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/");

  await page.goto(work.first);
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/progress") &&
      (response.request().postDataJSON() as { position: number }).position >
        350,
  );
  await scrollTo(page, 30);
  expect((await saved).status()).toBe(200);

  const other = await (
    await browser.newContext({ viewport: { width: 375, height: 700 } })
  ).newPage();
  await other.goto(`/giris?sonra=${encodeURIComponent(work.path)}`);
  await fillSignIn(other, user.email);
  await other.getByRole("link", { name: "Devam et: Bölüm 1" }).click();
  await expect(
    other.getByText("Kaldığın yerden devam ediyorsun"),
  ).toBeVisible();
  await expect.poll(() => percent(other)).toBeGreaterThan(35);
  // Telefonda yatay taşma olmaz.
  expect(
    await other.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("yaş kapısı: doğrudan adres aşamaz, küçük yaş yeniden deneyemez", async ({
  page,
  browser,
}) => {
  const work = await createWork("AGE_18");
  const gate = page.getByRole("heading", { level: 1 });

  // Misafir bölüm adresini bilse de metne ulaşamaz.
  const response = await page.request.get(work.first);
  const html = await response.text();
  expect(html).not.toContain("Paragraf 1.");
  expect(html).not.toContain("Saklı Fener");
  await page.goto(work.first);
  await expect(page).toHaveURL(work.path);
  await expect(gate).toHaveText("18 yaş ve üstü eser");

  const minor = await createUser({});
  await page.getByRole("main").getByRole("link", { name: "Giriş yap" }).click();
  await fillSignIn(page, minor.email);
  await expect(page).toHaveURL(work.path);
  const answer = async (target: Page, date: string) => {
    await target.getByLabel("Doğum tarihin").fill(date);
    await target.getByRole("button", { name: "Onayla" }).click();
  };
  await page.getByRole("button", { name: "Onayla" }).click();
  await expect(
    page.getByText("Doğum tarihini gün, ay ve yıl olarak doğru gir."),
  ).toBeVisible();
  await answer(page, `${new Date().getFullYear() - 12}-01-01`);
  await expect(page.getByText(/18 yaşından küçüksün/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/18 yaşından küçüksün/)).toBeVisible();
  await expect(page.getByLabel("Doğum tarihin")).toHaveCount(0);
  await page.goto(work.first);
  await expect(page).toHaveURL(work.path);

  const adult = await createUser({});
  const other = await (await browser.newContext()).newPage();
  await other.goto(`/giris?sonra=${encodeURIComponent(work.path)}`);
  await fillSignIn(other, adult.email);
  await answer(other, "1990-05-01");
  await expect(other.getByRole("heading", { level: 1 })).toHaveText(
    "Saklı Fener",
  );
  await other.getByRole("link", { name: "Okumaya başla" }).click();
  await expect(
    other.getByText("Paragraf 1.", { exact: false }).first(),
  ).toBeVisible();
});

test("kilitli bölüm listede görünür, açılış anına dek okunamaz", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const work = await createWork("AGE_13");
  const chapterId = work.second.split("/").at(-1) ?? "";
  await db.chapter.update({
    where: { id: chapterId },
    // Az sonra açılır: kilit önbellekten bağımsız, istek anında denetlenir.
    data: { unlockAt: new Date(Date.now() + 20_000) },
  });

  await page.goto(work.path);
  await expect(page.getByText(/^Kilitli, /)).toHaveCount(1);

  await page.goto(work.second);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Beyaz Yol");
  await expect(
    page.getByRole("heading", { name: /tarihinde açılacak/ }),
  ).toBeVisible();
  // Metin sayfaya hiç gelmez, ilerleme ve yorum da yok.
  await expect(page.getByText("Paragraf 1.")).toHaveCount(0);
  await expect(
    page.getByRole("progressbar", { name: "Okuma ilerlemesi" }),
  ).toHaveCount(0);
  expect(await page.content()).not.toContain("Deniz çekildi.");
  await page.getByRole("link", { name: "Önceki bölüm" }).click();
  await expect(page).toHaveURL(work.first);

  // Açılış anı gelince aynı adres okunur.
  await expect
    .poll(
      async () => {
        await page.goto(work.second);
        return page.getByText("Paragraf 1.").count();
      },
      { timeout: 30_000, intervals: [2_000] },
    )
    .toBeGreaterThan(0);
});

// Faz 8 Blok B: ücretli bölüm jetonla açılır, metin ancak açınca gelir.
test("okur ücretli bölümü jetonla açar, bakiye düşer, metin gelir", async ({
  page,
}) => {
  const work = await createWork("AGE_13");
  const chapterId = work.second.split("/").at(-1) ?? "";
  await db.chapter.update({
    where: { id: chapterId },
    data: { unlockPrice: 25 },
  });
  const user = await createUser({});
  await db.wallet.create({
    data: {
      userId: user.id,
      balance: 30,
      transactions: {
        create: {
          kind: "ADJUSTMENT",
          amount: 30,
          balanceAfter: 30,
          key: `e2e:${user.id}`,
        },
      },
    },
  });

  await page.goto(work.path);
  await expect(page.getByText("25 jeton", { exact: true })).toBeVisible();

  // Girişsiz okur fiyatı ve giriş bağlantısını görür, metni görmez.
  await page.goto(work.second);
  await expect(
    page.getByRole("heading", { name: "Bu bölüm 25 jetonla açılıyor." }),
  ).toBeVisible();
  expect(await page.content()).not.toContain("Paragraf 1.");
  await page.getByRole("link", { name: "Açmak için giriş yap" }).click();
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(work.second);

  const main = page.getByRole("main");
  await expect(main.getByText("Bakiyen: 30 jeton")).toBeVisible();
  await main.getByRole("button", { name: "25 jetonla aç" }).click();
  await expect(page.getByText("Paragraf 1.")).toBeVisible();
  expect(
    (await db.wallet.findUniqueOrThrow({ where: { userId: user.id } })).balance,
  ).toBe(5);

  // Erişim kalıcı: yeniden gelince ücret sorulmaz.
  await page.goto(work.second);
  await expect(page.getByText("Paragraf 1.")).toBeVisible();
  await page.goto("/hesap/cuzdan");
  await expect(page.getByText("Saklı Fener, Bölüm 2")).toBeVisible();
});

// Faz 8 Blok C: okur eser sayfasından yazara bahşiş gönderir.
test("okur yazara mesajlı bahşiş gönderir, yazarın kazancı yazılır", async ({
  page,
}) => {
  const work = await createWork("AGE_13");
  const user = await createUser({});
  await db.wallet.create({
    data: {
      userId: user.id,
      balance: 80,
      transactions: {
        create: {
          kind: "ADJUSTMENT",
          amount: 80,
          balanceAfter: 80,
          key: `e2e:${user.id}`,
        },
      },
    },
  });
  await page.goto(`/giris?sonra=${encodeURIComponent(work.path)}`);
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(work.path);

  const section = page.getByRole("region", { name: /bahşiş gönder/ });
  await expect(section.getByText("Bakiyen: 80 jeton")).toBeVisible();
  await section.getByRole("button", { name: "50 jeton" }).click();
  await section.getByLabel(/^Mesaj/).fill("Kalemine sağlık!");
  await section.getByRole("button", { name: "Bahşiş gönder" }).click();
  await expect(page.getByText("50 jeton bahşiş gönderildi")).toBeVisible();
  await expect(section.getByText("Bakiyen: 30 jeton")).toBeVisible();

  const tip = await db.tip.findFirstOrThrow({
    where: { senderId: user.id },
    include: { earning: true },
  });
  expect(tip).toMatchObject({ amount: 50, message: "Kalemine sağlık!" });
  expect(tip.earning).toMatchObject({ gross: 50 });
});

// Faz 8 Blok D: okur jetonla premium olur, profilinde rozet görünür.
test("okur jetonla premium olur, süre ve rozet görünür", async ({ page }) => {
  const user = await createUser({});
  await db.wallet.create({
    data: {
      userId: user.id,
      balance: 200,
      transactions: {
        create: {
          kind: "ADJUSTMENT",
          amount: 200,
          balanceAfter: 200,
          key: `e2e:${user.id}`,
        },
      },
    },
  });
  await page.goto("/giris?sonra=/hesap/premium");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap/premium");
  const main = page.getByRole("main");
  await expect(main.getByText("Şu an premium üye değilsin.")).toBeVisible();
  await main.getByRole("button", { name: "Premium ol" }).click();
  await expect(main.getByText(/tarihine kadar geçerli/)).toBeVisible();
  await expect(main.getByText("Bakiyen: 50 jeton")).toBeVisible();

  const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  expect(saved.premiumUntil!.getTime()).toBeGreaterThan(Date.now());
  if (saved.username) {
    await page.goto(`/yazar/${saved.username}`);
    await expect(
      page.getByRole("main").getByText("Premium", { exact: true }),
    ).toBeVisible();
  }
});
