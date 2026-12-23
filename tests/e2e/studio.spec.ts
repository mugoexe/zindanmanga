import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { createBucket, createUser, db, fillSignIn } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

test("eser açılır, kapak yüklenir, düzenlenir ve silinir", async ({
  page,
  browser,
}) => {
  const blocked: string[] = [];
  await page.exposeFunction("onBlocked", (text: string) => blocked.push(text));
  await page.addInitScript(`
    addEventListener("securitypolicyviolation", (event) =>
      window.onBlocked(event.violatedDirective + " " + event.blockedURI));
  `);
  const user = await createUser({});
  await page.goto("/studyo");
  await fillSignIn(page, user.email);
  await expect(page.getByText("Henüz bir eserin yok.")).toBeVisible();
  await page.getByRole("link", { name: "Yeni eser" }).click();

  // Onaysız ve eksik form gönderilmez, ilk hatalı alana gidilir.
  const submit = page.getByRole("button", { name: "Eseri oluştur" });
  await page.getByRole("textbox", { name: "Eserin adı" }).fill("Işık Kulesi");
  await submit.click();
  await expect(page.getByLabel("Biçim")).toBeFocused();
  await page.getByLabel("Biçim").selectOption("Novel");
  await page.getByLabel("Tür", { exact: true }).selectOption("Fantastik");
  await page.getByLabel("Yaş sınıfı").selectOption("13 yaş ve üstü");
  await page
    .getByRole("textbox", { name: "Etiketler" })
    .fill("Deniz, #kış, deniz");
  await page.getByRole("checkbox", { name: "Şiddet" }).check();
  await page.getByRole("checkbox", { name: "Ağır dil" }).check();
  await submit.click();
  await expect(page.getByText("eserin özgün olduğunu onayla")).toBeVisible();
  await page
    .getByRole("checkbox", { name: "Bu eser bana ait ve özgün" })
    .check();
  await submit.click();

  await expect(page).toHaveURL(/\/studyo\/[0-9a-f-]{36}$/);
  const workUrl = page.url();
  await expect(page.getByRole("textbox", { name: "Etiketler" })).toHaveValue(
    "deniz, kış",
  );
  await expect(page.getByRole("checkbox", { name: "Şiddet" })).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Kan ve vahşet" }),
  ).not.toBeChecked();

  const cover = await sharp({
    create: { width: 400, height: 600, channels: 3, background: "#3b3fd8" },
  })
    .jpeg()
    .toBuffer();
  await page.locator('input[accept*="image"]').setInputFiles({
    name: "kapak.jpg",
    mimeType: "image/jpeg",
    buffer: cover,
  });
  await expect(page.getByText("Kapak güncellendi")).toBeVisible();
  const image = page.getByRole("main").locator("img");
  // Görsel küçültme bütün testler koşarken yavaşlayabilir. Tarayıcı düşen
  // bir görseli kendisi yeniden istemez; o yüzden sayfa yenilenip bakılır.
  await expect(async () => {
    const width = await image.evaluate(
      (element: HTMLImageElement) =>
        new Promise<number>((resolve) => {
          if (element.complete) return resolve(element.naturalWidth);
          const done = () => resolve(element.naturalWidth);
          element.addEventListener("load", done, { once: true });
          element.addEventListener("error", done, { once: true });
        }),
    );
    if (width === 0) await page.reload();
    expect(width).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });

  await page.getByRole("textbox", { name: "Eserin adı" }).fill("Işığın Kulesi");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Işığın Kulesi" }),
  ).toBeVisible();

  // Bellekte kalan boş form yeniden açılınca eski metni göstermez.
  await page.getByRole("link", { name: "Eserlerim" }).click();
  await page.getByRole("link", { name: "Yeni eser" }).click();
  await expect(page.getByRole("textbox", { name: "Eserin adı" })).toHaveValue(
    "",
  );
  const repeated = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
    return ids.filter((id, index) => ids.indexOf(id) !== index);
  });
  expect(repeated.filter((id) => id !== "icerik")).toEqual([]);
  await page.goto(workUrl);

  // Başka bir yazar adresi bilse de açamaz.
  const other = await (await browser.newContext()).newPage();
  const stranger = await createUser({});
  await other.goto(workUrl);
  await fillSignIn(other, stranger.email);
  await expect(other.getByText("Sayfa bulunamadı")).toBeVisible();

  await page.getByRole("button", { name: "Eseri sil" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eseri sil" })
    .click();
  await expect(page).toHaveURL("/studyo");
  await expect(page.getByText("Henüz bir eserin yok.")).toBeVisible();
  expect(blocked).toEqual([]);
});
