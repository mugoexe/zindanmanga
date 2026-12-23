import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

// Faz 9 Blok D: elle yazılmış temel denetim, klavye gezintisi ve axe-core
// taraması (WCAG 2.1 A ve AA). Tema renklerinin kontrastı ayrıca birim testte
// (tests/unit/theme-contrast.test.ts) ölçülür.

/** axe-core ile WCAG 2.1 A/AA ihlalleri; üçüncü taraf alanlar (Turnstile) hariç. */
async function axe(page: Page): Promise<string[]> {
  // Yükleme sonrası opaklık ve renk geçişleri sürerken kontrast yanlış ölçülür.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect?.getTiming().iterations === Infinity,
      ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("[data-third-party]")
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`),
  );
}

test.afterAll(async () => {
  await db.$disconnect();
});

/** Sayfadaki sorunları döner; boş dizi temiz demektir. */
function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const visible = (el: Element) => {
      const box = (el as HTMLElement).getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== "hidden" &&
        !el.closest("[aria-hidden=true],[inert],[hidden]")
      );
    };
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${el.outerHTML.slice(0, 120)}"`;
    const textOf = (el: Element): string => {
      const labelled = el.getAttribute("aria-labelledby");
      if (labelled)
        return labelled
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
          .trim();
      const aria = el.getAttribute("aria-label")?.trim();
      if (aria) return aria;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        const labels = [...(el.labels ?? [])].map((l) => l.textContent ?? "");
        return labels.join(" ").trim() || (el.getAttribute("title") ?? "");
      }
      const alt = [...el.querySelectorAll("img[alt],svg[aria-label]")]
        .map((i) => i.getAttribute("alt") ?? i.getAttribute("aria-label"))
        .join(" ");
      return `${el.textContent ?? ""} ${alt} ${el.getAttribute("title") ?? ""}`.trim();
    };

    if (document.documentElement.lang !== "tr")
      problems.push("html lang tr değil");
    const h1 = [...document.querySelectorAll("h1")].filter(visible);
    if (h1.length !== 1) problems.push(`${h1.length} görünür h1 var`);

    for (const img of document.querySelectorAll("img")) {
      if (!img.hasAttribute("alt")) problems.push(`alt yok: ${describe(img)}`);
    }
    const controls = document.querySelectorAll(
      "a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=slider],input:not([type=hidden]),select,textarea",
    );
    for (const el of controls) {
      if (!visible(el)) continue;
      if (!textOf(el)) problems.push(`adı yok: ${describe(el)}`);
    }
    const ids = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) {
      ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
    }
    for (const [id, count] of ids) {
      if (count > 1) problems.push(`yinelenen id: ${id}`);
    }
    return problems;
  });
}

/** Tab ile gezer; odaklanan her öğede görünür bir odak işareti olmalı. */
async function tabThrough(page: Page, steps: number): Promise<string[]> {
  const problems: string[] = [];
  await page.locator("body").focus();
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press("Tab");
    const issue = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      // Cloudflare Turnstile kendi iframe'inde odak gösterir; içine stil
      // veremeyiz, yüklenme anına göre boş bir div odak alabiliyor.
      if (el.closest("[data-third-party]")) return null;
      const style = getComputedStyle(el);
      const outline =
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== "none";
      const within = el.closest("label")
        ? getComputedStyle(el.closest("label")!).boxShadow !== "none"
        : false;
      return outline || ring || within
        ? null
        : `odak görünmüyor: ${el.outerHTML.slice(0, 120)}`;
    });
    if (issue) problems.push(issue);
  }
  return problems;
}

async function check(page: Page, path: string) {
  // Geçişler anlık olsun: renk geçişi sürerken axe kontrastı ara renkle ölçer.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  await page.waitForLoadState("load");
  expect(await audit(page), path).toEqual([]);
  expect(await axe(page), path).toEqual([]);
  expect(await tabThrough(page, 20), path).toEqual([]);
}

test("herkese açık sayfalar temel erişilebilirlik denetimini geçer", async ({
  page,
}) => {
  test.slow();
  const author = await createUser({});
  const now = new Date();
  const slug = `erisim-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Sessiz Liman",
      slug,
      synopsis: "Bir liman kenti.",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Sis",
          status: "PUBLISHED",
          publishedAt: now,
          text: { create: { content: "<p>Liman sisliydi.</p>" } },
        },
      },
    },
    include: { chapters: true },
  });

  for (const path of [
    "/",
    "/kesfet",
    "/magaza",
    "/sss",
    "/kurallar",
    "/telif",
    "/yasal/gizlilik",
    "/giris",
    "/kayit",
    `/eser/${slug}`,
    `/oku/${slug}/${work.chapters[0]!.id}`,
    `/yazar/${author.username}`,
  ]) {
    await check(page, path);
  }
});

test("hesap ve stüdyo sayfaları temel erişilebilirlik denetimini geçer", async ({
  page,
}) => {
  test.slow();
  const user = await createUser({});
  await page.goto("/giris");
  await fillSignIn(page, user.email);
  await expect(page).not.toHaveURL(/giris/);
  for (const path of [
    "/hesap",
    "/hesap/bildirimler",
    "/kutuphane",
    "/studyo",
    "/studyo/yeni",
  ]) {
    await check(page, path);
  }
});

test("hareket azaltma tercihinde geçişler anlık", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const duration = await page
    .getByRole("link", { name: "Keşfet" })
    .first()
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBeLessThan(0.001);
});

test("denetim bilinen sorunları yakalar", async ({ page }) => {
  await page.goto("/sss");
  await page.waitForLoadState("networkidle");
  // React'in yönetmediği bir kap: sonradan gelen yeniden çizim silmesin.
  await page.evaluate(() => {
    const box = document.createElement("div");
    document.body.append(box);
    box.insertAdjacentHTML(
      "beforeend",
      '<button id="cift"><svg width="16" height="16"></svg></button><img src="/apple-icon" width="8" height="8"><input id="cift" style="outline:none">',
    );
  });
  const problems = await audit(page);
  expect(problems.some((p) => p.startsWith("adı yok: button"))).toBe(true);
  expect(problems.some((p) => p.startsWith("adı yok: input"))).toBe(true);
  expect(problems.some((p) => p.startsWith("alt yok"))).toBe(true);
  expect(problems).toContain("yinelenen id: cift");
  const found = await axe(page);
  expect(found.some((p) => p.startsWith("button-name:"))).toBe(true);
  expect(found.some((p) => p.startsWith("image-alt:"))).toBe(true);
  expect(found.some((p) => p.startsWith("label:"))).toBe(true);
});
