import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import {
  addProductImage,
  addVariant,
  clearLicense,
  createProduct,
  recordLicense,
  removeProductImage,
  setProductStatus,
  setVariantArchived,
  updateProduct,
} from "@/server/shop-admin";
import {
  CATALOG_PAGE_SIZE,
  getPublicProduct,
  listCatalog,
  listWorkProducts,
} from "@/server/shop";
import { resetDatabase } from "./reset";

// Faz 7 Blok B: katalog sorguları ve mağaza yönetimi.

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag,
}));
const stored = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/storage", () => ({
  putObject: async (key: string) => void stored.add(key),
  deleteObject: async (key: string) => void stored.delete(key),
}));

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

let managerId: string;
let authorId: string;
let counter = 0;

beforeEach(async () => {
  await resetDatabase();
  stored.clear();
  revalidateTag.mockClear();
  const [manager, author] = await Promise.all(
    ["magaza", "yazar"].map((username) =>
      db.user.create({
        data: {
          name: username === "yazar" ? "Ada Yazar" : "Mağaza",
          email: `${username}@example.com`,
          username,
          role: username === "magaza" ? "SHOP_MANAGER" : "AUTHOR",
        },
      }),
    ),
  );
  managerId = manager!.id;
  authorId = author!.id;
});

async function work(extra: object = {}) {
  const slug = `kara-kule-${++counter}`;
  await db.work.create({
    data: {
      authorId,
      title: "Kara Kule",
      slug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      publishedAt: new Date(),
      originalConfirmedAt: new Date(),
      ...extra,
    },
  });
  return slug;
}

const input = (name: string, workSlug = "") => ({
  name,
  description: "Kalın kuşe kâğıt.",
  category: "POSTER" as const,
  work: workSlug,
});

const variant = (sku: string, price = 9990, stock = 5) => ({
  sku,
  name: "A3",
  price,
  stock,
  weightGrams: 100,
});

/** Yayında, tek seçenekli ürün. */
async function publishedProduct(name: string, workSlug = "") {
  const { id } = await createProduct(managerId, input(name, workSlug));
  await addVariant(managerId, id!, variant(`SKU-${++counter}`));
  if (workSlug) await recordLicense(managerId, id!, "E-posta, 2026-12-23");
  expect(
    (await setProductStatus(managerId, id!, "PUBLISHED")).error,
  ).toBeNull();
  return id!;
}

describe("yönetim", () => {
  it("yeni ürün taslaktır, adresi addan üretilir ve çakışmaz", async () => {
    const first = await createProduct(managerId, input("Kule Posteri"));
    const second = await createProduct(managerId, input("Kule Posteri"));
    const [a, b] = await Promise.all(
      [first.id!, second.id!].map((id) =>
        db.product.findUniqueOrThrow({ where: { id } }),
      ),
    );
    expect(a!.slug).toBe("kule-posteri");
    expect(b!.slug).toMatch(/^kule-posteri-[0-9a-f]{6}$/);
    expect(a!.status).toBe("DRAFT");
    expect(revalidateTag).toHaveBeenCalledWith("shop", { expire: 0 });
  });

  it("seçeneksiz ürün yayımlanamaz; stok kodu tekildir", async () => {
    const { id } = await createProduct(managerId, input("Çıkartma"));
    expect(
      (await setProductStatus(managerId, id!, "PUBLISHED")).error?.code,
    ).toBe("NO_VARIANTS");
    await addVariant(managerId, id!, variant("ZN-1"));
    expect(
      (await addVariant(managerId, id!, variant("ZN-1"))).error?.code,
    ).toBe("SKU_TAKEN");
    expect(
      (await setProductStatus(managerId, id!, "PUBLISHED")).error,
    ).toBeNull();
  });

  it("esere bağlı ürün yazar onayıyla yayımlanır; onayı eserin yazarı verir", async () => {
    const slug = await work();
    const { id } = await createProduct(managerId, input("Kule Posteri", slug));
    await addVariant(managerId, id!, variant("KK-1"));
    expect(
      (await setProductStatus(managerId, id!, "PUBLISHED")).error?.code,
    ).toBe("LICENSE_REQUIRED");
    await recordLicense(managerId, id!, "Yazarın e-postası, 2026-12-23");
    const licensed = await db.product.findUniqueOrThrow({ where: { id } });
    expect(licensed.licensedById).toBe(authorId);
    expect(
      (await setProductStatus(managerId, id!, "PUBLISHED")).error,
    ).toBeNull();

    // Yayındayken onay kaldırılamaz, eser değiştirilemez.
    expect((await clearLicense(managerId, id!)).error?.code).toBe(
      "UNPUBLISH_FIRST",
    );
    expect(
      (await updateProduct(managerId, id!, input("Kule Posteri", ""))).error
        ?.code,
    ).toBe("UNPUBLISH_FIRST");

    // Taslağa alınıp başka esere geçince eski onay düşer.
    await setProductStatus(managerId, id!, "DRAFT");
    const other = await work();
    await updateProduct(managerId, id!, input("Kule Posteri", other));
    const moved = await db.product.findUniqueOrThrow({ where: { id } });
    expect(moved.licensedAt).toBeNull();
    expect(moved.licenseReference).toBeNull();
  });

  it("18 yaş ve üstü, taslak ya da olmayan esere ürün bağlanamaz", async () => {
    const adult = await work({ ageRating: "AGE_18" });
    const draft = await work({ status: "DRAFT", publishedAt: null });
    for (const slug of [adult, draft, "olmayan-eser"]) {
      expect(
        (await createProduct(managerId, input("Poster", slug))).error?.code,
        slug,
      ).toBe("WORK_NOT_ELIGIBLE");
    }
  });

  it("yayındaki ürünün son seçeneği satıştan kalkmaz", async () => {
    const id = await publishedProduct("Bez Çanta");
    const [only] = await db.productVariant.findMany({
      where: { productId: id },
    });
    expect(
      (await setVariantArchived(managerId, only!.id, true)).error?.code,
    ).toBe("LAST_VARIANT");
    await setProductStatus(managerId, id, "DRAFT");
    expect(
      (await setVariantArchived(managerId, only!.id, true)).error,
    ).toBeNull();
  });

  it("görsel kare WebP olarak saklanır, en fazla 8; kaldırılınca dosya silinir", async () => {
    const { id } = await createProduct(managerId, input("Anahtarlık"));
    const png = new File(
      [
        new Uint8Array(
          await sharp({
            create: { width: 40, height: 20, channels: 3, background: "red" },
          })
            .png()
            .toBuffer(),
        ),
      ],
      "a.png",
    );
    expect((await addProductImage(managerId, id!, png)).error).toBeNull();
    const [image] = await db.productImage.findMany({
      where: { productId: id },
    });
    expect(image).toMatchObject({ width: 1200, height: 1200, position: 0 });
    expect(stored.has(`products/${image!.key}`)).toBe(true);

    await db.productImage.createMany({
      data: Array.from({ length: 7 }, (_, index) => ({
        productId: id!,
        key: `yer-tutucu-${index}.webp`,
        width: 1200,
        height: 1200,
        alt: "",
        position: index + 1,
      })),
    });
    expect((await addProductImage(managerId, id!, png)).error?.code).toBe(
      "TOO_MANY_IMAGES",
    );
    await removeProductImage(managerId, image!.id);
    expect(stored.has(`products/${image!.key}`)).toBe(false);
  });

  it("işlemler yönetim kaydına yazılır", async () => {
    await publishedProduct("Kayıtlı Ürün");
    const actions = await db.auditLog.findMany({
      where: { actorId: managerId },
      select: { action: true },
    });
    expect(actions.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        "product.create",
        "product.variant_add",
        "product.status",
      ]),
    );
  });
});

describe("katalog", () => {
  it("okur yalnızca yayındaki, satışta seçeneği olan ürünleri görür", async () => {
    const visible = await publishedProduct("Görünen");
    await createProduct(managerId, input("Taslak"));
    const archived = await publishedProduct("Arşivlenen");
    await setProductStatus(managerId, archived, "ARCHIVED");

    const { items, next } = await listCatalog(undefined, undefined);
    expect(items.map(({ id }) => id)).toEqual([visible]);
    expect(next).toBeUndefined();
    expect(await getPublicProduct("taslak")).toBeNull();
    expect((await getPublicProduct("gorunen"))?.variants).toHaveLength(1);
  });

  it("eser gizlenince ya da 18 yaşa çıkınca ürünü de mağazadan kalkar", async () => {
    const slug = await work();
    const id = await publishedProduct("Eser Posteri", slug);
    const workRow = await db.work.findUniqueOrThrow({ where: { slug } });
    expect((await listWorkProducts(workRow.id)).map((p) => p.id)).toEqual([id]);

    await db.work.update({ where: { slug }, data: { ageRating: "AGE_18" } });
    expect(await listWorkProducts(workRow.id)).toEqual([]);
    expect(await getPublicProduct("eser-posteri")).toBeNull();

    await db.work.update({
      where: { slug },
      data: { ageRating: "GENERAL", hiddenAt: new Date() },
    });
    expect((await listCatalog(undefined, undefined)).items).toEqual([]);
  });

  it("kategori süzgeci ve imleçle sayfalama", async () => {
    const now = Date.now();
    await db.product.createMany({
      data: Array.from({ length: CATALOG_PAGE_SIZE + 2 }, (_, index) => ({
        name: `Çıkartma ${index}`,
        slug: `cikartma-${index}`,
        description: "Mat.",
        category: "STICKER" as const,
        status: "PUBLISHED" as const,
        publishedAt: new Date(now - index * 60_000),
      })),
    });
    const products = await db.product.findMany({ select: { id: true } });
    await db.productVariant.createMany({
      data: products.map(({ id }, index) => ({
        productId: id,
        sku: `CK-${index}`,
        name: "Tek",
        priceKurus: 4990,
        stock: 10,
      })),
    });
    await publishedProduct("Poster");

    const first = await listCatalog("STICKER", undefined);
    expect(first.items).toHaveLength(CATALOG_PAGE_SIZE);
    expect(first.items[0]!.name).toBe("Çıkartma 0");
    const second = await listCatalog("STICKER", first.next);
    expect(second.items.map(({ name }) => name)).toEqual([
      `Çıkartma ${CATALOG_PAGE_SIZE}`,
      `Çıkartma ${CATALOG_PAGE_SIZE + 1}`,
    ]);
    expect(second.next).toBeUndefined();
    expect((await listCatalog("POSTER", undefined)).items).toHaveLength(1);
  });
});
