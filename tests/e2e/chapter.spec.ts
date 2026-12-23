import { expect, test, type Page } from "@playwright/test";
import { docx } from "../zip";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function openWork(page: Page): Promise<string> {
  const user = await createUser({});
  const work = await db.work.create({
    data: {
      authorId: user.id,
      title: "Işık Kulesi",
      slug: `isik-${crypto.randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating: "GENERAL",
      originalConfirmedAt: new Date(),
    },
  });
  await page.goto(`/studyo/${work.id}`);
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(`/studyo/${work.id}`);
  return work.id;
}

const body = (page: Page) => page.getByRole("textbox", { name: "Bölüm metni" });
const saved = (page: Page) =>
  expect(
    page.getByRole("status").filter({ hasText: /^Kaydedildi$/ }),
  ).toBeVisible();

test("bölüm yazılır, kendiliğinden kaydedilir, yayımlanır", async ({
  page,
}) => {
  const blocked: string[] = [];
  await page.exposeFunction("onBlocked", (text: string) => blocked.push(text));
  await page.addInitScript(`
    addEventListener("securitypolicyviolation", (event) =>
      window.onBlocked(event.violatedDirective + " " + event.blockedURI));
  `);
  const workId = await openWork(page);
  await page.getByRole("button", { name: "Yeni bölüm" }).click();

  await page.getByRole("textbox", { name: "Bölümün adı" }).fill("İlk Gece");
  await body(page).click();
  await page.keyboard.type("Deniz çekildi. ");
  await page.getByRole("button", { name: "Kalın" }).click();
  await page.keyboard.type("Nehir");
  await page.getByRole("button", { name: "Sahne ayracı ekle" }).click();
  await page.keyboard.type("<img src=x> Sabah oldu.");
  await expect(page.getByText("8 kelime")).toBeVisible();
  await saved(page);

  // Listeye gidip dönünce yazı durur ve kayıt sürer.
  await page.getByRole("link", { name: "Işık Kulesi" }).click();
  await page.getByRole("link", { name: "Bölüm 1: İlk Gece" }).click();
  await expect(body(page)).toContainText("Sabah oldu.");
  await body(page).press("Control+End");
  await page.keyboard.type(" Yine.");
  await saved(page);
  await page.reload();
  await expect(body(page)).toContainText("Sabah oldu. Yine.");
  await expect(body(page).locator("strong")).toHaveText("Nehir");
  await expect(body(page).locator("hr")).toHaveCount(1);
  await expect(body(page).locator("img[src]")).toHaveCount(0);

  await page.getByRole("button", { name: "Yayımla" }).click();
  await page
    .getByLabel("Yayın tarihi (Türkiye saati)")
    .fill("2020-01-01T10:00");
  await page.getByRole("button", { name: "Zamanla" }).click();
  await expect(page.getByText("Gelecekte, en fazla bir yıl")).toBeVisible();
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const date = tomorrow.toISOString().slice(0, 10);
  await page.getByLabel("Yayın tarihi (Türkiye saati)").fill(`${date}T10:00`);
  await page.getByRole("button", { name: "Zamanla" }).click();
  await expect(page.getByText(/10:00 tarihinde yayımlanacak/)).toBeVisible();
  const chapter = await db.chapter.findFirstOrThrow({ where: { workId } });
  expect(chapter.publishAt?.toISOString()).toBe(`${date}T07:00:00.000Z`);

  await page.getByRole("button", { name: "Yayını değiştir" }).click();
  await page.getByRole("button", { name: "Hemen yayımla" }).click();
  await expect(page.getByText("Bu bölüm yayında.")).toBeVisible();
  const work = await db.work.findUniqueOrThrow({ where: { id: workId } });
  expect(work.status).toBe("PUBLISHED");
  expect(blocked).toEqual([]);
});

test("iki sekmede yazılınca hiçbir metin sessizce ezilmez", async ({
  page,
  context,
}) => {
  await openWork(page);
  await page.getByRole("button", { name: "Yeni bölüm" }).click();
  await expect(body(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());

  await body(page).fill("Birinci sekme");
  await saved(page);
  await body(other).fill("İkinci sekme");
  await expect(
    other.getByText("Bu bölüm başka bir yerde değişti"),
  ).toBeVisible();
  await other.getByRole("button", { name: "Buradaki hâli kaydet" }).click();
  await saved(other);

  // Ezilen metin geçmişten geri gelir.
  await other.getByRole("link", { name: "Sürüm geçmişi" }).click();
  await other.getByRole("link", { name: /2 kelime/ }).click();
  await expect(other.getByText("Birinci sekme")).toBeVisible();
  await other.getByRole("button", { name: "Bu sürümü geri yükle" }).click();
  await expect(body(other)).toHaveText("Birinci sekme");
});

test("Word dosyası bölüm olur, bölüm silinir", async ({ page }) => {
  const workId = await openWork(page);
  const upload = (name: string, buffer: Buffer) =>
    page
      .locator('input[accept=".txt,.docx"]')
      .setInputFiles({ name, mimeType: "application/octet-stream", buffer });
  // Sayfa sunucudan gelir; React bağlanmadan seçilen dosya yok sayılır. Yük
  // altında bu ilk seçimde olabilir: uyarı çıkana kadar yeniden seçilir.
  await expect(async () => {
    await upload("bozuk.docx", Buffer.from("değil"));
    await expect(page.getByText("Dosya okunamadı.").first()).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 15_000 });

  const word = "<w:p><w:r><w:t>Tuz gıcırdıyordu.</w:t></w:r></w:p>";
  await upload("Beyaz Yol.docx", docx(word));
  await expect(body(page)).toHaveText("Tuz gıcırdıyordu.");
  await expect(page.getByRole("textbox", { name: "Bölümün adı" })).toHaveValue(
    "Beyaz Yol",
  );

  await page.goto(`/studyo/${workId}`);
  await page.getByRole("button", { name: "Bölüm 1: sil" }).click();
  await page.getByRole("button", { name: "Bölümü sil" }).click();
  await expect(page.getByText("Henüz bölüm yok.")).toBeVisible();
});
